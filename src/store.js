// 규정을 처음 물을 때 받아 와 사용자 컴퓨터에 하루 보관한다. 이 저장소에는 규정 원문을 싣지 않는다.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { sleep } from "./http.js";
import * as krx from "./krx.js";
import * as kofia from "./kofia.js";
import * as fsc from "./fsc.js";
import * as fss from "./fss.js";
import RULES from "../data/rules.json" with { type: "json" };

const SCHEMA = 4;
const DIR = process.env.RULES_CACHE_DIR || path.join(os.homedir(), ".cache", "korea-securities-rules-mcp");
const PATIENCE = 30_000;
const memory = new Map(), pending = new Map();

export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
export const TITLES = [RULES.krx, RULES.kofia, RULES.fsc].flatMap(Object.keys);
export const FSS_TITLES = Object.keys(RULES.fss);
const EVERY = [...TITLES, ...FSS_TITLES];
export const issuer = (title) => (title in RULES.krx ? "한국거래소" : title in RULES.kofia ? "금융투자협회" : title in RULES.fss ? "금융감독원" : "금융위원회 고시");

/** 한국 날짜가 바뀌면 다시 받는다(시행일에 맞춰 판이 바뀐다). 받지 못하면 지난 것을 주고 stale 로 알린다. */
const fileOf = (key) => path.join(DIR, `${createHash("sha256").update(`${SCHEMA}|${key}`).digest("hex").slice(0, 24)}.json`);
async function cached(key, load, { ready = false, keep = false } = {}) {
  const file = fileOf(key);
  let old = memory.get(key);
  if (!old) {
    try { old = JSON.parse(await fs.readFile(file, "utf8")); } catch { /* 처음 */ }
  }
  if (old && (keep || old.day === today())) return memory.set(key, old), old.doc;
  if (!pending.has(key))
    pending.set(key, (async () => {
      try {
        const got = { day: today(), doc: await load() };
        memory.set(key, got);
        try {
          await fs.mkdir(DIR, { recursive: true });
          const tmp = `${file}.${process.pid}`;
          await fs.writeFile(tmp, JSON.stringify(got));
          await fs.rename(tmp, file);
          prune ??= clean();
        } catch { /* 저장하지 못해도 답은 한다 */ }
        return got.doc;
      } catch (e) {
        if (!old) throw e;
        return { ...old.doc, stale: `${old.day}에 받은 자료임(오늘은 받지 못함: ${e.message})` };
      } finally {
        pending.delete(key);
      }
    })());
  const job = pending.get(key);
  if (!ready) // 전에 받은 것이 있으면 느린 사이트를 끝없이 기다리지 않는다
    return old ? Promise.race([job, sleep(PATIENCE).then(() => ({ ...old.doc, stale: `${old.day}에 받은 자료임(사이트가 느려 오늘 것은 아직 받는 중)` }))]) : job;
  job.catch((e) => failure.set(key, { why: e.message, at: Date.now() }));
  return old && { ...old.doc, stale: `${old.day}에 받은 자료임(오늘 것은 확인하는 중)` }; // 처음이면 없다
}
const failure = new Map();
/** 한 달 넘게 쓰지 않은 보관 파일을 지운다(이 서버가 만든 이름만). */
let prune;
async function clean() {
  for (const f of await fs.readdir(DIR))
    if (/^[0-9a-f]{24}\.json(?:\.\d+)?$/.test(f)) {
      const p = path.join(DIR, f);
      try { if (Date.now() - (await fs.stat(p)).mtimeMs > 30 * 86400e3) await fs.unlink(p); } catch { /* 다른 창이 먼저 지움 */ }
    }
}
/** 하루 보관하는 그 밖의 자료(회신사례). */
export const daily = (key, load) => cached(key, load);

// ── 처음 한 번 묻기 ─────────────────────────────────────────
const CHOICE = path.join(DIR, "setup.json");
let choice; // {fss: 금감원 자료도 받을지}
export async function setting() {
  if (choice) return choice;
  if (process.env.RULES_SETUP) return (choice = { fss: process.env.RULES_SETUP === "all" });
  try { return (choice = JSON.parse(await fs.readFile(CHOICE, "utf8"))); } catch { return null; }
}
export async function choose(fssToo) {
  choice = { fss: fssToo, day: today() };
  await fs.mkdir(DIR, { recursive: true });
  await fs.writeFile(CHOICE, JSON.stringify(choice));
  return choice;
}

