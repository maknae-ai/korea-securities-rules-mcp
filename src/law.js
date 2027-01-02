// 법제처 공식 MCP(www.law.go.kr/lawmcp)에 대신 물어 준다. 클로드 앱의 확장 하나만 설치한 사람도 법률과 판례를 찾게 한다.
import { z } from "zod";
import { Site } from "./http.js";
import { toText } from "./html.js";
import SPECIAL from "../data/special.json" with { type: "json" };

const site = new Site("https://www.law.go.kr");

// 여럿이 한꺼번에 물어도 법제처에는 여덟 건씩만 부른다
const LANES = 8, LINE = 80, waiting = [];
let busy = 0;
export async function turn(job) {
  if (busy >= LANES) {
    if (waiting.length >= LINE) throw new Error("지금 법제처에 묻는 사람이 많음. 1분쯤 뒤에 다시 할 것");
    await new Promise((ok) => waiting.push(ok));
  } else busy++;
  try { return await job(); } finally { waiting.length ? waiting.shift()() : busy--; }
}

/** 도구 하나를 불러 받은 글. */
export const law = (name, args) => turn(() => ask(name, args));
async function ask(name, args) {
  let t = await site.text("/lawmcp", undefined, { json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, timeout: 120_000 }); // 긴 글의 인용 대조는 1분 넘게 걸린다
  if (/^(event|data):/m.test(t)) t = t.split("\n").filter((l) => l.startsWith("data:")).at(-1).slice(5);
  const j = JSON.parse(t);
  if (j.error) throw new Error(`법제처: ${j.error.message}`);
  const text = j.result.content.map((c) => c.text ?? "").join("");
  if (j.result.isError) throw new Error(`법제처: ${text.slice(0, 500)}`);
  return text;
}

/** 상법 조문을 읽으면 상장사에 따로 적용되는 특례를 함께 알린다. 상법만 보고 상장사 일을 답하지 않게. */
export const special = (law_name, no, branch) => (law_name.replace(/\s/g, "") === "상법" && SPECIAL[`${no}${branch ? `의${branch}` : ""}`]) || [];
export async function lawTool(name, args) {
  const text = await law(name, args);
  const more = name === "get_article" ? special(args.law_name, args.no, args.branch) : [];
  return more.length ? `${text}\n\n⚠ 상장사 일이면 이 조문만으로 답하지 말 것. 상장사에 따로 적용되는 특례가 있으니 함께 읽을 것: ${more.join(" / ")}` : text;
}

const s = (d, max = 200) => z.string().max(max).describe(d), n = (d) => z.number().int().describe(d);
const LAW = s("법령 이름(예: '자본시장과 금융투자업에 관한 법률 시행령')");
export const LAW_TOOLS = {
  search_law_name: ["법령 이름 찾기", "법률·시행령·시행규칙을 이름이나 약칭으로 찾는다.", { query: s("법령 이름에 든 낱말") }],
  search_articles_in_law: ["법령 안에서 조문 찾기", "한 법령 안에서 낱말로 조문을 찾는다. 조문 번호를 모를 때 쓴다.", { law_name: LAW, query: s("찾을 낱말"), limit: n("결과 수").optional() }],
  get_article: ["법령 조문 읽기", "법률·시행령의 조문 전문을 준다. 법령 내용은 이 도구로 받은 글만 인용한다. 제59조의2 는 no=59, branch='2'.", { law_name: LAW, no: n("조 번호"), branch: s("가지번호").optional() }],
  get_attached_form: ["법령 별표 읽기", "법령의 별표와 서식을 준다. 과태료나 과징금 기준처럼 별표에만 있는 숫자를 볼 때 쓴다.", { law_name: LAW, no: s("별표 번호").optional(), query: s("찾을 낱말").optional() }],
  get_upcoming_changes: ["법령 시행 예정 개정", "공포됐지만 아직 시행되지 않은 개정과 그 내용을 준다.", { law_name: LAW }],
  search_precedent: ["판례 찾기", "판례 목록을 준다. 쟁점으로 찾을 때는 full_text=true.", { query: s("찾을 낱말").optional(), full_text: z.boolean().optional().describe("본문에서 찾기"), case_no: s("사건번호").optional(), court: s("법원 이름(예: '대법원')").optional(), display: n("결과 수").optional() }],
  get_precedent: ["판례 읽기", "판시사항, 판결요지와 판결문을 준다.", { prec_id: s("search_precedent 가 준 번호").optional(), case_no: s("사건번호").optional(), offset: n("이어 읽을 위치").optional() }],
  verify_citations: ["법령 인용 대조", "글에 인용한 법률·시행령 조문이 실제로 있는지 원문과 대조한다. 거래소·협회 규정은 check_citations 로 본다.", { text: s("대조할 글 전체", 100_000) }],
};

/** 법령 본문 화면(HTML)에서 부칙만 뽑는다. 공포된 차례대로 온다. */
export function parseAddenda(html) {
  const heads = [...html.matchAll(/<span class="sfon">&lt;([^<]*?제[\d-]+호[^<]*?)&gt;<\/span>/g)];
  return heads.map((m, i) => {
    const end = heads[i + 1]?.index ?? html.length, body = html.slice(m.index + m[0].length, end).split(/<a name="J\d+"|<div class="pgroup"|<div[^>]*id="(?:bylView|lsBylInfo)/)[0];
    return { title: toText(m[1]), text: toText(body.replace(/<(?:a|img|input|label)\b(?:"[^"]*"|[^">])*>/g, "")) };
  });
}

