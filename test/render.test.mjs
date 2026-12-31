import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";

// .css 를 글로 읽는 것은 묶을 때뿐이라, 시험도 같은 방식으로 묶어서 부른다
const out = await build({ entryPoints: ["src/render.js"], bundle: true, write: false, platform: "node", format: "esm", external: ["markdown-it", "kordoc", "cfb"], loader: { ".css": "text", ".woff2": "base64" }, logLevel: "silent" });
const file = new URL("../src/.render-test.mjs", import.meta.url);
const fs = await import("node:fs/promises");
await fs.writeFile(file, out.outputFiles[0].text);
const { toHtml } = await import(file.href).finally(() => fs.rm(file));

test("검토서를 문서로: 제목·기준일·절 번호·표·목록", () => {
  const h = toHtml("앞말\n# 가상에 관한 검토\n\n기준일: 2026. 1. 1.\n\n## 1. 질의의 요지\n쟁점:\n- 하나\n\n## 2. 결론\n표:\n| 가 | 나 |\n|---|---|\n| 1 | 2 |\n", { summary: ["**된다**"], checked: "대조함" });
  assert.match(h, /<h1>가상에 관한 검토<\/h1>/);
  assert.match(h, /기준일 <b>2026\. 1\. 1\.<\/b>/);
  assert.equal((h.match(/<section>/g) ?? []).length, 2);
  assert.match(h, /<li>하나<\/li>/);
  assert.match(h, /<table>/);
  assert.match(h, /<strong>된다<\/strong>/);
  assert.doesNotMatch(h, /앞말/);
  assert.doesNotMatch(toHtml("# 가\n## 1. 나\n이 문서는 변호사의 의견이 아닙니다.\n\n---\n더 알려주시면 계산해 드립니다."), /계산해/);
});
test("글 속 HTML 은 실행되지 않는다", () => {
  const h = toHtml("# <img src=x onerror=alert(1)>\n## 1. 가\n<script>alert(1)</script>\n[x](javascript:alert(1))\n", { summary: ["<b>x</b>"] });
  assert.doesNotMatch(h, /<script>|<img|href="javascript/);
});
test("고지 문장이 앞에 있어도 뒤의 절을 지우지 않는다", () => {
  const h = toHtml("# 가\n이 문서는 변호사의 의견이 아닙니다.\n## 1. 나\n본문\n## 2. 다\n끝글");
  assert.equal((h.match(/<section>/g) ?? []).length, 2);
  assert.match(h, /끝글/);
});
test("줄 첫머리의 날짜를 번호 목록으로 만들지 않는다", () => {
  const h = toHtml("# 가\n## 1. 나\n2027. 1. 1. 시행된다.\n\n- 2027. 2. 16.경\n\n1. 하나\n2. 둘");
  assert.match(h, /<p>2027\. 1\. 1\. 시행된다/);
  assert.match(h, /<li>2027\. 2\. 16\.경/);
  assert.equal((h.match(/<ol/g) ?? []).length, 1);
});
