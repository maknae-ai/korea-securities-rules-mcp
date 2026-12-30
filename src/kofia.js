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
  throw new Error("협회 사이트의 방화벽이 요청을 막음. 잠시 뒤 다시 할 것");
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

const HEAD = /^[ \t]*(제(\d+)(?:-(\d+))?조(?:의(\d+))?)[ \t]*\(([^()\n]{1,40})\)/gm;
const ADDENDUM = /^[ \t]*부[ \t]*칙[ \t]*(<[^>\n]*>|\([^)\n]*\))?[ \t]*$|^[ \t]*부[ \t]*칙[ \t]*(<[^>\n]*>)/gm;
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

/** 전문 파일은 별표·별지를 마지막 조문이나 부칙 뒤에 이어 싣는다 → 제 이름으로 뗀다. 삭제된 것은 뺀다. */
function annexes(a) {
  const marks = [...a.text.matchAll(/^[ \t]*[<\[〈](별표|별지)\s*(?:제\s*)?(\d+(?:-\d+)?(?:의\d+)?)\s*호?\s*(?:서식)?[>\]〉](.*)$/gm)];
  const out = [{ ...a, text: a.text.slice(0, marks[0]?.index).trim() }];
  marks.forEach((m, i) => {
    const text = a.text.slice(m.index, marks[i + 1]?.index).trim();
    if (!/^\s*[<(]?\s*삭제/.test(m[3])) out.push({ id: `${m[1]} ${m[2]}`, where: m[1], text });
  });
  return out;
}

export function split(text) {
  // 조 머리는 번호가 앞으로만 가는 것만 — 줄 첫머리에 온 '제5조(…)에 따라' 같은 인용을 거른다
  const cuts = [];
  let last = [0, 0, 0];
  for (const m of text.matchAll(HEAD)) {
    const k = [+m[2], +(m[3] ?? 0), +(m[4] ?? 0)];
    const d = k[0] - last[0] || k[1] - last[1] || k[2] - last[2];
    if (d > 0 && k[0] <= last[0] + 3) cuts.push(m), (last = k);
  }
  const structured = cuts.length >= 3;
  const after = structured ? cuts.at(-1).index + cuts.at(-1)[0].length : 0;
  const adds = [...text.matchAll(ADDENDUM)].filter((m) => m.index >= after);
  const main = text.slice(0, adds[0]?.index), out = [];
  if (structured) {
    const lead = main.slice(0, cuts[0].index).trim();
    if (lead.length > 200) out.push({ id: "머리말", text: lead });
    cuts.forEach((m, i) => out.push({ id: `${m[1]}(${m[5].trim()})`, text: main.slice(m.index + m[0].length, cuts[i + 1]?.index).trim() }));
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
  adds.forEach((m, i) => {
    const tag = squash(m[1] ?? m[2] ?? ""), name = tag ? `부칙 ${tag}` : "부칙", n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    out.push({ id: n > 1 ? `${name} (${n})` : name, where: "부칙", text: text.slice(m.index + m[0].length, adds[i + 1]?.index).trim() });
  });
  return out.flatMap(annexes).filter((a) => a.text).flatMap((a) => chunk(a.id, a.text).map((c) => ({ where: "", ...a, ...c })));
}

export const fetchRule = (title) =>
  site.queue(async () => {
    index ??= await tree();
    const at = index.get(title);
    if (!at) throw new Error(`금융투자협회 현행 규정에서 '${title}'을(를) 찾지 못함`);
    const url = `/service/law/lawFullScreen.do?seq=${at.seq}&historySeq=${at.history}`;
    const page = await html(`${url}&key=`);
    if (!page.includes(at.seq) || page.length < 3000) throw new Error(`'${title}' 화면이 비어 있음`);
    const day = /(\d{4}-\d{2}-\d{2})/.exec(page)?.[1] ?? null;
    let got;
    if (page.includes(`/download.do?gubun=101&seq=${at.history}`)) {
      got = await hwpText(await get(`/download.do?gubun=101&seq=${at.history}`), { cells: false });
    } else {
      // 전문 파일이 없는 규정이 있다. 그 주소를 부르면 응답이 오지 않으므로 화면 본문을 읽는다
      got = { text: toText(await html(`/service/law/lawFullScreenContent.do?seq=${at.seq}&historySeq=${at.history}`)), warnings: [] };
    }
    const articles = split(got.text);
    if (!articles.length) throw new Error(`'${title}' 본문이 비어 있음`);
    return { version: day ? `개정 ${day}` : `이력 ${at.history}`, effective: null, articles, annexes: [], history: [], upcoming: [], warnings: got.warnings, url: site.base + url };
  });
/** 개정되면 이력 번호가 바뀌므로 규정을 새로 받을 때 목록도 새로 읽는다. */
export const refresh = () => (index = undefined);
