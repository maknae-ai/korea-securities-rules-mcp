// 클로드 앱에서 두 번 눌러 설치하는 파일을 만든다: npm run build && node scripts/mcpb.mjs → out/maknae-intern.mcpb
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { LAW_TOOLS } from "../src/law.js";
const pkg = JSON.parse(fs.readFileSync("package.json"));
fs.rmSync("out", { recursive: true, force: true });
fs.mkdirSync("out/app", { recursive: true });
for (const f of ["dist", "LICENSE", "THIRD_PARTY_LICENSES.txt"]) fs.cpSync(f, `out/app/${f}`, { recursive: true });
fs.copyFileSync("assets/icon.png", "out/app/icon.png");
const own = [["find_rules", "규정 찾기"], ["read_rule", "조문·별표 읽기"], ["find_rulings", "금융위·금감원 답변 찾기"], ["read_ruling", "답변 읽기"], ["read_addenda", "법령 부칙 읽기"], ["procedure", "절차별 관련 조문"], ["review_guide", "의견서 쓰는 법"], ["check_citations", "인용 대조"], ["save_review", "의견서 저장"], ["setup", "규정 받아 두기"]];
fs.writeFileSync("out/app/manifest.json", JSON.stringify({
  manifest_version: "0.3", name: "maknae-intern", display_name: "막내인턴", version: pkg.version,
  description: "자본시장 법률 막내인턴. 거래소·금융투자협회·금융위 규정과 법률·판례 원문을 찾아 읽고 답합니다.",
  long_description: "물어보면 거래소·금융투자협회·금융위원회 규정과 금융위·금감원 답변, 법률과 판례의 원문을 그때 찾아 읽고 조문 번호와 함께 답합니다. 의견서도 써 줍니다.\n\n받은 규정은 이 컴퓨터에만 보관합니다. 법률이나 판례를 찾을 때는 법제처로, 당국 답변을 찾을 때는 금융규제·법령해석포털로 검색어가 갑니다. 변호사의 의견이 아닙니다.",
  author: { name: "maknae-ai", url: "https://maknae.ai.kr" }, homepage: "https://lawintern.maknae.ai.kr", license: "MIT", icon: "icon.png",
  server: { type: "node", entry_point: "dist/server.mjs", mcp_config: { command: "node", args: ["${__dirname}/dist/server.mjs", "--app"], env: {} } },
  tools: [...own, ...Object.entries(LAW_TOOLS).map(([k, [t]]) => [k, t])].map(([name, description]) => ({ name, description })),
  compatibility: { platforms: ["win32", "darwin"], runtimes: { node: ">=20.0.0" } },
}, null, 2));
execFileSync(process.platform === "win32" ? "npx.cmd" : "npx", ["-y", "@anthropic-ai/mcpb@2.1.2", "pack", "out/app", "out/maknae-intern.mcpb"], { stdio: "inherit", shell: process.platform === "win32" });
