// 한국거래소 법무포털(rule.krx.co.kr). 공식 API 가 없어 화면이 쓰는 요청을 그대로 부른다.
import { Site } from "./http.js";
import { squash, toText, unescape } from "./html.js";
import { hwpText } from "./hwp.js";

const VIEW = "/out/regulation/regulationViewPop.do";
export const PORTAL = "https://rule.krx.co.kr/out/index.do";
const site = new Site("https://rule.krx.co.kr");
let session;
let viewed = new Set(); // 첨부는 이 접속에서 그 규정 화면을 연 적이 있어야 내려 준다

async function open() {
  viewed = new Set();
  const page = await site.text("/out/index.do");
  const m = /name:"_csrf", value:"([^"]+)"/.exec(page);
  if (!m) throw new Error("거래소 법무포털 첫 화면이 바뀌어 접속하지 못함");
  return m[1];
}
const connect = () => (session ??= open().catch((e) => ((session = undefined), Promise.reject(e))));
/** 세션이 끊겼을 수 있으므로 실패하면 한 번 새로 접속해 다시 한다. */
const withSession = (job, opt) =>
  site.queue(async () => {
    const mine = connect();
    try {
      return await job(await mine);
    } catch (e) {
      if (session === mine) site.cookies.clear(), (session = undefined);
      return job(await connect());
    }
  }, opt);

