// 부품까지 dist/ 에 묶는다 — 쓰는 사람은 따로 내려받을 것이 없다. 한 파일로 합치면 부품끼리 불러오는 순서가 꼬여(zod) 조각으로 나눈다. 묶은 부품의 라이선스도 함께 적는다.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";

const optional = ["@huggingface/tokenizers", "@hyzyla/pdfium", "@rhwp/core", "libheif-js", "libheif-js/*", "onnxruntime-node", "puppeteer-core", "sharp", "zxing-wasm", "zxing-wasm/*"];
fs.rmSync("dist", { recursive: true, force: true });
const r = await build({
  entryPoints: ["src/server.js"], outdir: "dist", outExtension: { ".js": ".mjs" }, bundle: true, splitting: true, platform: "node", format: "esm", target: "node20",
  minify: true, keepNames: true, legalComments: "none", metafile: true, external: optional, loader: { ".md": "text", ".css": "text", ".woff2": "base64" }, logLevel: "warning",
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});
const names = [...new Set(Object.keys(r.metafile.inputs).map((p) => /.*node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(p)?.[1]).filter(Boolean))].sort();
const text = names.map((n) => {
  const dir = path.join("node_modules", n), p = JSON.parse(fs.readFileSync(path.join(dir, "package.json")));
  const file = [...fs.readdirSync(dir), ...(fs.existsSync(path.join(dir, "dist")) ? fs.readdirSync(path.join(dir, "dist")).map((f) => `dist/${f}`) : [])].find((f) => /^(?:dist\/)?(licen[sc]e|copying)/i.test(f));
  const notice = fs.readdirSync(dir).find((f) => /^notice/i.test(f));
  return [`${n} ${p.version} (${p.license})`, file ? fs.readFileSync(path.join(dir, file), "utf8").trim() : (/^#+ *Licen[sc]e[\s\S]*/im.exec(fs.readFileSync(path.join(dir, "README.md"), "utf8"))?.[0].trim() ?? "(라이선스 파일 없음)"), notice && fs.readFileSync(path.join(dir, notice), "utf8").trim()].filter(Boolean).join("\n\n");
});
fs.writeFileSync("THIRD_PARTY_LICENSES.txt", text.join(`\n\n${"=".repeat(70)}\n\n`) + "\n");
fs.chmodSync("dist/server.mjs", 0o755);
const size = fs.readdirSync("dist").reduce((n, f) => n + fs.statSync(path.join("dist", f)).size, 0);
console.log(`dist ${(size / 1e6).toFixed(1)}MB, 묶은 부품 ${names.length}개`);
