// 금융위원회 고시 — 법제처 공식 MCP(www.law.go.kr/lawmcp)에서 본문을 받아 조문으로 나눈다.
// '제5-22조'처럼 장-조로 번호를 매긴 고시는 그 MCP 에서 조문 하나만 받을 수 없어 여기서 맡는다.
import { Site } from "./http.js";
import { law, parseAddenda, turn } from "./law.js";

const queue = new Site("https://www.law.go.kr"); // 한 고시의 여러 요청을 한 줄에 세운다
const call = async (name, args) => JSON.parse(await law(name, args));

const ART = /제\d+-\d+조(?:의\d+)?\([^()]{1,40}(?:\([^()]*\)[^()]*)?\)/g;
const PART = /(?:제\d+(?:편|장|절|관)(?:의\d+)?\s*(?:(?!제\d)[^.①②<>()]){1,40})+$/;
/** 한 덩어리로 온 글을 항·호·목마다 줄로. 띄어쓰기 말고는 바꾸지 않는다. */
const lines = (s) => s.replace(/(?<=\S)(?=[①-⑳])/g, "\n").replace(/(?<=[가-힣>.):])(?=\d{1,2}\. \S)/g, "\n").replace(/(?<=[.>])(?=[가-하]\. \S)/g, "\n").trim();

export function split(text) {
  // 조문 머리와, 본문 속에서 제목까지 붙여 든 인용이 같은 모양으로 섞여 있다. 번호가 앞으로만 가면서 가장 길게 이어지는 것이 머리다
  const all = [...text.matchAll(ART)].map((m) => {
    const [, a, b, c] = /제(\d+)-(\d+)조(?:의(\d+))?/.exec(m[0]);
    return { k: +a * 1e6 + +b * 1e3 + +(c ?? 0), at: m.index, id: m[0], n: 1, prev: null };
  });
  all.forEach((x, i) => { for (const y of all.slice(0, i)) if (y.k < x.k && y.n + 1 > x.n) (x.n = y.n + 1), (x.prev = y); });
  const cuts = [];
  for (let x = all.reduce((m, y) => (!m || y.n > m.n ? y : m), null); x; x = x.prev) cuts.unshift(x);
  let where = PART.exec(text.slice(0, cuts[0]?.at))?.[0].trim() ?? "";
  return cuts.map((c, i) => {
    let body = text.slice(c.at + c.id.length, cuts[i + 1]?.at);
    const here = where, part = PART.exec(body);
    if (part && cuts[i + 1]) (where = part[0].trim()), (body = body.slice(0, part.index));
    return { id: c.id, where: here, text: lines(body) };
  });
}

const day = (s) => s.replace(/(\d{4})(\d{2})(\d{2})/, "$1-$2-$3");

export const fetchRule = (title) =>
  queue.queue(async () => {
    const now = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10).replaceAll("-", "");
    const found = (await call("search_admin_rules", { query: title })).행정규칙 ?? [];
    const live = found.filter((r) => r.이름 === title && r.현행연혁 === "현행").sort((a, b) => b.시행일자 - a.시행일자);
    // 시행일이 가까우면 법제처가 다음 판만 '현행'으로 내놓는다. 그때는 그 판을 주되 아직 시행 전임을 앞세워 알린다
    const hit = live.find((r) => r.시행일자 <= now) ?? live.at(-1);
    if (!hit) throw new Error(`법제처에서 시행 중인 '${title}'을(를) 찾지 못함`);
    const early = hit.시행일자 > now;
    const doc = await call("get_admin_rule", { id: hit.일련번호, no: "5" });
    const articles = split((doc.조문 ?? []).map((a) => a.내용 ?? "").join("\n"));
    if (articles.length < 20) throw new Error(`'${title}' 본문 형식이 바뀌어 조문으로 나누지 못함`);
    // 조문을 주는 도구에는 부칙이 없어 원문 화면에서 읽는다. 못 읽어도 조문은 준다
    const tail = await turn(() => queue.text(`/LSW/admRulInfoR.do?admRulSeq=${hit.일련번호}`)).then((h) => parseAddenda(h.slice(Math.max(0, h.indexOf("부칙 영역")))), () => []);
    articles.push(...tail.toReversed().map((t) => ({ id: `부칙 <${t.title.replace(/호\s*,\s*/, "호, ")}>`, where: "부칙", text: t.text })));
    return {
      version: `${hit.종류} 제${hit.발령번호}호 <시행일 : ${day(hit.시행일자)}>`, effective: day(hit.시행일자), articles, annexes: [], history: [], upcoming: [],
      warnings: [...(early ? [`오늘 시행 중인 판이 아니라 ${day(hit.시행일자)}부터 시행되는 판임. 법제처가 이 판만 내주므로, 오늘 적용되는 글은 원문 화면의 연혁에서 확인할 것`] : []), tail.length ? "별표·별지는 실려 있지 않음. 원문 화면에서 확인할 것" : "부칙과 별표·별지는 실려 있지 않음. 단계 적용이나 경과조치, 별표는 원문 화면에서 확인할 것"],
      url: doc.출처 ?? `https://www.law.go.kr/LSW/admRulInfoP.do?admRulSeq=${hit.일련번호}`,
    };
  });
