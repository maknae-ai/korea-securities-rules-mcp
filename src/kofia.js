// 금융투자협회 법규정보시스템(law.kofia.or.kr).
import { Site, sleep } from "./http.js";
import { squash, toText, unescape } from "./html.js";
import { hwpText } from "./hwp.js";

const site = new Site("https://law.kofia.or.kr", { lanes: 1, gap: 300 });
/** 협회 방화벽은 가끔 요청을 막으면서 정상(200)으로 답한다. 그 글을 규정으로 읽지 않게 여기서 가려낸다. 조금 쉬었다 두 번까지만 다시 부른다. */
export const blocked = (buf) => buf.length < 3000 && /web-firewall|has been blocked/i.test(buf.toString("utf8"));
async function get(path) {
  for (const rest of [3000, 8000, 0]) {
    const buf = await site.request(path);
    if (!blocked(buf)) return buf;
    if (rest) await sleep(rest);
  }
  site.rest(); // 막는 방화벽에 규정마다 다시 두드리지 않는다
  throw new Error("협회 사이트의 방화벽이 요청을 막음. 2분 뒤 다시 할 것");
}
const html = async (path) => (await get(path)).toString("utf8");
let index;

/** 현행 규정 나무 → 이름: {seq, history}. */
async function tree() {
  const s = await html("/service/law/lawCurrentPartTree.do"), out = new Map();
  for (const m of s.matchAll(/var (tree\d+) =\s*new WebFXTreeItem\('([^']+)'/g)) {
    const a = new RegExp(`${m[1]}\\.action="javascript:gotoLawList\\(([^)]*)\\)`).exec(s)?.[1].split(",").map((x) => x.trim().replace(/^'|'$/g, ""));
    if (a?.length > 10 && /^\d+$/.test(a[10])) out.set(squash(unescape(m[2])), { seq: a[0], history: a[10] });
  }
  if (!out.size) throw new Error("금융투자협회 규정 목록 화면이 바뀌어 읽지 못함");
  return out;
}

// 조 머리: '제5조(제목)' 과 '제4조 <삭제 2009. 2. 26>'
const HEAD = /^[ \t]*(제(\d+)(?:-(\d+))?조(?:의(\d+))?)[ \t]*(?:\(([^()\n]{1,60}(?:\([^()\n]*\)[^()\n]*)?)\)|(?=[<(\[〈]?[ \t]*삭[ \t]*제))/gm;
const CITED = /^(?:제\d+항|[ \t]*(?:에|에서|의|을|를|은|는|과|와|및|부터|까지|으로)(?=[ \t]|따))/; // 줄 첫머리에 온 '제5조(…)에 따라' 는 머리가 아니라 인용이다
const ADDENDUM = /^[ \t]*부[ \t]*칙[ \t]*(<[^>\n]*>|\([^)\n]*\))?[ \t]*$|^[ \t]*부[ \t]*칙[ \t]*(<[^>\n]*>)/gm;
const ANNEX = /^[ \t]*[<\[〈(（](별표|별지)\s*(?:제\s*)?(\d+(?:-\d+)?)\s*호?\s*(?:의\s*(\d+))?\s*호?\s*(?:서식)?[>\]〉)）].*$/gm;
const PART = /^\s*(\d부\.|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]{1,4}\.)\s*(\S.{0,50})$/;
const LIMIT = 8000;

/** 긴 글을 줄 경계에서 나눈다. */
function chunk(id, text) {
  if (text.length <= LIMIT) return [{ id, text }];
  const out = [];
  let cur = "";
  for (const l of text.split("\n")) {
    if (cur && cur.length + l.length > 6000) out.push(cur.trim()), (cur = "");
    cur += l + "\n";
  }
  out.push(cur.trim());
  return out.filter(Boolean).map((t, i) => ({ id: i ? `${id} (${i + 1})` : id, text: t }));
}

/** 번호가 앞으로만 가면서 가장 길게 이어지는 머리들. 번호가 건너뛰어도(제10조 다음 제14조) 이어진다. */
function longest(marks) {
  const all = marks.map((m) => ({ m, k: +m[2] * 1e6 + +(m[3] ?? 0) * 1e3 + +(m[4] ?? 0), n: 1, prev: null }));
  all.forEach((x, i) => { for (const y of all.slice(0, i)) if (y.k < x.k && y.n + 1 > x.n) (x.n = y.n + 1), (x.prev = y); });
  const out = [];
  for (let x = all.reduce((m, y) => (!m || y.n > m.n ? y : m), null); x; x = x.prev) out.unshift(x.m);
  return out;
}

