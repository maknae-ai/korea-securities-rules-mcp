import test from "node:test";
import assert from "node:assert/strict";
import { once, parse } from "../src/rulings.js";

test("회신 화면에서 질의요지, 회답, 이유를 줄을 살려 읽는다", () => {
  const d = parse(`<table><tr><th>처리구분</th><td>완료</td></tr></table><table><tr><th>회신일</th><td> 2026-04-16 </td></tr>
    <tr><th scope="row">질의요지</th><td><p>□ 가능한지</p><p>ㅇ &lsquo;규정&rsquo; 제2-2조</p></td></tr><tr><th>회답</th><td>□ 보기 어렵습니다.<br/>끝</td></tr><!-- <tr><th>이유</th><td>숨은 글</td></tr> --></table>`);
  assert.deepEqual(d, { 처리구분: "완료", 회신일: "2026-04-16", 질의요지: "□ 가능한지\nㅇ ‘규정’ 제2-2조", 회답: "□ 보기 어렵습니다.\n끝" });
});
test("합친 칸이 되풀이된 줄은 한 번만 쓴다", () => {
  assert.equal(once("제목\n| 담당부서 | 가과 | 담당자 | 홍길동 |\n| 회답 | 됩니다 | 됩니다 |  | 됩니다 |"), "제목\n| 회답 | 됩니다 |");
});
test("회답 칸 안에 표가 있어도 그 뒤를 버리지 않는다", () => {
  const d = parse("<table><tr><th>회답</th><td>가능합니다.<table><tr><td>가</td><td>나</td></tr></table>다만, 공모는 안 됩니다.</td></tr><tr><th>이유</th><td>까닭</td></tr></table>");
  assert.match(d.회답, /가 \| 나[\s\S]*다만, 공모는 안 됩니다\./);
  assert.equal(d.이유, "까닭");
});
