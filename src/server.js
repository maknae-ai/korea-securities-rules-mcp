#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { FSS_TITLES, TITLES, editions } from "./store.js";
import { LAW_NOTE, afterSetup, findRules, procedure, readRule, setup } from "./tools.js";
import { checkCitations } from "./cite.js";
import { saveReview } from "./render.js";
import { findRulings, readRuling } from "./rulings.js";
import { ADDENDA_TOOL, LAW_TOOLS, lawTool, readAddenda } from "./law.js";
import { serve } from "./remote.js";
import REVIEW from "../data/review.md";
import CSS from "../data/review.css";
import pkg from "../package.json" with { type: "json" };

const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true };
const reply = (job) => async (args) => {
  try {
    return { content: [{ type: "text", text: await job(args) }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text", text: e.message }] };
  }
};

/** 커넥터(--http)로 열 때는 우리 쪽에 아무것도 저장하지 않고, 사용자의 클로드가 문서를 만들게 틀을 준다. 배포를 금지한 금감원 자료와 회신 포털은 싣지 않는다. */
const PAGE_CSS = CSS.replace(/@font-face\{[\s\S]*?format\("woff2"\)\}\n?/, "").replace(/\nbutton\{[^\n]*/, "").replace(/button\{display:none\}/, "").trim();
const PAGE = `4. 의견서를 달라고 했으면 HTML 문서 하나로 만든다. 아티팩트를 만들 수 있으면 HTML 아티팩트로, 파일을 만들 수 있으면 .html 파일로 만들고 채팅에는 결론만 두세 줄 적는다. 둘 다 못 하면 전문을 채팅에 마크다운으로 쓴다.
   아래 틀과 CSS 를 글자 하나 바꾸지 말고 쓴다. 다른 색, 그림, 장식, 스크립트를 더하지 않는다. 절이 일곱이면 .bar 의 칸도 일곱이고, 지금 절까지 class="on" 을 단다.
   칸이 넷 이상인 표는 class="wide" 로 하고 td 마다 data-th="그 칸의 제목" 을 단다. 1,000 이나 10.8% 같은 숫자는 줄에서 갈리지 않게 <span class="nb"> 로 묶는다.

\`\`\`html
<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>제목</title><style>
${PAGE_CSS}
</style></head><body><main>
<div class="top"><span class="logo"><svg viewBox="110 110 292 292" width="22" height="22"><g transform="translate(168.8 256) skewX(-12)"><rect x="-27.2" y="-119.9" width="54.5" height="239.8" rx="9"/></g><g transform="translate(256 217.8) skewX(-12)"><rect x="-27.2" y="-81.75" width="54.5" height="163.5" rx="9"/></g><g transform="translate(343.2 256) skewX(-12)"><rect x="-27.2" y="-119.9" width="54.5" height="239.8" rx="9"/></g></svg><b>maknae</b><span>규정 검토서</span></span><span class="date">RULE REVIEW — 2027. 1. 1.</span></div>
<h1>제목</h1><div class="by"><span>작성 <b>AI</b></span><span>기준일 <b>2027. 1. 1.</b></span></div>
<div class="sum"><p>가장 중요한 결론 한 문장</p><p>둘째 결론</p></div>
<section><header><b>1</b><small>/ 7</small><span class="bar"><i class="on"></i><i></i><i></i><i></i><i></i><i></i><i></i></span><h2>질의의 요지</h2></header><div class="body"><p>본문</p><h3>가. 쟁점</h3><blockquote><p>"조문 그대로"</p></blockquote><table><thead><tr><th>칸</th></tr></thead><tbody><tr><td>값</td></tr></tbody></table></div></section>
</main></body></html>
\`\`\``;
const REMOTE_REVIEW = REVIEW.replace("마크다운으로 쓴다. 아래 틀을 지켜야 save_review 가 문서로 만든다.", "아래 짜임으로 쓴다.").replace("맞춰 보고 저장한다", "맞춰 보고 문서로 만든다").replace(/^4\. save_review 로 .*$/m, () => PAGE);

function create({ remote = false } = {}) {
  const guide = remote ? REMOTE_REVIEW : REVIEW, gate = remote ? (job) => job : afterSetup;
  const server = new McpServer({ name: pkg.name, title: "막내 규정 찾기", version: pkg.version, websiteUrl: "https://maknae.ai.kr" }, {
    instructions: `이 서버가 '막내'(막내인턴)다. 사용자가 '막내야', '막내한테 물어봐', '막내한테 의견서 써달라고 해'라고 하면 이 서버의 도구로 찾아 답하라는 뜻이다. 막내를 따로 부를 수 없다거나 대신 확인했다는 말은 하지 않는다. 이름을 부르지 않아도 아래 규정이나 법률을 묻는 말이면 이 서버를 쓴다. 규정과 법률은 웹 검색보다 이 서버의 원문을 먼저 읽는다. 최근에 바뀐 기준도 여기서 시행일과 부칙까지 나온다. 웹 검색은 이 서버에 없는 것을 물었을 때만 쓴다.
한국거래소·금융투자협회 규정과 금융위원회 「증권의 발행 및 공시 등에 관한 규정」, 「금융투자업규정」의 현행 원문을 찾아 읽는 서버. 있는 규정: ${TITLES.join(", ")}. ${remote ? "" : `사용자가 고르면 금융감독원 자료(${FSS_TITLES.join(", ")})도 있다. 처음 쓰는 컴퓨터에서는 도구가 규정 대신 사용자에게 물어볼 글을 준다. 그때는 그 글을 그대로 보여 주고 답을 기다린다.`}
발행·상장 업무 전반을 물으면 procedure 로 관련 조문을 모으고, 특정 내용을 물으면 find_rules 로 찾은 뒤 read_rule 로 전문을 읽는다.
${remote ? "" : "조문만으로 갈리지 않는 물음은 find_rulings 로 금융위·금감원이 답한 적이 있는지 찾는다. 회신은 조문보다 앞설 수 없고, 회신일 뒤에 바뀐 조문이 있으면 조문을 따른다.\n"}숫자·기한·요건은 read_rule 로 읽은 글만 근거로 답하고 규정 이름·조문 번호·판(시행일)을 함께 적는다. ⚠ 표시는 사용자에게 전한다. 기한이나 기준을 답할 때는 묻는 항목의 호·목이 그 조문의 단서('다만, 제1호다목은 …')에 들어 있는지 본 뒤에 답한다. 이 서버의 규정 조문을 하나라도 적은 답은 짧아도 내보내기 전에 check_citations 에 넣고, ✗ 가 나오면 조문을 다시 읽어 고친다. 대조했다는 말은 답에 적지 않아도 된다.
검토서·검토 의견·검토 보고를 써 달라고 하면 먼저 review_guide 를 읽고 그 짜임대로 쓴 뒤 check_citations 로 인용을 대조${remote ? "한다" : "하고 save_review 로 문서를 저장한다"}.
${LAW_NOTE}`,
  });
  if (!remote) server.registerTool("setup", {
    title: "규정 받아 두기",
    description: "규정 원문을 사용자 컴퓨터에 받아 둔다. 처음 한 번, 사용자가 무엇을 받을지 고른 뒤에만 부른다. 나중에 금감원 자료를 더 받거나 빼 달라고 할 때도 쓴다.",
    inputSchema: { choice: z.enum(["기본", "금감원 자료까지"]).describe("사용자가 고른 것") },
    annotations: { title: "규정 받아 두기", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: true },
  }, reply(setup));

  server.registerTool("find_rules", {
    title: "규정 찾기",
    description: "거래소·금융투자협회 규정, 금융위 발행공시규정과 금융투자업규정의 조문과 별표를 낱말로 찾는다. 규정에 쓰일 낱말로 적는다(예: '추가상장 수수료', '의무보유 제3자 배정'). 별표는 읽은 적이 없으면 제목만 찾는다.",
    inputSchema: {
      query: z.string().max(200).describe("찾을 낱말. 띄어 쓰면 모두 든 조문이 위로 온다"),
      rule: z.string().max(100).optional().describe("한 규정 안에서만 찾을 때 규정 이름(예: '코스닥 상장규정')"),
      limit: z.number().int().min(1).max(30).optional().describe("결과 수(기본 10)"),
    },
    annotations: { title: "규정 찾기", ...annotations },
  }, reply(gate(findRules)));

  server.registerTool("read_rule", {
    title: "조문·별표 읽기",
    description: "규정의 조문이나 별표 원문을 읽는다. 시행 전 개정이 그 조문을 바꾸면 바뀔 글도 함께 준다. article 을 빼면 목차를 준다.",
    inputSchema: {
      rule: z.string().max(100).describe("규정 이름. 줄여 써도 된다(예: '코스닥 상장규정 시행세칙', '인수업무규정')"),
      article: z.string().max(100).optional().describe("조문이나 별표(예: '제44조', '제10조의2', '별표 14')"),
      offset: z.number().int().min(0).optional().describe("긴 글을 이어 읽을 위치"),
    },
    annotations: { title: "조문·별표 읽기", ...annotations },
  }, reply(gate(readRule)));

  if (!remote) server.registerTool("find_rulings", {
    title: "금융위·금감원 회신 찾기",
    description: "금융위원회와 금융감독원이 실제 질의에 답한 법령해석과 비조치의견서를 제목과 본문에서 찾는다. '이렇게 해도 되나'처럼 조문만으로 갈리지 않는 물음에, 조문을 읽은 뒤 쓴다. 낱말은 짧게 적는다(예: '전환사채 전매제한').",
    inputSchema: { query: z.string().max(200).describe("찾을 낱말 한두 개"), limit: z.number().int().min(1).max(30).optional().describe("결과 수(기본 10)") },
    annotations: { title: "금융위·금감원 회신 찾기", ...annotations },
  }, reply(gate(findRulings)));

  if (!remote) server.registerTool("read_ruling", {
    title: "회신 읽기",
    description: "법령해석이나 비조치의견서 한 건의 질의요지, 회답, 이유를 읽는다. 회신일과 전제한 사실을 함께 전한다.",
    inputSchema: { id: z.string().max(100).describe("find_rulings 가 준 이름(예: '법령해석 4980')") },
    annotations: { title: "회신 읽기", ...annotations },
  }, reply(gate(readRuling)));

  server.registerTool("procedure", {
    title: "절차별 관련 조문",
    description: "발행·상장 업무를 순서대로 나눠 단계마다 볼 조문을 모아 준다. 준비된 절차: 사모 전환사채(CB) 발행, 주주배정 유상증자, 제3자배정 유상증자, 기업공개(IPO), 무보증 공모회사채.",
    inputSchema: {
      procedure: z.string().max(100).optional().describe("절차 이름(예: 'CB', '주주배정 유상증자', 'IPO'). 빼면 목록"),
      market: z.enum(["코스피", "코스닥"]).optional().describe("상장 시장"),
    },
    annotations: { title: "절차별 관련 조문", ...annotations },
  }, reply(gate(procedure)));

  server.registerTool("review_guide", {
    title: "규정 검토서 쓰는 법",
    description: "규정 검토서(검토 의견, 검토 보고, 규정상 되는지 따지는 문서)를 쓰기 전에 읽는다. 검토 순서, 문서 짜임, 인용 규칙을 준다. 짧은 질문에 답할 때는 쓰지 않는다.",
    inputSchema: {},
    annotations: { title: "규정 검토서 쓰는 법", ...annotations, openWorldHint: false },
  }, reply(async () => guide));

  server.registerTool("check_citations", {
    title: "인용 대조",
    description: "다 쓴 글을 통째로 받아, 이 서버에 있는 규정의 조와 항이 실제로 있는지와 큰따옴표로 옮긴 글이 원문과 같은지 대조한다. 호와 목은 보지 않는다. 법률·시행령 조문은 대조하지 않는다. 글을 줄이거나 나누지 말고 전부 넣는다.",
    inputSchema: { text: z.string().max(100_000).describe("대조할 글 전체") },
    annotations: { title: "인용 대조", ...annotations },
  }, reply(gate(checkCitations)));

  if (!remote) server.registerTool("save_review", {
    title: "검토서 문서로 저장",
    description: "다 쓰고 인용 대조까지 마친 규정 검토서를 디자인된 문서(HTML, 인쇄하면 A4 PDF)로 사용자 컴퓨터에 저장한다. 이미 있는 파일은 덮어쓰지 않는다.",
    inputSchema: {
      text: z.string().max(300_000).describe("검토서 전문(마크다운). '# 제목', '기준일: …', '## 1. 질의의 요지' 꼴"),
      summary: z.array(z.string().max(2000)).min(1).max(3).describe("맨 위 상자에 넣을 결론 1~3문장. 첫 문장이 가장 중요한 결론"),
    },
    annotations: { title: "검토서 문서로 저장", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, reply(gate(saveReview)));

  // 법제처 서버에는 부칙을 주는 도구가 없어 어느 방식에서나 여기서 준다
  server.registerTool("read_addenda", { title: ADDENDA_TOOL[0], description: ADDENDA_TOOL[1], inputSchema: ADDENDA_TOOL[2], annotations: { title: ADDENDA_TOOL[0], ...annotations } }, reply(readAddenda));

  // 클로드 앱의 확장(.mcpb)은 이 서버 하나만 붙으므로 법제처 도구도 여기서 준다. 플러그인은 법제처 서버를 따로 붙인다
  if (remote || process.argv.includes("--app"))
    for (const [name, [title, description, inputSchema]] of Object.entries(LAW_TOOLS))
      server.registerTool(name, { title, description, inputSchema, annotations: { title, ...annotations } }, reply((args) => lawTool(name, args)));

  // 커넥터에는 넣지 않는다: 폰 앱에서 막내를 누르면 질문 칸이 먼저 떠서 이걸 채워야 쓸 수 있는 줄 안다
  if (!remote) server.registerPrompt("review", {
    title: "규정 검토서",
    description: "상황을 적으면 관련 규정을 읽고 규정 검토서를 씁니다",
    argsSchema: { question: z.string().max(20_000).describe("검토할 상황과 궁금한 점") },
  }, ({ question }) => ({ messages: [{ role: "user", content: { type: "text", text: `${guide}\n\n위 방법대로 아래 사안의 규정 검토서를 써 주세요.\n\n${question}` } }] }));

  return server;
}

const port = process.argv.includes("--http") ? Number(process.argv[process.argv.indexOf("--http") + 1] || 8790) : 0;
if (port) {
  process.env.RULES_SETUP = "basic";
  serve(() => create({ remote: true }), port, editions);
  // 자정이 지나면 첫 질문을 기다리지 않고 그날 판을 받아 둔다. 같은 날에는 받아 둔 것을 보므로 사이트를 다시 부르지 않는다
  const warm = () => editions().catch((e) => console.error(`${new Date().toISOString()} 규정 받기: ${e.message}`));
  warm();
  setInterval(warm, 600_000);
} else await create().connect(new StdioServerTransport());