/** 이름이 정확히 같은 규정의 번호(bookid). */
async function find(title, csrf) {
  const form = { gbn: "out", stxt: title, index: "law_rule", schquery: "", pageno: "1", openyn: "Y", rulepageno: "1", _csrf: csrf, ruleSchGbn: "", ruledept: "", startPromuldt: "", endPromuldt: "", startStartdt: "", endStartdt: "", ruleSchTxt: title };
  form.searchForm = Object.entries(form).map(([k, v]) => `,${k}|${v}`).join("");
  const page = await site.text("/out/sch/outsearch.do", form);
  for (const m of page.matchAll(/goToView\('rule', '(\d+)', '\w'\)">([\s\S]{0,400}?)<\/dt>/g))
    if (squash(unescape(m[2].replace(/<[^>]+>/g, ""))) === title) return m[1];
  throw new Error(`거래소 법무포털에서 '${title}'을(를) 찾지 못함`);
}

const iso = (s) => {
  const m = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(s ?? "");
  return m ? `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}` : null;
};

export function parse(page, title) {
  const at = page.indexOf('id="innerbody"');
  // 포털은 시행 예정 판의 번호로 열어도 본문은 시행 중인 판을 보여 준다. 그래서 판은 연혁 첫 줄이 아니라 본문 머리에서 읽는다.
  const heads = [...page.slice(0, at).matchAll(/<p class="jang"[^>]*>([^<]*시행일[^<]*)</g)];
  const head = squash(unescape(heads.at(-1)?.[1] ?? "")).replace(/^\[|\]$/g, "");
  if (at < 0 || !head) throw new Error(`'${title}' 화면이 바뀌어 읽지 못함`);
  const end = page.indexOf('<div class="lawV_listW"', at);
  const body = page.slice(page.indexOf(">", at) + 1, end < 0 ? undefined : end);

  const articles = [];
  const chapter = { pyun: "", jang: "", jeol: "", gwan: "" };
  const order = Object.keys(chapter);
  const marks = [...body.matchAll(/<p class="(pyun|jang|jeol|gwan|buchik_title)">([\s\S]*?)<\/p>|<div[^>]*id="jo"[^>]*><a name="bon[^"]*"[^>]*>\s*<strong>([\s\S]*?)<\/strong>\s*<\/a>/g)];
  marks.forEach((m, i) => {
    const rest = body.slice(m.index + m[0].length, marks[i + 1]?.index);
    if (m[1] === "buchik_title") {
      const id = squash(toText(m[2]));
      if (id.startsWith("부칙")) articles.push({ id, where: "부칙", text: toText(rest) });
    } else if (m[1]) {
      chapter[m[1]] = squash(toText(m[2]));
      for (const k of order.slice(order.indexOf(m[1]) + 1)) chapter[k] = "";
    } else {
      articles.push({ id: squash(toText(m[3])), where: order.map((k) => chapter[k]).filter(Boolean).join(" > "), text: toText(rest) });
    }
  });
  if (!articles.length) throw new Error(`'${title}'에서 조문을 찾지 못함`);

  const effective = iso(/시행일\s*:?\s*([^>]*)/.exec(head)?.[1]);
  const history = [...page.matchAll(/goRegulationView\('(\d+)',\s*'\w',\s*'[^']*'\)">([\s\S]*?)<\/div>\s*<\/div>/g)].map((m) => {
    const label = squash(unescape(m[2].replace(/<[^>]+>/g, " "))).replace(title, "").trim();
    return { bookid: m[1], label, date: iso(label.replace(/^.*?(제정|개정)/, "")) };
  });
  const annexes = [], seen = new Set();
  for (const m of page.matchAll(/downFile\('[^']*'\+'_'\+'[^']*'\+'_'\+'[^']*','([^']+)','ATTACH'\);"[^>]*>\s*\[별표\s*(\d+(?:의\d+)?)\]([^<]*)/g)) {
    if (seen.has(m[2])) continue;
    seen.add(m[2]);
    annexes.push({ id: `별표 ${m[2]}`, title: squash(unescape(m[3])), file: m[1] });
  }
  return { version: head, effective, articles, history, annexes };
}

async function view(bookid, csrf, extra) {
  const page = await site.text(VIEW, { bookid, noformyn: "N", _csrf: csrf, ...extra });
  viewed.add(bookid);
  return page;
}

/** 시행 중인 판. 시행 전 개정이 있으면 upcoming 에 담는다. */
export const fetchRule = (title, today) =>
  withSession(async (csrf) => {
    const bookid = await find(title, csrf);
    let doc = parse(await view(bookid, csrf), title);
    doc.upcoming = doc.history.filter((h) => h.date && doc.effective && h.date > doc.effective && !h.date.startsWith("9999"));
    // 시행일이 됐는데 포털이 아직 앞 판을 보여 주면 그날 시행된 판을 연다
    const due = doc.upcoming.find((h) => h.date <= today);
    if (due) {
      const next = parse(await view(due.bookid, csrf, { oldyn: "N" }), title), rest = doc.upcoming.filter((h) => h.date > today);
      if (next.effective === due.date) doc = { ...next, upcoming: rest };
      else doc.warnings = [`${due.date}에 시행된 새 판(${due.label})을 열지 못해 그 앞 판을 줌. 원문 화면에서 확인할 것`];
    }
    doc.history = doc.history.slice(0, 5);
    return { ...doc, bookid, url: PORTAL };
  });

/** 시행 전 판의 본문. */
export const fetchUpcoming = (title, bookid) =>
  withSession(async (csrf) => ({ ...parse(await view(bookid, csrf, { oldyn: "N" }), title), bookid, url: PORTAL }));

/** 별표 하나의 첨부(HWP)를 받아 글로. 규정 화면을 먼저 열어야 내려 준다. */
export const fetchAnnex = (title, bookid, annex) =>
  withSession(async (csrf) => {
    if (!viewed.has(bookid)) await view(bookid, csrf);
    const token = JSON.parse(await site.text("/login/getData.do", { _csrf: csrf })).data._csrf;
    const raw = await site.request("/Download.do", { Serverfile: annex.file, Pcfilename: `${title}_${annex.id}.hwp`, folder: "ATTACH", _csrf: token }, { referer: VIEW });
    return hwpText(raw);
  }, { alone: true }); // 첨부를 동시에 받으면 파일 대신 안내 화면이 온다