/** 전문은 '본문 → 부칙들 → 별표·별지' 순서다. 별지에 실린 계약서에도 조와 부칙이 있으므로 본문의 조는 첫 부칙 앞에서만 찾는다. */
export function split(text) {
  const heads = [...text.matchAll(HEAD)].filter((m) => !CITED.test(text.slice(m.index + m[0].length, m.index + m[0].length + 8)));
  const adds = [...text.matchAll(ADDENDUM)], first = adds.find((a) => heads.filter((h) => h.index < a.index).length >= 3)?.index ?? text.length;
  let cuts = longest(heads.filter((h) => h.index < first));
  if (cuts.length < 3) cuts = [];
  const after = cuts.length ? cuts.at(-1).index + cuts.at(-1)[0].length : 0;

  const tail = [];
  let added = false, closed = false;
  for (const m of [...adds, ...text.matchAll(ANNEX)].filter((m) => m.index >= after).sort((x, y) => x.index - y.index)) {
    const annex = /^(별표|별지)$/.test(m[1] ?? "");
    if (!annex && closed) continue; // 별지 안의 부칙
    annex ? (closed = added) : (added = true);
    tail.push({ m, annex });
  }
  const main = text.slice(0, tail[0]?.m.index), out = [];
  if (cuts.length) {
    const lead = main.slice(0, cuts[0].index).trim();
    if (lead.length > 200) out.push({ id: "머리말", text: lead });
    cuts.forEach((m, i) => out.push({ id: m[5] ? `${m[1]}(${m[5].trim()})` : m[1], text: main.slice(m.index + m[0].length, cuts[i + 1]?.index).trim() }));
  } else {
    const ls = main.split("\n"), parts = [];
    let part = "";
    ls.forEach((l, i) => {
      const m = PART.exec(l);
      if (!m || /-{3,}|·{3,}|…/.test(l)) return;
      if (m[1].endsWith("부.")) part = `${m[1].slice(0, -1)} ${m[2].trim()}`;
      else parts.push([i, `${part ? part + " · " : ""}${m[1]} ${m[2].trim()}`]);
    });
    if (parts.length >= 3) {
      if (parts[0][0] > 5) out.push({ id: "머리말", text: ls.slice(0, parts[0][0]).join("\n") });
      parts.forEach(([i, id], n) => out.push({ id, text: ls.slice(i, parts[n + 1]?.[0]).join("\n") }));
    } else out.push({ id: "본문", text: main });
  }
  const seen = new Map();
  tail.forEach(({ m, annex }, i) => {
    const end = tail[i + 1]?.m.index;
    if (annex) return void out.push({ id: `${m[1]} ${m[2]}${m[3] ? `의${m[3]}` : ""}`, where: m[1], text: text.slice(m.index, end).trim() });
    const tag = squash(m[1] ?? m[2] ?? ""), name = tag ? `부칙 ${tag}` : "부칙", n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    out.push({ id: n > 1 ? `${name} (${n})` : name, where: "부칙", text: text.slice(m.index + m[0].length, end).trim() });
  });
  return out.filter((a) => a.text).flatMap((a) => chunk(a.id, a.text).map((c) => ({ where: "", ...a, ...c })));
}