const kept = new Map(); // 같은 판을 다시 묻는 동안만 들고 있는다
async function addenda(name) {
  const info = JSON.parse(await law("get_law_info", { law_name: name }));
  const all = [info.현행_시행본, ...(info.시행예정 ?? [])].filter((v) => v?.mst);
  if (!all.length) throw new Error(`'${name}' 법령을 찾지 못함. search_law_name 으로 정식 이름을 확인할 것.`);
  const v = all.reduce((a, b) => (b.공포일자 > a.공포일자 ? b : a)); // 가장 늦게 공포된 판의 화면에 지금까지의 부칙이 모두 있다
  if (!kept.has(v.mst)) {
    const list = parseAddenda(await turn(() => site.text(`/LSW/lsInfoR.do?lsiSeq=${v.mst}&efYd=${v.ef_yd}&chrClsCd=010202&ancYnChk=0`)));
    if (!list.length) throw new Error("부칙을 읽지 못함. 법령정보센터에서 직접 확인하라고 알릴 것.");
    if (kept.size > 20) kept.delete(kept.keys().next().value);
    kept.set(v.mst, list);
  }
  return { name: info.법령명, list: kept.get(v.mst).toReversed(), url: `https://www.law.go.kr/LSW/lsInfoP.do?lsiSeq=${v.mst}&efYd=${v.ef_yd}` };
}

const MAX = 14_000;
const COUNT = "날짜 세는 법(민법 제157조, 제160조): '이 법 시행일'은 그 부칙 제1조가 정한 날이다. 시행일과 '…이 경과한 날'은 0시에 시작하므로 첫날을 넣어 센다. 보기: 2025. 4. 1. 시행이면 6개월이 경과한 날은 2025. 10. 1. 이고, 그날부터 1년은 2026. 9. 30. 에 끝난다(10. 1. 이 아니다). 끝나는 날이 쉬는 날이면 그 전 영업일까지 마치라고 함께 알린다. 산 날처럼 낮에 생긴 일부터 셀 때는 첫날을 뺀다.";
/** 부칙 읽기. query 가 있으면 그 조문이나 낱말이 든 조만, 시행일을 정한 조와 함께 준다. */
export async function readAddenda({ law_name, query }) {
  const { name, list, url } = await addenda(law_name);
  const art = /^제?\s*(\d+)\s*조(?:\s*의\s*(\d+))?/.exec(query?.trim() ?? ""), words = query?.trim().split(/\s+/) ?? [];
  const re = art && new RegExp(`제${art[1]}조${art[2] ? `의${art[2]}(?!\\d)` : "(?!의\\d)"}`);
  const hit = (t) => (re ? re.test(t) : words.every((w) => t.includes(w)));
  const out = [];
  let size = 0, left = 0;
  for (const { title, text } of list) {
    const jo = text.split(/\n(?=제\d+조(?:의\d+)?\s*\()/);
    const other = (t) => /^제\d+조(?:의\d+)?\s*\(다른 (?:법|법률|법령)(?:등)?의 (?:개정|폐지)/.test(t); // 이 법이 다른 법의 글자를 바꾸는 조
    const pick = jo.filter((t, i) => !other(t) && (!query || i === 0 || hit(t)));
    if (query && !jo.some((t) => hit(t) && !other(t))) continue;
    const piece = `## 부칙 <${title}>\n${pick.join("\n")}`;
    if (out.length && (size + piece.length > MAX || (!query && out.length >= 5))) { left++; continue; }
    out.push(piece.length > MAX ? `${piece.slice(0, MAX)}\n…(뒤가 잘림. query 로 좁힐 것)` : piece);
    size += piece.length;
  }
  if (!out.length) return `「${name}」 부칙 ${list.length}개 가운데 '${query}' 이(가) 든 것이 없음. 조문 번호나 다른 낱말로 다시 찾을 것. 원문: ${url}`;
  return [`# 「${name}」 부칙 (늦게 공포된 것부터)`, ...out, left ? `그 밖에 ${left}개가 더 있음. query 로 좁힐 것.` : "", COUNT, `원문: ${url}`].filter(Boolean).join("\n\n");
}
export const ADDENDA_TOOL = ["법령 부칙 읽기", "법률·시행령의 부칙 원문을 준다. 바뀐 법이 이미 있던 것(이미 산 주식, 이미 발행한 증권, 이미 선임한 사람)에 언제부터 언제까지 적용되는지는 조문이 아니라 부칙에 있다. 조문 읽기는 부칙을 주지 않으므로, 최근 3년 안에 생기거나 바뀐 조문의 시행일·기한·경과조치를 답할 때는 꼭 이 도구로 확인한다.", { law_name: LAW, query: s("바뀐 조문이나 낱말(예: '제341조의4', '자기주식'). 빼면 최근 부칙 다섯 개").optional() }];
