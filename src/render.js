// 규정 검토서(마크다운) → 인쇄하면 그대로 A4 가 되는 HTML 한 파일.
import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import os from "node:os";
import path from "node:path";
import MarkdownIt from "markdown-it";
import CSS from "../data/review.css";
import FONT from "pretendard/dist/web/variable/woff2/PretendardVariable.woff2"; // 어느 컴퓨터에서 열어도 같은 글씨로 보이게 문서에 넣는다
import { inspect } from "./cite.js";
import { today } from "./store.js";

const DIR = process.env.REVIEWS_DIR || path.join(os.homedir(), "maknae-reviews");
const md = new MarkdownIt({ html: false, linkify: false, breaks: true }).disable("image"); // 문서를 열 때 밖에서 그림을 부르지 않게
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** 굵은 글씨만 있는 짧은 문단은 소제목으로 — 쪽 끝에 홀로 남지 않게 한다. */
const blocks = (s) => keep(cards(md.render(s).replace(/<p><strong>([^<]{1,40})<\/strong><\/p>/g, "<h4>$1</h4>")));
/** 1,000 · 70%, · 60%가 · 사임(회사 처럼 붙어 있어야 할 자리에서 줄이 갈리지 않게 묶는다(사파리가 가른다). */
const keep = (h) => h.replace(/>[^<]+/g, (t) => t.replace(/\d+(?:[.,]\d+)*%[,)가-힣]?|\d+(?:[.,]\d+)+[조억만]?[원주]?|[^\s(&;>]\([^\s&)]/g, "<span class=nb>$&</span>"));
/** 칸이 넷 이상인 표는 폰 폭에 못 들어간다. 폰에서 한 줄을 카드 하나로 펴 보이게 칸마다 제목을 달아 둔다. */
const cards = (h) => h.replace(/<table>[\s\S]*?<\/table>/g, (t) => {
  const th = [...t.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map((m) => m[1].replace(/<[^>]+>/g, "").replace(/"/g, "&quot;"));
  if (th.length < 4) return t;
  return t.replace("<table>", '<table class="wide">').replace(/<tr>[\s\S]*?<\/tr>/g, (r) => { let i = 0; return r.replace(/<td/g, () => `<td data-th="${th[i++] ?? ""}"`); });
});
const LOGO = `<svg viewBox="110 110 292 292" width="22" height="22" aria-hidden="true">${[[168.8, 256, 239.8], [256, 217.8, 163.5], [343.2, 256, 239.8]]
  .map(([x, y, h]) => `<g transform="translate(${x} ${y}) skewX(-12)"><rect x="-27.2" y="${-h / 2}" width="54.5" height="${h}" rx="9"/></g>`).join("")}</svg>`;

export function toHtml(text, { summary = [], checked = "" } = {}) {
  const src = text.replace(/\r/g, "").slice(Math.max(0, text.search(/^# /m)))
    .replace(/^(\s*(?:[-*>]\s+)*)(\d{4})\.(?=\s*\d{1,2}\.)/gm, "$1$2\\.") // 줄 첫머리의 '2027. 1. 1.' 은 번호 목록이 아니라 날짜다
    .replace(/^(?!\s*(?:[-*|>#]|\d+\.\s))(\S.*)\n(?=[-*] |\d+\. |\|)/gm, "$1\n\n") // 문단 바로 아래 붙여 쓴 목록·표도 목록·표로
    .replace(/^(.*변호사의 의견이 아닙니다.*)$(?![\s\S]*^## )[\s\S]*/m, "$1\n"); // 마지막 고지 뒤의 대화 말은 문서에 넣지 않는다
  const title = /^# (.+)$/m.exec(src)?.[1].replace(/[*_`]/g, "").trim() || "규정 검토";
  const date = /^\**기준일\**\s*[:：]\s*\**\s*(.+?)\**\s*$/m.exec(src)?.[1] ?? today().replaceAll("-", ". ");
  const body = src.replace(/^# .+$/m, "").replace(/^\**기준일\**\s*[:：].*$/m, "");
  const [lead, ...parts] = body.split(/^## /m), total = parts.length;
  const sections = parts.map((p, i) => {
    const nl = p.indexOf("\n"), name = (nl < 0 ? p : p.slice(0, nl)).replace(/^\d+\.\s*/, "").replace(/[*_`]/g, "").trim();
    const bar = Array.from({ length: total }, (_, k) => `<i${k <= i ? ' class="on"' : ""}></i>`).join("");
    return `<section><header><b>${i + 1}</b><small>/ ${total}</small><span class="bar">${bar}</span><h2>${esc(name)}</h2></header><div class="body">${blocks(nl < 0 ? "" : p.slice(nl + 1))}</div></section>`;
  });
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS.replace("__FONT__", FONT)}</style></head>
<body><main><div class="top"><span class="logo">${LOGO}<b>maknae</b><span>규정 검토서</span></span><span class="date">RULE REVIEW — ${esc(date)}</span></div>
<h1>${esc(title)}</h1>
<div class="by"><span>작성 <b>AI</b></span><span>기준일 <b>${esc(date)}</b></span></div>
${summary.length ? `<div class="sum">${keep(summary.map((s) => `<p>${md.renderInline(s)}</p>`).join(""))}</div>` : ""}
${lead.trim() ? `<div class="lead">${blocks(lead)}</div>` : ""}${sections.join("\n")}
${checked ? `<p class="checked">${esc(checked)}</p>` : ""}</main>
<button onclick="print()">PDF로 저장</button></body></html>`;
}

/** 저장한 문서를 브라우저에 띄운다. 띄우지 못해도 저장은 된 것이다. */
function show(file) {
  const cmd = { win32: "explorer.exe", darwin: "open" }[process.platform];
  if (!cmd || process.env.CI) return false;
  try { spawn(cmd, [file], { stdio: "ignore", detached: true }).on("error", () => {}).unref(); return true; } catch { return false; }
}

export async function saveReview({ text, summary }) {
  if (!/^# .+/m.test(text) || (text.match(/^## /gm) ?? []).length < 3) throw new Error("검토서 짜임이 아님. '# 제목'과 '## 1. 질의의 요지'처럼 절 제목을 붙여 전문을 넣을 것(review_guide 참고).");
  const c = await inspect(text);
  const checked = `인용 대조 — 규정 조문 ${c.ok}곳 확인, 옮긴 글 ${c.same}곳 원문과 같음${c.bad.length ? `, 맞지 않는 곳 ${c.bad.length}곳` : ""}${c.laws.length ? `, 대조하지 않은 법령 조문 ${c.laws.length}곳` : ""}${c.skipped.length + c.unknown.length + c.uncarried.length ? `, 대조하지 못한 인용 ${c.skipped.length + c.unknown.length + c.uncarried.length}곳` : ""}${c.early.length ? `, 아직 시행 전인 글 ${c.early.length}곳` : ""}${c.failed.length ? `, 규정을 받지 못해 대조하지 못함 ${c.failed.length}건` : ""}${c.stale.length ? `, 전에 받은 자료로 대조한 규정 ${c.stale.length}건` : ""}. 해석과 결론은 대조하지 않음.`;
  const html = toHtml(text, { summary, checked });
  const name = /<title>(.*?)<\/title>/.exec(html)[1].replace(/&\w+;/g, "").replace(/[\\/:*?"<>|\n]/g, " ").replace(/\s+/g, "_").slice(0, 60);
  await fs.mkdir(DIR, { recursive: true });
  for (let i = 1; ; i++) {
    const file = path.join(DIR, `${today()}_${name}${i > 1 ? `_${i}` : ""}.html`);
    try {
      await fs.writeFile(file, html, { flag: "wx" }); // 있는 파일은 덮어쓰지 않는다
    } catch (e) {
      if (e.code === "EEXIST" && i < 100) continue;
      throw e;
    }
    const opened = process.argv.includes("--app") && show(file);
    return [`저장함: ${file}`, `${opened ? "브라우저에 문서를 열어 두었음. 거기서" : "브라우저로 열어"} 'PDF로 저장'을 누르면 A4 문서가 된다고 사용자에게 알릴 것.`, checked, ...(c.failed.length ? [`⚠ 받지 못해 대조하지 못한 규정: ${c.failed.join(" / ")}`] : []), ...(c.bad.length ? ["⚠ 맞지 않는 인용이 있으니 고쳐 다시 저장할 것:", ...c.bad] : [])].join("\n");
  }
}
