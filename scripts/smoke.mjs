// 처음 쓰는 컴퓨터처럼 처음부터 끝까지 써 본다: 한글 이름 사용자, 띄어쓰기 있는 폴더, 묶은 서버만.
// node scripts/smoke.mjs          사이트에 붙지 않는 것만
// node scripts/smoke.mjs --live   규정을 받아 읽고 검토서를 저장하는 것까지 (--fss 를 붙이면 금감원 PDF 도, --abroad 는 외국에서 막히는 거래소·협회를 뺀다)
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const live = process.argv.includes("--live"), fss = process.argv.includes("--fss"), abroad = process.argv.includes("--abroad");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "막내 시험 ")), home = path.join(root, "홍 길동"), dist = path.join(root, "플러그인 폴더", "dist");
fs.mkdirSync(home);
fs.cpSync(fileURLToPath(new URL("../dist", import.meta.url)), dist, { recursive: true });
const env = { ...process.env, HOME: home, USERPROFILE: home };
for (const k of ["RULES_SETUP", "RULES_CACHE_DIR", "REVIEWS_DIR"]) delete env[k];
const c = new Client({ name: "smoke", version: "0" });
await c.connect(new StdioClientTransport({ command: "node", args: [path.join(dist, "server.mjs")], env }));
const call = async (name, args = {}) => {
  const t = Date.now(), r = await c.callTool({ name, arguments: args }, undefined, { timeout: 280_000 }), text = r.content[0].text;
  console.log(`${r.isError ? "✗" : "✓"} ${name} ${((Date.now() - t) / 1000).toFixed(1)}초 — ${text.split("\n").find(Boolean).slice(0, 110)}`);
  assert.ok(!r.isError, text);
  return text;
};
try {
  console.log(process.platform, process.version, home);
  assert.match(await call("find_rules", { query: "추가상장 수수료" }), /처음 한 번만 여쭤봅니다/);
  assert.match(await call("review_guide"), /질의의 요지/);
  assert.ok(!fs.existsSync(path.join(home, ".cache")), "고르기 전에 무언가 받음");
  if (live) {
    const got = await call("setup", { choice: fss ? "금감원 자료까지" : "기본" });
    console.log(got);
    if (!abroad) assert.match(got, /기본 규정 (\d+)\/\1건을 받음/, got);
    assert.match(await call("read_rule", { rule: "증권의 발행 및 공시 등에 관한 규정", article: "제5-22조" }), /전환/);
    if (!abroad) {
      assert.match(await call("read_rule", { rule: "코스닥 상장규정 시행세칙", article: "별표 14" }), /수수료/);
      assert.match(await call("read_rule", { rule: "인수업무규정", article: "제10조의2" }), /신주인수권/);
    }
    assert.match(await call("find_rulings", { query: "전환사채", limit: 2 }), /법령해석/);
    assert.match(await call("read_addenda", { law_name: "상법", query: "제341조의4" }), /기존 자기주식에 대한 경과조치/);
    assert.match(await call("check_citations", { text: "증권의 발행 및 공시 등에 관한 규정 제5-22조와 제5-999조" }), /제5-999조이\(가\) 없음/);
    const saved = await call("save_review", { text: "# 시험용 검토: 의무보유\n\n기준일: 2026. 12. 31.\n\n## 1. 질의의 요지\n가\n\n## 2. 검토\n증권의 발행 및 공시 등에 관한 규정 제5-22조\n\n## 3. 결론\n나\n", summary: ["시험"] });
    const file = /저장함: (.+)/.exec(saved)[1];
    assert.ok(file.startsWith(home) && fs.readFileSync(file, "utf8").includes("시험용 검토: 의무보유"), file);
    if (fss) {
      let text = "";
      for (let i = 0; i < 28 && !/PDF \d+/.test(text); i++) {
        await new Promise((r) => setTimeout(r, 10_000));
        text = (await c.callTool({ name: "read_rule", arguments: { rule: "증권신고서 정정요구 사례집" } })).content[0].text;
      }
      assert.match(text, /PDF \d+/, text);
      console.log("✓ 금감원 PDF 를 읽음");
    }
  }
  console.log("모두 됨");
} finally {
  await c.close();
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
