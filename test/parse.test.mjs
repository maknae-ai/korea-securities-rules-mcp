// 사이트에 붙지 않는 시험. 규정 원문 대신 같은 모양의 지어낸 글을 쓴다.
import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "../src/krx.js";
import { split } from "../src/kofia.js";
import { articleKey, pick, resolve, snippet } from "../src/store.js";
import { toText } from "../src/html.js";
import { PROCEDURES, procedure } from "../src/tools.js";
import RULES from "../data/rules.json" with { type: "json" };

const page = (head) => `
<div onclick=" goRegulationView('3','N', '제3차')"><div><b>가상 규정</b></div><div>제3차 일부개정 2027. 01. 01. 규정 제3호</div></div>
<div onclick=" goRegulationView('2','N', '제2차')"><div><b>가상 규정</b></div><div>제2차 일부개정 2026. 09. 23. 규정 제2호</div></div>
<p class="title">가상 규정</p><p class="jang" style="color:red">${head}</p>
<div class="innerbody" id="innerbody" style="x">
<p class="pyun"><a name="1">제1편&nbsp;총칙</a></p><p class="jang"><a name="2">제1장&nbsp;통칙</a></p>
<div id="9"><img src="icon_print.gif" class="histIcon"/><div class="Mjo" id="jo"><a name="bon1" style="a"><strong>제1조(목적)</strong></a>목적은 다음과 같다.<br/><div id="ho">제9조(인용)에 따른 것 <br/></div></div></div>
<p class="jang"><a name="3">제2장&nbsp;본문</a></p>
<div class="Mjo" id="jo"><a name="bon2"><strong>제2조의2(산식)</strong></a>식은 <img src="a.gif"/> 이다.<TABLE><TR><TD>구분</TD><TD>금액</TD></TR></TABLE></div>
<p class="buchik_title"><a name="4">부칙 &lt;제2호, 2026. 9. 23.&gt;</a></p><div id="jo"><a name="buc1"><strong>제1조(시행일)</strong></a>오늘부터 시행한다.</div>
</div><div class="lawV_listW"><p class="textLink">제1조 목적</p></div>
<span onclick="downFile('a'+'_'+'b'+'_'+'c','srv1.hwp','ATTACH');" class="x">[별표 1] 수수료&lt;개정 2026. 1. 1.&gt;</span>
<span onclick="downFile('a'+'_'+'b'+'_'+'c','srv2.hwp','ATTACH');" class="x">[별표2의2] 서류</span>`;
const doc = parse(page("[일부개정 2026. 9. 23 규정 제2호 &lt;시행일 : 2026. 9. 23&gt;]"), "가상 규정");

test("거래소: 판은 연혁 첫 줄이 아니라 본문 머리에서 읽는다", () => {
  assert.equal(doc.effective, "2026-09-23");
  assert.match(doc.version, /제2호/);
  assert.deepEqual(doc.history.map((h) => h.date), ["2027-01-01", "2026-09-23"]);
});
test("거래소: 본문 속 인용에서 조문이 끊기지 않고 목차가 섞이지 않는다", () => {
  assert.deepEqual(doc.articles.map((a) => a.id), ["제1조(목적)", "제2조의2(산식)", "부칙 <제2호, 2026. 9. 23.>"]);
  assert.match(doc.articles[0].text, /제9조\(인용\)에 따른 것/);
  assert.equal(doc.articles[1].where, "제1편 총칙 > 제2장 본문");
  assert.doesNotMatch(doc.articles[2].text, /제1조 목적/);
});
test("거래소: 그림은 표시하고 표는 한 줄로 적는다", () => {
  assert.match(doc.articles[1].text, /\[그림/);
  assert.match(doc.articles[1].text, /\| 구분 \| 금액 \|/);
  assert.doesNotMatch(doc.articles[0].text, /그림/);
});
test("거래소: 별표 이름과 파일을 짝짓는다", () =>
  assert.deepEqual(doc.annexes.map((a) => [a.id, a.file]), [["별표 1", "srv1.hwp"], ["별표 2의2", "srv2.hwp"]]));
test("거래소: 화면이 바뀌면 빈 글 대신 오류를 낸다", () => assert.throws(() => parse("<html></html>", "가상 규정"), /바뀌어/));

const law = ["제1조(목적) 가", "제2조(정의)", "제5조(먼 인용)에 따라 정한다", "제1조(목적)에 따른다", "제3조(범위) 나", "제3조의2(예외) 다",
  "부칙 <2026. 1. 1>", "시행한다", "<별표 1> <개정 2026. 1. 1>", "제재 기준", "<별표 2> <삭제 2012.1.1>", "<별지 제1호 서식>", "신청서"].join("\n");
test("금투협: 조문·부칙·별표를 나누고 삭제된 별표를 뺀다", () => {
  const ids = split(law).map((a) => a.id);
  assert.ok(ids.includes("별표 1") && ids.includes("별지 1") && !ids.includes("별표 2"));
  assert.equal(ids.filter((x) => x === "제1조(목적)").length, 1);
});
test("조문 이름을 여러 모양으로 받는다", () => {
  for (const [a, b] of [["44", "제44조"], ["44조의2", "제44조의2"], ["제 44 조", "제44조"], ["2-15조", "제2-15조"], ["[별표14]", "별표 14"], ["별표 2의2", "별표 2의2"], ["별지 제1호", "별지 1"], ["2부 유상증자의 경우", "2부 유상증자의 경우"]]) assert.equal(articleKey(a), b);
  assert.deepEqual(pick(doc, "2조의2").map((a) => a.id), ["제2조의2(산식)"]);
  assert.equal(pick(doc, "제2조").length, 0);
});
test("규정 이름을 줄여 써도 찾고, 모호하면 후보를 알린다", () => {
  assert.equal(resolve("코스닥 상장규정"), "코스닥시장 상장규정");
  assert.equal(resolve("코스피 상장규정 시행세칙"), "유가증권시장 상장규정 시행세칙");
  assert.equal(resolve("인수업무규정"), "증권 인수업무 등에 관한 규정");
  assert.throws(() => resolve("상장규정"), /여럿/);
  assert.throws(() => resolve("민법"), /없는 규정/);
});
test("절차 묶음은 있는 규정만 가리키고 별칭이 겹치지 않는다", async () => {
  const titles = new Set(Object.values(RULES).flatMap(Object.keys)), alias = Object.values(PROCEDURES).flatMap((p) => p.aliases);
  for (const i of Object.values(PROCEDURES).flatMap((p) => p.steps).flatMap((s) => s.items)) assert.ok(i.law || titles.has(i.rule), JSON.stringify(i));
  assert.equal(new Set(alias).size, alias.length);
  assert.match(await procedure({ procedure: "합병" }), /맞는 절차가 없음/);
});
test("발췌와 HTML", () => {
  assert.match(snippet("가나다\n상장 수수료는 얼마\n라", "상장수수료"), /수수료/);
  assert.equal(toText("a &lt;b&gt;&nbsp;c<br/>d"), "a <b> c\nd");
});

test("협회 방화벽이 막은 글을 규정으로 읽지 않는다", async () => {
  const { blocked } = await import("../src/kofia.js");
  assert.equal(blocked(Buffer.from("<h2> KOFIA web-firewall security policies that are contrary to the request / response has been blocked. </h2>")), true);
  assert.equal(blocked(Buffer.from("<html>제1조(목적)</html>")), false);
});