/** 금감원 자료는 받는 데 몇 분이 걸려 기다리지 않는다. 준비됐으면 글을, 아니면 까닭을 준다. */
export async function guide(title) {
  if (!(await setting())?.fss) return { why: "금융감독원 자료는 받지 않기로 한 상태임. 사용자가 원하면 setup 으로 받을 수 있음" };
  const bad = failure.get(title);
  if (bad && Date.now() - bad.at < 600_000) return { why: `받지 못함: ${bad.why}. 10분 뒤 다시 받음` }; // 큰 파일을 잇달아 다시 받지 않게
  failure.delete(title);
  const doc = await cached(title, () => fss.fetchRule(title, { today: today(), keep: (key, load) => cached(key, load, { keep: true }) }), { ready: true });
  if (doc) return { doc };
  return { why: "지금 받는 중임(처음 한 번은 30초~5분 걸림). 잠시 뒤 다시 물을 것" };
}

export const rule = (title) => title in RULES.fss ? guide(title).then(({ doc, why }) => doc ?? Promise.reject(new Error(`${title}: ${why}`))) : cached(title, () => {
  if (title in RULES.krx) return krx.fetchRule(title, today());
  if (title in RULES.fsc) return fsc.fetchRule(title);
  kofia.refresh();
  return kofia.fetchRule(title, today());
});
export const upcoming = (title, bookid) => cached(`${title}|${bookid}`, () => (title in RULES.krx ? krx : kofia).fetchUpcoming(title, bookid));
export const annex = (title, doc, a) => cached(`${title}|${a.id}|${a.file}`, () => krx.fetchAnnex(title, doc.bookid, a));
/** 이미 받아 둔 별표만(검색용 — 검색 한 번에 첨부 수십 개를 받지 않는다). */
async function annexIfCached(title, a) {
  const key = `${title}|${a.id}|${a.file}`;
  if (!memory.has(key)) try { memory.set(key, JSON.parse(await fs.readFile(fileOf(key), "utf8"))); } catch { return null; }
  return memory.get(key).doc;
}
/** 이 서버가 싣는 종류인가. 싣지 않는 것을 '없다'고 하지 않는다. */
export const carries = (title, ref) => (title in RULES.krx ? !ref.startsWith("별지") : title in RULES.fsc ? !/^(?:별|부칙)/.test(ref) : true);

const bare = (s) => s.replace(/[\s·ㆍ․]/g, "").toLowerCase();

/** 줄인 이름도 받아 정확한 규정 이름으로. 여럿이면 오류로 후보를 알린다. */
export function resolve(name) {
  const q = bare(name);
  for (const group of Object.values(RULES))
    for (const [title, alias] of Object.entries(group)) if ([title, ...alias].some((x) => bare(x) === q)) return title;
  const hits = EVERY.filter((t) => bare(t).includes(q));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `'${name}'에 맞는 규정이 여럿임: ${hits.join(", ")}` : `'${name}'은(는) 이 서버에 없는 규정임. 있는 규정: ${EVERY.join(", ")}`);
}

