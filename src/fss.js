// 금융감독원 공시 안내 자료 — DART 기업공시 길라잡이(dart.fss.or.kr/info)에 올라온 최신 PDF. 사용자가 받겠다고 고른 때만 받는다.
import { Site } from "./http.js";
import { squash, unescape } from "./html.js";
import { pdfPages } from "./hwp.js";

const BASE = "https://dart.fss.or.kr";
const dart = new Site(BASE), files = new Site("https://www.fss.or.kr");
const DOCS = {
  "기업공시서식 작성기준": { list: "/info/searchGuide.do", find: "작성기준", file: /기업공시서식\s*작성기준\s*\((\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*시행\)\.pdf$/, articles: true },
  "기업공시 실무안내": { list: "/info/searchGuide.do", find: "실무안내", post: /기업공시 실무안내/ },
  "기업공시 FAQ": { list: "/info/searchFaq.do", find: "FAQ", post: /^기업공시 FAQ/ },
  "증권신고서 정정요구 사례집": { list: "/info/searchGuide02.do", find: "정정요구", post: /정정요구 사례집/ },
  "증권신고서 투자위험요소 기재요령": { list: "/info/searchGuide02.do", find: "투자위험요소", post: /투자위험요소 기재요령/ },
};

export function posts(page) {
  return [...page.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].flatMap(([, row]) => {
    const m = /select\w*\('(\d+)'\)[^>]*>([^<]+)<\/a>/.exec(row);
    if (!m) return [];
    const attached = [...row.matchAll(/getFSSFileUrl\('(\w+)','(\d+)\s*'\)[\s\S]*?title="([^"]+)"/g)].map(([, id, no, name]) => ({ id, no, name: unescape(name).trim() }));
    return [{ title: squash(unescape(m[2])), date: /\d{4}\.\d{2}\.\d{2}/.exec(row)?.[0] ?? "", files: attached }];
  }).sort((a, b) => b.date.localeCompare(a.date));
}

/** 오늘 쓸 판과 파일을 고른다. 작성기준은 파일 이름의 시행일로, 나머지는 가장 최근 글로. */
export function choose(kind, list, today) {
  if (!kind.file) {
    const p = list.find((x) => kind.post.test(x.title) && x.files.some((f) => /\.pdf$/i.test(f.name)));
    return p && { version: `${p.title.replace(/\s*게시$/, "")} (${p.date} 게시)`, effective: p.date.replaceAll(".", "-"), files: p.files.filter((f) => /\.pdf$/i.test(f.name)), later: [] };
  }
  const all = list.flatMap((p) => p.files.flatMap((f) => {
    const m = kind.file.exec(f.name);
    return m ? [{ f, date: p.date, from: `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` }] : [];
  })).sort((a, b) => b.from.localeCompare(a.from));
  const hit = all.find((x) => x.from <= today);
  return hit && { version: `<시행일 : ${hit.from}> (${hit.date} 게시)`, effective: hit.from, files: [hit.f], later: all.filter((x) => x.from > today).map((x) => x.from) };
}

const HEAD = /^(제\d+-\d+-\d+조(?:의\d+)?)\s*\(([^()\n]{1,60}(?:\([^()\n]*\)[^()\n]*)?)\)/gm;
/** 조 단위로. 목차에도 같은 머리가 있으므로 같은 조는 글이 가장 긴 것을 쓴다. */
export function splitArticles(text) {
  const marks = [...text.matchAll(HEAD)], best = new Map();
  marks.forEach((m, i) => {
    const body = text.slice(m.index + m[0].length, marks[i + 1]?.index).trim();
    if ((best.get(m[1])?.text.length ?? -1) < body.length) best.set(m[1], { id: `${m[1]}(${squash(m[2])})`, where: "", text: body });
  });
  return [...best.values()];
}
/** 조가 없는 안내서는 쪽을 묶어 3천 자 안팎으로 나눈다 — 근거를 쪽수로 댈 수 있다. */
export function splitPages(pages, label = "") {
  const out = [];
  let cur = null;
  for (const p of pages) {
    if (!p.text.trim()) continue;
    if (cur && cur.text.length + p.text.length > 3000) out.push(cur), (cur = null);
    cur ? ((cur.to = p.no), (cur.text += `\n${p.text}`)) : (cur = { from: p.no, to: p.no, text: p.text });
  }
  if (cur) out.push(cur);
  return out.map((c) => ({ id: `${label ? `${label} ` : ""}PDF ${c.from === c.to ? c.from : `${c.from}~${c.to}`}쪽`, where: label, text: c.text }));
}

/** keep(이름, 받기) 는 한 번 읽은 파일을 계속 보관한다. 새 글이 올라올 때만 다시 받는다. */
export async function fetchRule(title, { today, keep }) {
  const kind = DOCS[title];
  const page = await dart.queue(() => dart.text(kind.list, { currentPage: "1", pageGrouping: "01", title: kind.find }));
  const pick = choose(kind, posts(page), today);
  if (!pick) throw new Error(`금융감독원 자료 목록에서 '${title}'을(를) 찾지 못함`);
  const parts = await Promise.all(pick.files.map((f) => keep(`fss|${f.id}|${f.no}`, async () => {
    const raw = await files.queue(() => files.request(`/fss/cmmn/file/fileDown.do?atchFileId=${f.id}&fileSn=${f.no}`, undefined, { timeout: 400_000 }));
    return pdfPages(raw);
  })));
  const articles = parts.flatMap((pages, i) => {
    if (kind.articles) return splitArticles(pages.map((p) => p.text).join("\n"));
    return splitPages(pages, pick.files.length > 1 ? squash(pick.files[i].name.replace(/\.pdf$/i, "").replace(/^.*[-–]\s*/, "")) : "");
  });
  if (!articles.length) throw new Error(`'${title}'에서 글을 읽지 못함`);
  return {
    version: pick.version, effective: pick.effective, articles, annexes: [], history: [], upcoming: [], url: BASE + kind.list,
    warnings: ["PDF 를 글로 옮긴 것이라 표와 그림이 어긋날 수 있음. 숫자는 원문 파일과 맞춰 볼 것", ...(pick.later.length ? [`${pick.later.join(", ")}부터 시행되는 다음 판이 올라와 있음`] : []), ...(kind.articles ? [] : ["금융감독원의 안내 자료이며 규정이 아님"])],
  };
}
export const FSS_TITLES = Object.keys(DOCS);
