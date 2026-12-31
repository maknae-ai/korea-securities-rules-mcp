// 법제처 공식 MCP(www.law.go.kr/lawmcp)에 대신 물어 준다. 클로드 앱의 확장 하나만 설치한 사람도 법률과 판례를 찾게 한다.
import { z } from "zod";
import { Site } from "./http.js";

const site = new Site("https://www.law.go.kr");

/** 도구 하나를 불러 받은 글. */
export async function law(name, args) {
  let t = await site.text("/lawmcp", undefined, { json: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, timeout: 120_000 }); // 긴 글의 인용 대조는 1분 넘게 걸린다
  if (/^(event|data):/m.test(t)) t = t.split("\n").filter((l) => l.startsWith("data:")).at(-1).slice(5);
  const j = JSON.parse(t);
  if (j.error) throw new Error(`법제처: ${j.error.message}`);
  const text = j.result.content.map((c) => c.text ?? "").join("");
  if (j.result.isError) throw new Error(`법제처: ${text.slice(0, 500)}`);
  return text;
}

const s = (d) => z.string().describe(d), n = (d) => z.number().int().describe(d);
const LAW = s("법령 이름(예: '자본시장과 금융투자업에 관한 법률 시행령')");
export const LAW_TOOLS = {
  search_law_name: ["법령 이름 찾기", "법률·시행령·시행규칙을 이름이나 약칭으로 찾는다.", { query: s("법령 이름에 든 낱말") }],
  search_articles_in_law: ["법령 안에서 조문 찾기", "한 법령 안에서 낱말로 조문을 찾는다. 조문 번호를 모를 때 쓴다.", { law_name: LAW, query: s("찾을 낱말"), limit: n("결과 수").optional() }],
  get_article: ["법령 조문 읽기", "법률·시행령의 조문 전문을 준다. 법령 내용은 이 도구로 받은 글만 인용한다. 제59조의2 는 no=59, branch='2'.", { law_name: LAW, no: n("조 번호"), branch: s("가지번호").optional() }],
  get_attached_form: ["법령 별표 읽기", "법령의 별표와 서식을 준다. 과태료나 과징금 기준처럼 별표에만 있는 숫자를 볼 때 쓴다.", { law_name: LAW, no: s("별표 번호").optional(), query: s("찾을 낱말").optional() }],
  get_upcoming_changes: ["법령 시행 예정 개정", "공포됐지만 아직 시행되지 않은 개정과 그 내용을 준다.", { law_name: LAW }],
  search_precedent: ["판례 찾기", "판례 목록을 준다. 쟁점으로 찾을 때는 full_text=true.", { query: s("찾을 낱말").optional(), full_text: z.boolean().optional().describe("본문에서 찾기"), case_no: s("사건번호").optional(), court: s("법원 이름(예: '대법원')").optional(), display: n("결과 수").optional() }],
  get_precedent: ["판례 읽기", "판시사항, 판결요지와 판결문을 준다.", { prec_id: s("search_precedent 가 준 번호").optional(), case_no: s("사건번호").optional(), offset: n("이어 읽을 위치").optional() }],
  verify_citations: ["법령 인용 대조", "글에 인용한 법률·시행령 조문이 실제로 있는지 원문과 대조한다. 거래소·협회 규정은 check_citations 로 본다.", { text: s("대조할 글 전체") }],
};
