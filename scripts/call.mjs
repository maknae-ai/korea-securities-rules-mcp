// 개발용: node scripts/call.mjs <도구> '<JSON 입력>' … — 묶은 서버에 붙어 차례로 부르고 걸린 시간을 적는다.
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
const c = new Client({ name: "call", version: "0" });
await c.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL("../dist/server.mjs", import.meta.url))], env: { ...process.env } }));
const max = Number(process.env.MAX ?? 1500), a = process.argv.slice(2);
if (!a.length) console.log((await c.listTools()).tools.map((t) => t.name).join(", "));
for (let i = 0; i < a.length; i += 2) {
  const t = Date.now(), r = await c.callTool({ name: a[i], arguments: JSON.parse(a[i + 1] ?? "{}") }, undefined, { timeout: 240_000 });
  console.log(`\n### ${a[i]} ${a[i + 1]} — ${((Date.now() - t) / 1000).toFixed(1)}초${r.isError ? " 오류" : ""}\n${r.content[0].text.slice(0, max)}`);
}
await c.close();
