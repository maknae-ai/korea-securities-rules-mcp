import test from "node:test";
import assert from "node:assert/strict";
import { split } from "../src/fsc.js";

test("줄바꿈 없이 온 고시를 장-조 번호로 나눈다", () => {
  const a = split("제1장 총칙제1-1조(목적) 이 규정은 목적이다.제2장 모집제1절 일반제2-1조(대상)① 다음과 같다.1. 첫째2. 둘째.가. 하나② 제1-1조(목적)에 따른다.제2-1조의2(특례) 끝이다.");
  assert.deepEqual(a.map((x) => [x.id, x.where]), [["제1-1조(목적)", "제1장 총칙"], ["제2-1조(대상)", "제2장 모집제1절 일반"], ["제2-1조의2(특례)", "제2장 모집제1절 일반"]]);
  assert.equal(a[1].text, "① 다음과 같다.\n1. 첫째\n2. 둘째.\n가. 하나\n② 제1-1조(목적)에 따른다.");
});
test("뒤 조문을 제목까지 붙여 든 인용이 있어도 사이 조문을 잃지 않는다", () => {
  const a = split("제1-1조(가) 제3-1조(라)를 본다.제1-2조(나) 둘.제2-1조(다) 셋.제3-1조(라) 넷.");
  assert.deepEqual(a.map((x) => x.id), ["제1-1조(가)", "제1-2조(나)", "제2-1조(다)", "제3-1조(라)"]);
});
test("고시 원문 화면에서 부칙을 읽는다", async () => {
  const { parseAddenda } = await import("../src/law.js");
  const one = (no, t) => `<a id="J1"></a><div class="pgroup"><p class="pty3"><label><span class="bl">부 칙</span></label> <span class="sfon">&lt;${no}&gt;</span></a></p><p class="pty3_dep1"><span class="bl">제1조(시행일)</span> ${t}</p></div>`;
  const a = parseAddenda(one("제2021-41호, 2021. 10. 28.", "2021년 12월 1일부터 시행한다.") + one("제2024-53호, 2024. 12. 1.", "고시한 날부터 시행한다."));
  assert.deepEqual(a.map((x) => x.title), ["제2021-41호, 2021. 10. 28.", "제2024-53호, 2024. 12. 1."]);
  assert.match(a[0].text, /2021년 12월 1일부터/);
  assert.ok(!a[0].text.includes("고시한 날"));
});
