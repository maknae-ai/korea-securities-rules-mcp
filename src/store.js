// 규정을 처음 물을 때 받아 와 사용자 컴퓨터에 하루 보관한다. 이 저장소에는 규정 원문을 싣지 않는다.
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import * as krx from "./krx.js";
import * as kofia from "./kofia.js";
import * as fsc from "./fsc.js";
import RULES from "../data/rules.json" with { type: "json" };

const SCHEMA = 1;
const DIR = process.env.RULES_CACHE_DIR || path.join(os.homedir(), ".cache", "korea-securities-rules-mcp");
const memory = new Map(), pending = new Map();

export const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
export const TITLES = Object.values(RULES).flatMap(Object.keys);
export const issuer = (title) => (title in RULES.krx ? "한국거래소" : title in RULES.kofia ? "금융투자협회" : "금융위원회 고시");

/** 한국 날짜가 바뀌면 다시 받는다(시행일에 맞춰 판이 바뀐다). 받지 못하면 지난 것을 주고 stale 로 알린다. */
async function cached(key, load) {
  const file = path.join(DIR, `${createHash("sha256").update(`${SCHEMA}|${key}`).digest("hex").slice(0, 24)}.json`);
  let old = memory.get(key);
  if (!old) {
    try { old = JSON.parse(await fs.readFile(file, "utf8")); } catch { /* 처음 */ }
  }
  if (old?.day === today()) return memory.set(key, old), old.doc;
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
        } catch { /* 저장하지 못해도 답은 한다 */ }
        return got.doc;
      } catch (e) {
        if (!old) throw e;
        return { ...old.doc, stale: `${old.day}에 받은 자료임(오늘은 받지 못함: ${e.message})` };
      } finally {
        pending.delete(key);
      }
    })());
  return pending.get(key);
}

export const rule = (title) => cached(title, () => {
  if (title in RULES.krx) return krx.fetchRule(title);
  if (title in RULES.fsc) return fsc.fetchRule(title);
  kofia.refresh();
  return kofia.fetchRule(title);
});
export const upcoming = (title, bookid) => cached(`${title}|${bookid}`, () => krx.fetchUpcoming(title, bookid));
export const annex = (title, doc, a) => cached(`${title}|${a.id}|${a.file}`, () => krx.fetchAnnex(title, doc.bookid, a));
/** 이미 받아 둔 별표만(검색용 — 검색 한 번에 첨부 수십 개를 받지 않는다). */
const annexIfCached = (title, a) => memory.get(`${title}|${a.id}|${a.file}`)?.doc;

const bare = (s) => s.replace(/[\s·ㆍ․]/g, "").toLowerCase();

/** 줄인 이름도 받아 정확한 규정 이름으로. 여럿이면 오류로 후보를 알린다. */
export function resolve(name) {
  const q = bare(name);
  for (const group of Object.values(RULES))
    for (const [title, alias] of Object.entries(group)) if ([title, ...alias].some((x) => bare(x) === q)) return title;
  const hits = TITLES.filter((t) => bare(t).includes(q));
  if (hits.length === 1) return hits[0];
  throw new Error(hits.length ? `'${name}'에 맞는 규정이 여럿임: ${hits.join(", ")}` : `'${name}'은(는) 이 서버에 없는 규정임. 있는 규정: ${TITLES.join(", ")}`);
}

/** '제44조'·'44조의2'·'제2-15조'·'별표 10'·'별지 1' → 비교용 이름. */
export function articleKey(s) {
  const x = s.replace(/\s+/g, "");
  let m = /^\[?(별표|별지)제?(\d+(?:-\d+)?(?:의\d+)?)/.exec(x);
  if (m) return `${m[1]} ${m[2]}`;
  m = /^제?(\d+(?:-\d+)?)(?:조(의\d+)?|(의\d+)?$)/.exec(x);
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
  const terms = [...new Set(query.split(/[\s,·]+/).map(bare).filter((t) => t.length > 1 || /\d/.test(t)))];
  if (!terms.length) throw new Error("검색어를 두 글자 이상으로 적어 주세요");
  const failed = [], stale = [], rows = [];
  await Promise.all(titles.map(async (title) => {
    let doc;
    try { doc = await rule(title); } catch (e) { return void failed.push(`${title}: ${e.message}`); }
    if (doc.stale) stale.push(title);
    for (const a of doc.articles) rows.push({ title, id: a.id, where: a.where, text: a.text });
    for (const a of doc.annexes) rows.push({ title, id: `${a.id} ${a.title}`, where: "별표", text: annexIfCached(title, a)?.text ?? "", annex: true });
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
  return { rows: rows.filter((r) => r.score > 0), missing: terms.filter((t) => !df.get(t)), failed, stale };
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