/** '제44조'·'44조의2'·'제2-15조'·'별표 10'·'별지 1' → 비교용 이름. */
export function articleKey(s) {
  const x = s.replace(/\s+/g, "");
  let m = /^[\[<(]?(별표|별지)제?(\d+(?:-\d+)?)호?(의\d+)?/.exec(x);
  if (m) return `${m[1]} ${m[2]}${m[3] ?? ""}`;
  m = /^제?(\d+(?:-\d+){0,2})(?:조(의\d+)?|(의\d+)?$)/.exec(x);
  return m ? `제${m[1]}조${m[2] ?? m[3] ?? ""}` : s.trim();
}
const baseId = (id) => id.replace(/ \(\d+\)$/, "");
export function pick(doc, article) {
  const key = articleKey(article);
  const hits = doc.articles.filter((a) => baseId(a.id) === key || a.id.startsWith(`${key}(`) || a.id.startsWith(`${key}<`));
  if (hits.length || /^(제\d|별[표지])/.test(key)) return hits;
  return doc.articles.filter((a) => bare(a.id).includes(bare(key)));
}

export async function search(query, titles) {
  const terms = [...new Set(query.split(/[\s,·]+/).map(bare).filter((t) => t.length > 1 || /\d/.test(t)))].slice(0, 12);
  if (!terms.length) throw new Error("검색어를 두 글자 이상으로 적어 주세요");
  const failed = [], stale = [], rows = [], early = new Map();
  let unread = 0;
  await Promise.all(titles.map(async (title) => {
    let doc;
    try { doc = await rule(title); } catch (e) { return void failed.push(`${title}: ${e.message}`); }
    if (doc.stale) stale.push(title);
    if (doc.effective > today()) early.set(title, doc.effective);
    for (const a of doc.articles) rows.push({ title, id: a.id, where: a.where, text: a.text });
    for (const a of doc.annexes) {
      const text = (await annexIfCached(title, a))?.text ?? "";
      if (!text) unread++;
      rows.push({ title, id: `${a.id} ${a.title}`, where: "별표", text, annex: true });
    }
  }));
  const df = new Map(terms.map((t) => [t, 0]));
  for (const r of rows) {
    r.head = bare(r.id);
    r.body = bare(r.text);
    r.hit = terms.filter((t) => r.head.includes(t) || r.body.includes(t));
    for (const t of r.hit) df.set(t, df.get(t) + 1);
  }
  const phrase = bare(query);
  const idf = (t) => (df.get(t) ? Math.log(1 + rows.length / df.get(t)) : 0);
  const total = terms.reduce((n, t) => n + idf(t), 0) || 1;
  for (const r of rows) {
    r.score = 0;
    for (const t of r.hit) {
      const n = r.body.split(t).length - 1;
      r.score += idf(t) * ((r.head.includes(t) ? 3 : 0) + (n ? 1 + Math.log(n) * 0.4 : 0));
    }
    // 드문 낱말이 빠질수록 깎는다. 본문을 아직 받지 않은 별표는 빠졌는지 알 수 없으므로 덜 깎는다
    r.score *= (r.hit.reduce((n, t) => n + idf(t), 0) / total) ** (r.annex && !r.body ? 0.5 : 1.5);
    if (terms.length > 1 && (r.head.includes(phrase) || r.body.includes(phrase))) r.score *= 1.5;
    if (r.where === "부칙") r.score *= 0.3;
    if (r.where === "별지") r.score *= 0.5;
  }
  rows.sort((a, b) => b.score - a.score);
  return { rows: rows.filter((r) => r.score > 0), missing: terms.filter((t) => !df.get(t)), failed, stale, early, unread };
}

/** 검색어가 가장 많이 모인 줄 둘레. */
export function snippet(text, query, size = 160) {
  const terms = query.split(/[\s,·]+/).map(bare).filter(Boolean);
  const lines = text.split("\n");
  let best = 0, top = -1;
  lines.forEach((l, i) => {
    const n = terms.filter((t) => bare(l).includes(t)).length;
    if (n > top) (top = n), (best = i);
  });
  const l = lines[best] ?? "";
  if (l.length <= size) return l;
  const at = Math.max(0, Math.min(...terms.map((t) => l.toLowerCase().indexOf(t)).filter((i) => i >= 0), l.length) - 40);
  const from = at >= l.length - 40 ? 0 : at;
  return `${from ? "…" : ""}${l.slice(from, from + size)}…`;
}

/** 규정마다 이름, 낸 곳, 시행일(없으면 개정일), 곧 시행될 날짜, 받은 날. */
export async function editions() {
  const day = (t) => /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(t ?? "")?.slice(1).map((x) => x.padStart(2, "0")).join(".") ?? "";
  const rows = await Promise.all(TITLES.map(async (title) => {
    const doc = await rule(title), at = day(/시행일\s*:\s*([^>]+)/.exec(doc.version)?.[1]);
    const next = (doc.upcoming ?? []).map((u) => day(/시행일\s*:\s*([^>]+)/.exec(u.label)?.[1] ?? u.label)).filter(Boolean).sort()[0] ?? "";
    return { title, by: issuer(title), at: at || day(doc.version), kind: at ? "시행" : "개정", next, got: /^(\d{4}-\d\d-\d\d)에 받은/.exec(doc.stale ?? "")?.[1] ?? today() };
  }));
  return { day: rows.map((r) => r.got).sort()[0], rows };
}
