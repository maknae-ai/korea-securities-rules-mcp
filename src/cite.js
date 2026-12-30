// 글 속의 '규정 제N조' 인용이 실제로 있는지, 큰따옴표로 옮긴 글이 그 조문에 그대로 있는지 원문과 견준다.
import { annex, articleKey, pick, rule, upcoming } from "./store.js";
import RULES from "../data/rules.json" with { type: "json" };

const KNOWN = Object.values(RULES).flatMap((g) => Object.entries(g)).filter(([t]) => !(t in RULES.fss) || t.endsWith("작성기준")).flatMap(([title, alias]) => [title, ...alias].map((name) => ({ name, title })))
  .sort((a, b) => b.name.length - a.name.length)
  .map(({ name, title }) => ({ title, re: new RegExp(name.split("").map((c) => (/\s/.test(c) ? "\\s*" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join(""), "g") }));
const NEXT = "(?=[」』\\s:]*(?:제\\s*\\d+(?:-\\d+){0,2}\\s*조|별표|별지|부칙))"; // 규정 이름 바로 뒤에는 조문이 온다
const OTHER = new RegExp(`[가-힣ㆍ·]+(?:\\s[가-힣ㆍ·]+){0,8}?\\s?(?:법률|법|시행령|시행규칙|규정|세칙|고시|규칙|규약|정관)${NEXT}`, "g");
// 앞에 나온 규정에 이어 읽는 말: '같은 규정 시행세칙' · '시행세칙 별표 14' · '상장규정 제52조'
const SHORT = new RegExp(`(?:같은|동|위)\\s*(?:규정\\s*시행세칙|시행세칙|세칙|규정)|(?:상장|공시|업무)규정(?:\\s*시행세칙)?${NEXT}|(?:규정\\s*시행세칙|시행세칙|세칙|규정)${NEXT}`, "g");
const NO = "조(?:의\\s?\\d+(?!\\s*(?:년|개월|일|주|%|억|만|호|항|회|차|배)))?";
const REF = new RegExp(`부칙\\s*[<(〈]?\\s*(?:규정\\s*)?제\\s*\\d+\\s*호(?:[^>)〉\\n]{0,20}[>)〉])?(?:\\s*제\\s*\\d+\\s*${NO})?|제\\s*\\d+(?:-\\d+){0,2}\\s*${NO}|별표\\s*\\d+(?:의\\s*\\d+)?|별지\\s*제?\\s*\\d+(?:-\\d+)?\\s*호?`, "g");
const BLOCK = /^[ \t]*>[ \t]*[“"](.{10,})[”"][.\s]*$/gm; // 인용 문단 한 줄 — 안에 따옴표가 또 들 수 있다
const QUOTE = /[“"]([^“”"\n]{10,})[”"]/g;
const bare = (s) => s.normalize("NFKC").replace(/[ㆍ․‧・]/g, "·").replace(/[\s*_`"'“”„‘’]/g, "");
/** 링크·굵은 글씨와, 이름과 조문 사이에 낀 '(2026. 9. 23. 시행)' 을 걷는다. */
const plain = (s) => s.replace(/\[([^\]\n]*)\]\([^)\s]*\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/\*+/g, "")
  .replace(/[(（][^()（）\n]*(?:시행|개정|제\s*[\d-]+\s*호)[^()（）\n]*[)）]/g, (m) => (/제\s*\d+(?:-\d+)?\s*조/.test(m) ? m : ""))
  .replace(/(?<=[」률정칙령법])[(（]이하[^()（）\n]*[)）]/g, "");

const refKey = (s) => {
  const m = /^부칙.*?제\s*(\d+)\s*호/.exec(s);
  return m ? `부칙 제${m[1]}호` : articleKey(s);
};

/** 앞말이 붙어 잡힌 법령 이름을 다듬는다: '조에 더하여 상법' → '상법'. */
function lawName(s) {
  const w = s.trim().split(/\s+/);
  let from = w.length - 1;
  if (/^시행/.test(w[from]) && from) from--;
  if (/^(?:법률|규정|고시|규칙|세칙)$/.test(w[from]) || w.includes("관한")) {
    from = 0;
    w.forEach((x, i) => { if (i < w.length - 1 && (/(?:조|항|호|하여|따라|따른|하고|으며)$/.test(x) || /^(?:또는|그리고)$/.test(x))) from = i + 1; });
  }
  return w.slice(from).join(" ").replace(/^.*(?=자본시장과 금융투자업에 관한 법률)/, "");
}

/** 앞에서부터 읽으며 인용마다 어느 규정의 조문인지 정한다. rule 이 없으면 이 서버에 없는 법령이다. */
export function citations(source) {
  const text = plain(source), marks = [], taken = [];
  const take = (m) => {
    const end = m.index + m[0].length;
    if (taken.some(([a, b]) => m.index < b && end > a)) return false; // 더 긴 이름이 이미 차지한 자리
    return taken.push([m.index, end]);
  };
  for (const { title, re } of KNOWN) for (const m of text.matchAll(re)) if (take(m)) marks.push({ at: m.index, title });
  for (const m of text.matchAll(SHORT)) {
    if (/[가-힣]$|(?:관한|위한|대한)\s*$/.test(text.slice(Math.max(0, m.index - 6), m.index))) continue; // '…에 관한 규정' 의 끝말
    if (take(m)) marks.push({ at: m.index, short: m[0].replace(/^(?:같은|동|위)\s*/, "") });
  }
  for (const m of text.matchAll(OTHER)) if (take(m)) marks.push({ at: m.index + m[0].length - 1, law: lawName(m[0]) });
  for (const m of text.matchAll(/\d{2,4}(?:다|도|두|마|카합|카기|헌[가-힣]|나|누|구합|가합|가단|고합|고단|노)\d+/g)) marks.push({ at: m.index, court: m[0] }); // 판례 — 그 뒤에 옮긴 글은 판결문이다
  const blocks = [...text.matchAll(BLOCK)];
  const quoted = [...blocks, ...[...text.matchAll(QUOTE)].filter((q) => !blocks.some((b) => q.index >= b.index && q.index < b.index + b[0].length))];
  for (const m of quoted) marks.push({ at: m.index, quote: m[1] });
  // 옮긴 글 안의 '규정 제50조' 는 원문이 든 것이지 이 글의 인용이 아니다
  for (const m of text.matchAll(REF))
    if (!quoted.some((q) => m.index > q.index && m.index < q.index + q[0].length)) marks.push({ at: m.index, ref: refKey(m[0]) });
  marks.sort((a, b) => a.at - b.at);

  let now = {}, last = null;
  const seen = [], refs = [], quotes = [];
  for (const m of marks) {
    if (m.title) seen.push(m.title), (now = { rule: m.title });
    else if (m.court) last = { law: `판례 ${m.court}` };
    else if (m.law) now = { law: m.law };
    else if (m.short) {
      const kind = /^(상장|공시|업무)규정/.exec(m.short)?.[0];
      const base = [...seen].reverse().find((t) => t in RULES.krx && (!kind || t.includes(kind)))?.replace(/ 시행세칙$/, "") ?? (kind ? null : seen.at(-1));
      const title = base && /세칙$/.test(m.short) ? `${base.replace(/ 시행세칙$/, "")} 시행세칙` : base;
      now = title && Object.values(RULES).some((g) => title in g) ? (seen.push(title), { rule: title }) : { law: m.short };
    } else if (m.ref) refs.push((last = { ...now, ref: m.ref }));
    else quotes.push({ text: m.quote, near: last });
  }
  return { refs, quotes };
}

const find = (doc, ref) =>
  (ref.startsWith("부칙") ? doc.articles.filter((x) => x.where === "부칙" && x.id.includes(ref.slice(3))) : pick(doc, ref)).map((x) => `${x.id}\n${x.text}`).join("\n");

/** 그 조문의 지금 글과 시행 전 개정의 글. */
async function source(title, ref) {
  const doc = await rule(title), a = doc.annexes.find((x) => x.id === ref);
  if (a) return { now: (await annex(title, doc, a)).text, next: "" };
  const next = await Promise.all((doc.upcoming ?? []).map((u) => upcoming(title, u.bookid).then((d) => find(d, ref), () => "")));
  return { now: find(doc, ref), next: next.join("\n") };
}

/** 인용을 하나씩 대조한 결과. */
export async function inspect(text) {
  const { refs, quotes } = citations(text), sound = new Set(), texts = [], early = [], failed = new Set();
  const unique = [...new Map(refs.map((r) => [`${r.rule ?? r.law ?? ""}|${r.ref}`, r])).values()];
  let ok = 0;
  const laws = new Set(), bad = [], unknown = new Set();
  for (const r of unique) {
    if (r.law) laws.add(`${r.law} ${r.ref}`);
    else if (!r.rule) unknown.add(r.ref);
    else {
      try {
        const s = await source(r.rule, r.ref);
        if (s.now || s.next.trim()) {
          ok++;
          sound.add(`${r.rule} ${r.ref}`);
          texts.push({ now: bare(s.now), next: bare(s.next) });
          if (!s.now) early.push(`${r.rule} ${r.ref}`);
        }
        // 규정 이름 없이 쓴 '제51조' 는 앞에서 이름을 붙여 든 다른 규정의 조문일 수 있다
        else if (!unique.some((o) => o !== r && o.ref === r.ref && (o.law || sound.has(`${o.rule} ${o.ref}`)))) bad.push(`✗ ${r.rule}에 ${r.ref}이(가) 없음`);
      } catch (e) {
        failed.add(`${r.rule}: ${e.message}`);
      }
    }
  }
  let same = 0;
  const skipped = [];
  for (const q of quotes) {
    const parts = q.text.split(/…|\.{3}|\(중략\)/).map(bare).map((x) => x.replace(/[.,;:]+$/, "")).filter((x) => x.length >= 6);
    if (!parts.length) continue;
    const within = (s) => { let p = 0; return parts.every((x) => (p = s.indexOf(x, p)) >= 0 && ((p += x.length), true)); };
    if (texts.some((t) => within(t.now))) same++;
    else if (texts.some((t) => within(t.next))) same++, early.push(`“${q.text.slice(0, 40)}…”`);
    else if (!q.near?.rule) skipped.push(q.text);
    else bad.push(`✗ 인용문이 이 글에서 든 규정 조문에 없음: “${q.text.slice(0, 80)}${q.text.length > 80 ? "…" : ""}” (바로 앞 인용: ${q.near.rule} ${q.near.ref})`);
  }
  return { ok, same, bad, early, laws: [...laws], skipped, unknown: [...unknown], failed: [...failed] };
}

export async function checkCitations({ text }) {
  const { ok, same, bad, early, laws, skipped, unknown, failed } = await inspect(text), out = [];
  out.push(`이 서버에 있는 규정의 조문 인용 ${ok}곳 확인, 그대로 옮긴 글 ${same}곳 원문과 같음, 문제 ${bad.length}곳.`, ...bad);
  if (early.length) out.push(`⚠ 아직 시행 전인 개정에만 있는 것: ${early.join(", ")} — 시행일을 밝혀 적을 것`);
  if (laws.length) out.push(`대조하지 않은 법령 인용 ${laws.length}곳(이 서버에 없음 — 법제처 MCP 로 확인할 것): ${laws.join(", ")}`);
  if (skipped.length) out.push(`대조하지 않은 인용문 ${skipped.length}곳(법령이거나 출처를 알 수 없음): ${skipped.map((x) => `“${x.slice(0, 40)}…”`).join(", ")}`);
  if (unknown.length) out.push(`어느 규정인지 알 수 없는 인용: ${unknown.join(", ")} — 규정 이름을 붙일 것`);
  if (failed.length) out.push(`⚠ 받지 못해 대조하지 못한 규정: ${failed.join(" / ")}`);
  if (bad.some((x) => x.includes("인용문"))) out.push("원문을 옮긴 것이면 고치고, 지어 쓴 말이면 작은따옴표로 바꿀 것.");
  out.push("이 대조는 조문이 있는지와 옮긴 글이 같은지만 본다. 해석과 결론이 맞는지는 보지 않는다.");
  return out.join("\n");
}
