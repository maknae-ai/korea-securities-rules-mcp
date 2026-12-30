// 한글 파일(HWP) → 표의 행·열이 살아 있는 글.
// 표는 kordoc 이 읽은 칸을 '| 칸 | 칸 |' 한 줄로 적고, 원본 기록을 따로 읽어 칸마다 대조한다. 다르면 warnings 로 알린다.
import CFB from "cfb";
import { inflateRawSync } from "node:zlib";
import { parse as kordoc } from "kordoc";
import { squash } from "./html.js";

const NOTE = /<sup>(\*+|주?\d*\))<\/sup>/g; // 주석 표시(*, 1), 주1))는 글자 그대로
const SUP = /<(sup|sub)>(.*?)<\/\1>/g; // 그 밖의 첨자는 뜻이 있다: e<sup>z</sup> → e^z
const OP = /[=×÷≧≦≥≤+\-]/;
const JOIN = /^(?:[=×÷≧≦≥≤]\s*(?:[\d.,]+\s*%?)?|.*[=×])$/; // 칸 전체가 분수를 잇는 기호일 때만 분수로 본다
const AUTO = /^(?:\(?(?:\d+|[가-하])[.)]|[①-⑳])$/; // 한글이 자동으로 매기는 번호는 원본 글자에 없다
const STACK = 6; // 한 칸에 구간을 쌓은 표로 보는 최소 줄 수

const bare = (s) => s.replace(/\s+/g, "").replace(/[\u{F0850}-\u{F0855}]/gu, (c) => PUA[c]);
const count = (list) => list.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map());

