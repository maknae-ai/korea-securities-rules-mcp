import test from "node:test";
import assert from "node:assert/strict";
import { choose, posts, splitArticles, splitPages } from "../src/fss.js";

const row = (no, title, date, ...names) => `<tr><td><a href="#" onclick="selectGuide('${no}')">${title}</a></td><td>${date}</td><td>${names.map((n, i) => `<button onclick="getFSSFileUrl('id${no}','${i + 1} ')" title="${n}"></button>`).join("")}</td></tr>`;

test("작성기준은 오늘 시행 중인 판을 고르고 다음 판을 알린다", () => {
  const list = posts(row(1, "작성기준(2026.12.9. 시행)", "2026.12.09", "(붙임1) 기업공시서식 작성기준 개정(요약).pdf", "(붙임4) 기업공시서식 작성기준(2026.12.9. 시행).pdf") + row(2, "작성기준(2026.12.29. 시행)", "2026.12.29", "(붙임4) 기업공시서식 작성기준(2027.1.1. 시행).pdf"));
  const kind = { file: /기업공시서식\s*작성기준\s*\((\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?\s*시행\)\.pdf$/ };
  const now = choose(kind, list, "2026-12-31"), next = choose(kind, list, "2027-01-01");
  assert.deepEqual([now.effective, now.files[0].no, now.later], ["2026-12-09", "2", ["2027-01-01"]]);
  assert.deepEqual([next.effective, next.files[0].id, next.later], ["2027-01-01", "id2", []]);
});
test("안내서는 가장 최근 글을 고른다", () => {
  const p = choose({ post: /정정요구 사례집/ }, posts(row(1, "「2025 정정요구 사례집」 게시", "2025.12.23", "a.pdf") + row(2, "「2026 정정요구 사례집」 게시", "2026.12.29", "b.pdf", "c.zip")), "2026-12-31");
  assert.equal(p.version, "「2026 정정요구 사례집」 (2026.12.29 게시)");
  assert.deepEqual(p.files.map((f) => f.name), ["b.pdf"]);
});
test("목차에 있는 머리는 버리고 본문의 조를 쓴다", () => {
  const a = splitArticles("제1-1-1조(목적) ··· 3\n제1-1-2조(정의) ··· 4\n제1-1-1조(목적) 이 기준은 서식의 작성 방법을 정한다.\n제1-1-2조(정의) 용어의 뜻은 다음과 같다.");
  assert.deepEqual(a.map((x) => [x.id, x.text.includes("···")]), [["제1-1-1조(목적)", false], ["제1-1-2조(정의)", false]]);
});
test("안내서는 쪽수를 이름으로 나눈다", () => {
  const x = "가".repeat(1600);
  assert.deepEqual(splitPages([{ no: 1, text: x }, { no: 2, text: "" }, { no: 3, text: "나" }, { no: 4, text: x }], "발행공시").map((c) => c.id), ["발행공시 PDF 1~3쪽", "발행공시 PDF 4쪽"]);
});