const iso = (y, m, d) => `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
/** 부칙마다 개정일과 거기 적힌 첫 시행일. '2025년 9월 3일 이후 … 제출하는 분부터 적용' 이나 해를 뺀 '7월 31일부터' 도 읽는다. */
export function effects(articles) {
  return articles.flatMap((a) => {
    const d = a.where === "부칙" && /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(a.id);
    if (!d) return [];
    const day = iso(...d.slice(1)), line = a.text.split(/(?<=다)\.|\n/).find((l) => /시행|적용/.test(l) && /부터|이후|즉시/.test(l)) ?? "";
    const m = /(?:(\d{4})\s*[년.]\s*)?(\d{1,2})\s*[월.]\s*(\d{1,2})\s*(?:일|\.)?[^\d\n]{0,80}?(?:부터|이후)/.exec(line);
    if (m) return [{ day, from: iso(m[1] ?? d[1], m[2], m[3]) }];
    return /(?:개정|공포|제정|승인|의결|결의)[^\n]{0,12}(?:날|일)\s*부터|즉시/.test(line) ? [{ day, from: day }] : [];
  });
}
export const effectiveOf = (articles, day) => effects(articles).find((x) => x.day === day)?.from ?? null;
/** 이 판에 미리 섞여 들어온 시행 전 개정 — 뒤에 한 개정이 먼저 시행되면 생긴다. before 는 그 개정 바로 앞 판. */
export const aheadOf = (articles, older, today) => effects(articles).filter((x) => x.from > today).flatMap((x) => {
  const i = older.findIndex((v) => v.day === x.day);
  return i >= 0 && older[i + 1] ? [{ after: older[i].history, before: older[i + 1].history, label: `개정 ${x.day} <시행일 : ${x.from}>`, date: x.from }] : [];
});
/** 연혁 고르는 칸 → 새 판부터 [{history, day}]. */
export const versions = (page) => [...(/<select id="p_sel"[\s\S]*?<\/select>/.exec(page)?.[0] ?? "").matchAll(/<option value="(\d+)"[^>]*>\s*(\d{4}-\d{2}-\d{2})/g)].map(([, history, day]) => ({ history, day }));

/** 한 판을 받는다. queue 안에서만 쓴다. */
async function edition(title, seq, history) {
  const url = `/service/law/lawFullScreen.do?seq=${seq}&historySeq=${history}`;
  const page = await html(`${url}&key=`);
  if (!page.includes(seq) || page.length < 3000) throw new Error(`'${title}' 화면이 비어 있음`);
  const list = versions(page), day = list.find((v) => v.history === history)?.day ?? /(\d{4}-\d{2}-\d{2})/.exec(page)?.[1] ?? null;
  let got;
  if (page.includes(`/download.do?gubun=101&seq=${history}`)) {
    got = await hwpText(await get(`/download.do?gubun=101&seq=${history}`), { cells: false });
  } else {
    // 전문 파일이 없는 규정이 있다. 그 주소를 부르면 응답이 오지 않으므로 화면 본문을 읽는다
    got = { text: toText(await html(`/service/law/lawFullScreenContent.do?seq=${seq}&historySeq=${history}`)), warnings: [] };
  }
  const articles = split(got.text);
  if (!articles.length) throw new Error(`'${title}' 본문이 비어 있음`);
  const effective = effectiveOf(articles, day);
  const doc = { version: day ? `개정 ${day}${effective ? ` <시행일 : ${effective}>` : " (시행일을 읽지 못함 — 원문 화면에서 확인할 것)"}` : `이력 ${history}`, effective, articles, annexes: [], history: [], upcoming: [], warnings: got.warnings, url: site.base + url };
  return { doc, older: list.slice(list.findIndex((v) => v.history === history) + 1) };
}

/** 협회는 시행 전 개정도 현행으로 내놓는다. 오늘 시행 중인 판까지 거슬러 올라가고, 지나친 판은 upcoming 에 담는다. */
export const fetchRule = (title, today) =>
  site.queue(async () => {
    index ??= await tree();
    const at = index.get(title), upcoming = [];
    if (!at) throw new Error(`금융투자협회 현행 규정에서 '${title}'을(를) 찾지 못함`);
    let { doc, older } = await edition(title, at.seq, at.history), history = at.history;
    while (doc.effective > today && older.length && upcoming.length < 4) {
      upcoming.push({ bookid: `${at.seq}/${history}`, label: doc.version, date: doc.effective });
      history = older[0].history;
      ({ doc, older } = await edition(title, at.seq, history));
    }
    const ahead = aheadOf(doc.articles, older, today).map((x) => ({ ...x, after: `${at.seq}/${x.after}`, before: `${at.seq}/${x.before}` }));
    return { ...doc, upcoming, ahead };
  });
/** 시행 전 판의 본문. */
export const fetchUpcoming = (title, id) => site.queue(async () => (await edition(title, ...id.split("/"))).doc);
/** 개정되면 이력 번호가 바뀌므로 규정을 새로 받을 때 목록도 새로 읽는다. */
export const refresh = () => (index = undefined);