function formula(whole, body) {
  if (!body.includes("\\")) return whole;
  let s = body.replaceAll("\\%", "%").replace(/\\text\{([^{}]*)\}/g, "$1"), old;
  while (s !== old) [old, s] = [s, s.replace(/\\frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1) ÷ ($2)")];
  return /[\\{]/.test(s) ? whole : s;
}
const PUA = { "\u{F0850}": "‘", "\u{F0851}": "’", "\u{F0852}": "“", "\u{F0853}": "”", "\u{F0854}": "「", "\u{F0855}": "」" };
const lines = (s) =>
  (s ?? "").replace(/[\u{F0850}-\u{F0855}]/gu, (c) => PUA[c]).replace(NOTE, "$1").replace(SUP, (_, k, x) => (k === "sup" ? "^" : "_") + x)
    .replace(/\$([^$\n]+)\$/g, formula).split("\n").map(squash).filter(Boolean);
const one = (s) => lines(s).join(" / ");

function own(cell) {
  const inner = (cell.blocks ?? []).filter((b) => b.type === "table").map((b) => b.table);
  const text = inner.length ? cell.blocks.filter((b) => b.type !== "table").map((b) => b.text ?? "").join("\n") : cell.text ?? "";
  return [text, inner];
}
const tables = (blocks) =>
  blocks.flatMap((b) => (b.type === "table" ? [b.table, ...b.table.cells.flat().flatMap((c) => tables(c.blocks ?? []))] : []));

// ── 원본 기록 ──────────────────────────────────────────────
function* records(raw) {
  const ole = CFB.read(raw, { type: "buffer" });
  const flags = Buffer.from(CFB.find(ole, "FileHeader").content).readUInt32LE(36);
  if (flags & 4) throw new Error("배포용(암호화) 한글 문서라 읽지 못함");
  const sections = ole.FullPaths.map((p, i) => [/BodyText\/Section(\d+)$/.exec(p)?.[1], i]).filter(([n]) => n).sort((a, b) => a[0] - b[0]);
  for (const [, i] of sections) {
    let d = Buffer.from(ole.FileIndex[i].content);
    if (flags & 1) d = inflateRawSync(d);
    for (let at = 0; at + 4 <= d.length; ) {
      const h = d.readUInt32LE(at);
      let size = h >>> 20;
      at += 4;
      if (size === 0xfff) (size = d.readUInt32LE(at)), (at += 4);
      yield { tag: h & 0x3ff, level: (h >>> 10) & 0x3ff, data: d.subarray(at, at + size) };
      at += size;
    }
  }
}
function chars(w, tab = "") {
  let out = "";
  for (let j = 0; j + 2 <= w.length; ) {
    const c = w.readUInt16LE(j);
    if (c >= 32) (out += String.fromCharCode(c)), (j += 2);
    else if (c === 0 || c === 10 || c === 13 || c >= 24) (out += c === 10 && !tab ? "\n" : ""), (j += 2);
    else (out += c === 9 ? tab : ""), (j += 16);
  }
  return out;
}
/** 표마다 {"행,열,행폭,열폭": [문단…]} (빈 문단도 센다)와, 문서의 모든 문단. */
function rawDoc(raw) {
  const found = [], paras = [], st = [];
  let section = null;
  for (const r of records(raw)) {
    if (r.level === 0 && section !== null && r.tag === 66) st.length = 0;
    section = r.level;
    while (st.length && r.level <= st.at(-1).level) st.pop();
    const top = st.at(-1);
    if (r.tag === 67) {
      const t = chars(r.data, " ").trim();
      if (t) paras.push(t);
    }
    if (r.tag === 71) {
      const t = r.data.subarray(0, 4).toString("latin1") === " lbt" ? new Map() : null;
      if (t) found.push(t);
      st.push({ level: r.level, table: t, cell: null, body: false });
    } else if (top?.table) {
      if (r.tag === 77) top.body = true;
      else if (r.tag === 72 && top.body && r.level === top.level + 1 && r.data.length >= 16) {
        const [c, rr, cs, rs] = [8, 10, 12, 14].map((o) => r.data.readUInt16LE(o));
        const key = [rr, c, rs, cs].join();
        if (!top.table.has(key)) top.table.set(key, []);
        top.cell = top.table.get(key);
      } else if (r.tag === 66 && top.cell) top.cell.push("");
      else if (r.tag === 67 && top.cell?.length) top.cell[top.cell.length - 1] += chars(r.data);
    }
  }
  return { tables: found, paras };
}
const sig = (entries) => [...new Set(entries.map(([at, x]) => [at, bare(x)]).filter(([, x]) => x).map(([at, x]) => `${at}\t${x}`))].sort();
const sigK = (t) => sig(t.cells.flatMap((row, r) => row.map((c, k) => [[r, k, c.rowSpan || 1, c.colSpan || 1].join(), lines(own(c)[0].replace(SUP, "$2")).join("")])));
const sigR = (t) => sig([...t].map(([at, ps]) => [at, ps.join("")]));

// ── 표 → 줄 ────────────────────────────────────────────────
/** 한 칸에 구간을 문단으로 쌓은 줄(상장수수료 표)을 행으로 편다. 빈 문단까지 센 줄 수가 모든 칸에서 같을 때만. */
function stacked(ps, r, cols) {
  const row = new Map();
  for (const [at, v] of ps) {
    const [rr, c] = at.split(",").map(Number);
    if (rr === r && v.some((x) => x.trim())) row.set(c, v.flatMap((x) => x.split("\n")).map(squash));
  }
  const n = new Set([...row.values()].map((v) => v.length));
  if (row.size < 2 || n.size !== 1 || [...n][0] < STACK) return null;
  return Array.from({ length: [...n][0] }, (_, i) => Array.from({ length: cols }, (_, c) => row.get(c)?.[i] ?? ""));
}
/** 두 줄 표로 그린 분수 → '(분자) ÷ (분모)'. */
function fraction(grid, anchor, cols) {
  if (grid.length !== 2) return null;
  const both = Array.from({ length: cols }, (_, c) => anchor[0][c] === anchor[1][c]);
  if (both.every(Boolean) || !both.some((b, c) => b && JOIN.test((grid[0][c] ?? "").trim()))) return null;
  const out = [], seen = new Set();
  for (let c = 0; c < cols; c++) {
    const key = `${anchor[0][c]}|${anchor[1][c]}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [up, dn] = [grid[0][c] ?? "", grid[1][c] ?? ""];
    if (both[c]) out.push(up);
    else if (up && dn) out.push(`(${up}) ÷ (${dn})`);
    else if (up || dn) return null;
  }
  return out.filter(Boolean).join(" ");
}
function tableLines(t, pad, raws) {
  const { rows, cols } = t;
  if (rows === 1 && cols === 1) {
    const c = t.cells[0][0];
    return c.blocks?.length ? blockLines(c.blocks, pad, raws) : lines(c.text).map((x) => pad + x);
  }
  const make = () => Array.from({ length: rows }, () => Array(cols).fill(null));
  const grid = make(), anchor = make(), inner = Array.from({ length: rows }, () => []);
  t.cells.forEach((row, r) => row.forEach((c, k) => {
    if (k >= cols || grid[r][k] !== null) return; // 병합 칸이 덮은 자리
    const [s, nested] = own(c);
    for (let rr = r; rr < Math.min(rows, r + (c.rowSpan || 1)); rr++)
      for (let kk = k; kk < Math.min(cols, k + (c.colSpan || 1)); kk++) (grid[rr][kk] = one(s)), (anchor[rr][kk] = `${r},${k}`);
    inner[r].push(...nested);
  }));
  if (!inner.some((x) => x.length)) {
    const f = fraction(grid, anchor, cols);
    if (f) return [pad + f];
  }
  const ps = raws.get(sigK(t).join("\n")) ?? [], out = [];
  const line = (cells) => `${pad}| ${cells.map((x) => x || "").join(" | ")} |`;
  for (let r = 0; r < rows; r++) {
    const alone = anchor[r].every((a, c) => a !== null && +a.split(",")[0] === r && (r + 1 >= rows || anchor[r + 1][c] !== a));
    const many = alone && !inner[r].length ? stacked(ps, r, cols) : null;
    if (many) out.push(...many.filter((x) => x.some(Boolean)).map(line));
    else if (new Set(anchor[r]).size === 1) {
      if (anchor[r][0] !== null && +anchor[r][0].split(",")[0] === r && grid[r][0]) out.push(line([grid[r][0]]));
    } else if (grid[r].some(Boolean)) out.push(line(grid[r]));
    for (const x of inner[r]) out.push(...tableLines(x, pad + "  ", raws));
  }
  return out;
}
const blockLines = (blocks, pad, raws) =>
  blocks.flatMap((b) =>
    b.type === "table" ? tableLines(b.table, pad, raws)
      : [...lines(b.text), ...(b.footnoteText ? [`(각주) ${one(b.footnoteText)}`] : [])].map((x) => pad + x));

// ── 대조 ───────────────────────────────────────────────────
function differ(blocks, raws, text) {
  const a = count(raws.map((t) => sigR(t).join("\n"))), b = count(tables(blocks).map((t) => sigK(t).join("\n")));
  const minus = (x, y) => [...x].map(([k, n]) => [k, n - (y.get(k) ?? 0)]).filter(([, n]) => n > 0);
  const split = (k) => (k ? k.split("\n") : []);
  const extra = new Map();
  for (const [t, n] of minus(b, a)) for (const x of split(t)) extra.set(x, (extra.get(x) ?? 0) + n);
  const flat = bare(text), bad = [];
  const show = (cell) => {
    const [at, x] = cell.split("\t"), [r, c] = at.split(",");
    return `${+r + 1}행 ${+c + 1}열 '${x.slice(0, 40)}'`;
  };
  for (const [t, n] of minus(a, b)) {
    const cells = split(t), rows = count(cells.map((x) => x.split(",")[0]));
    const asFormula = rows.size <= 2 && cells.some((x) => OP.test(x.split("\t")[1])) && !cells.some((x) => extra.get(x) > 0);
    const ps = raws.find((x) => sigR(x).join("\n") === t);
    for (const cell of cells) {
      const [at, x] = cell.split("\t");
      for (let i = 0; i < n; i++) {
        const hit = extra.get(cell) > 0 ? cell : [...extra].find(([k, m]) => {
          const [at2, y] = k.split("\t");
          return m > 0 && at2 === at && y.endsWith(x) && AUTO.test(y.slice(0, y.length - x.length));
        })?.[0];
        if (hit) extra.set(hit, extra.get(hit) - 1);
        else {
          const [r, c] = at.split(",");
          if (!(((rows.get(r) === 1 && c === "0") || asFormula) && ps.get(at).every((y) => flat.includes(bare(y))))) bad.push(`원본 ${show(cell)}`);
        }
      }
    }
  }
  for (const [k, n] of extra) if (n > 0) bad.push(`변환 ${show(k)}`);
  return bad;
}

/** cells=false 면 표 칸 대조 경고를 뺀다(빈칸·각주가 많은 신청서 양식이 섞인 전문 파일용).
 * @returns {Promise<{text: string, warnings: string[]}>} */
export async function hwpText(raw, { cells = true } = {}) {
  const buf = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  const r = await kordoc(buf, { images: false });
  if (!r.success) throw new Error(`첨부를 읽지 못함: ${r.error ?? "알 수 없는 형식"}`);
  const isHwp = raw.readUInt32BE(0) === 0xd0cf11e0;
  const doc = isHwp ? rawDoc(raw) : { tables: [], paras: [] };
  const raws = new Map(doc.tables.map((t) => [sigR(t).join("\n"), t]));
  const text = blockLines(r.blocks, "", raws).join("\n");
  if (!text.trim()) throw new Error("첨부에서 글자를 찾지 못함");
  const warnings = [];
  if (isHwp) {
    const plainBlocks = JSON.parse(JSON.stringify(r.blocks).replace(SUP, "$2"));
    const plain = blockLines(plainBlocks, "", raws).join("\n");
    const bad = differ(r.blocks, doc.tables, plain);
    const flat = bare(plain);
    // 각주 번호('상호1) :')는 원본 글자에 없어 문단 중간에 끼어든다 — 번호를 뺀 글로도 견준다
    const unmarked = flat.replace(/\d{1,2}\)/g, "");
    const lost = doc.paras.filter((l) => /[\p{L}\p{N}]/u.test(l) && !flat.includes(bare(l)) && !unmarked.includes(bare(l).replace(/\d{1,2}\)/g, "")));
    if (cells && bad.length) warnings.push(`표 칸이 원본과 다른 곳 ${bad.length}개: ${bad.slice(0, 3).join(", ")}`);
    if (lost.length) warnings.push(`옮기지 못한 문단 ${lost.length}개: ${lost.slice(0, 2).map((x) => `'${x.slice(0, 40)}'`).join(", ")}`);
  }
  return { text, warnings };
}

/** PDF → [{no: 쪽, text}]. */
export async function pdfPages(raw) {
  const r = await kordoc(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength), { images: false });
  if (!r.success) throw new Error(`PDF 를 읽지 못함: ${r.error ?? "알 수 없는 형식"}`);
  const pages = new Map();
  for (const b of r.blocks) {
    if (b.type === "image") continue;
    const no = b.pageNumber ?? 0, text = blockLines([b], "", new Map()).join("\n");
    if (text.trim()) pages.set(no, `${pages.has(no) ? `${pages.get(no)}\n` : ""}${text}`);
  }
  return [...pages].map(([no, text]) => ({ no, text }));
}
