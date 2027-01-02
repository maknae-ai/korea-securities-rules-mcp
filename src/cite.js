// 글 속의 '규정 제N조' 인용이 실제로 있는지, 큰따옴표로 옮긴 글이 그 조문에 그대로 있는지 원문과 견준다.
import { annex, articleKey, carries, pick, rule, today, upcoming } from "./store.js";
import RULES from "../data/rules.json" with { type: "json" };

const KNOWN = Object.values(RULES).flatMap((g) => Object.entries(g)).filter(([t]) => !(t in RULES.fss) || t.endsWith("작성기준")).flatMap(([title, alias]) => [title, ...alias].map((name) => ({ name, title })))
  .sort((a, b) => b.name.length - a.name.length)
  .map(({ name, title }) => ({ title, re: new RegExp(name.split("").map((c) => (/\s/.test(c) ? "\\s*" : c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join(""), "g") }));
const NEXT = "(?=[」』\\s:|]*(?:제\\s*\\d+(?:-\\d+){0,2}\\s*조|별표|별지|부칙))"; // 규정 이름 바로 뒤에는 조문이 온다
const OTHER = new RegExp(`(?<![가-힣ㆍ·])[가-힣ㆍ·]+(?:\\s[가-힣ㆍ·]+){0,8}?\\s?(?:법률|법|시행령|시행규칙|규정|세칙|고시|규칙|규약|정관)${NEXT}`, "g");
// 앞에 나온 규정에 이어 읽는 말: '같은 규정 시행세칙' · '시행세칙 별표 14' · '상장규정 제52조'
const SHORT = new RegExp(`(?:같은|동|위)\\s*(?:규정\\s*시행세칙|시행세칙|세칙|규정)|(?:상장|공시|업무)규정(?:\\s*시행세칙)?${NEXT}|(?:규정\\s*시행세칙|시행세칙|세칙|규정)${NEXT}`, "g");
const NO = "조(?:의\\s?\\d+(?!\\s*(?:년|개월|일|주|%|억|만|호|항|회|차|배)))?";
const REF = new RegExp(`부칙(?:\\s*[<(〈][^>)〉\\n]{0,40}[>)〉]|\\s*제\\s*\\d+(?:-\\d+)?\\s*호)?(?:\\s*제\\s*\\d+\\s*${NO})?|제\\s*\\d+(?:-\\d+){0,2}\\s*${NO}(?:\\s*제\\s*\\d+\\s*항)?|별표\\s*\\d+(?:-\\d+)?(?:의\\s*\\d+)?|별지\\s*제?\\s*\\d+(?:-\\d+)?\\s*호?(?:\\s*의\\s*\\d+)?`, "g");
const BLOCK = /^[ \t]*>[ \t]*[“"](.{10,})[”"][.\s]*$/gm; // 인용 문단 한 줄 — 안에 따옴표가 또 들 수 있다
const QUOTE = /[“"]([^“”"\n]{10,})[”"]/g;
const bare = (s) => s.normalize("NFKC").replace(/[ㆍ․‧・]/g, "·").replace(/[\s*_`"'“”„‘’]/g, "");
/** 링크·굵은 글씨와, 이름과 조문 사이에 낀 '(2026. 9. 23. 시행)' 을 걷는다. */
const plain = (s) => s.replace(/\[([^[\]\n]{0,500})\]\([^()\s]{0,2000}\)/g, "$1").replace(/https?:\/\/\S+/g, "").replace(/\*+/g, "")
  .replace(/[(（](?=[^()（）\n]{0,300}[)）])[^()（）\n]{0,300}?(?:시행|개정|제\s*[\d-]+\s*호)[^()（）\n]{0,300}[)）]/g, (m, at, all) => (/제\s*\d+(?:-\d+)?\s*조/.test(m) || /부칙\s*$/.test(all.slice(Math.max(0, at - 4), at)) ? m : ""))
  .replace(/(?<=[」률정칙령법])[(（]이하[^()（）\n]*[)）]/g, "");

const refKey = (s) => {
  if (!s.startsWith("부칙")) return articleKey(s);
  const no = /제\s*(\d+(?:-\d+)?)\s*호/.exec(s)?.[1], day = /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(s), art = /제\s*(\d+)\s*조(?:의\s?(\d+))?/.exec(s);
  return ["부칙", no ? `제${no}호` : day ? day.slice(1).map(Number).join(". ") : "", art ? `제${art[1]}조${art[2] ? `의${art[2]}` : ""}` : ""].filter(Boolean).join(" ");
};
/** 부칙 하나를 짚었는가(번호나 날짜). 아니면 어느 부칙인지 알 수 없다. */
const vague = (ref) => /^부칙(?: 제\d+조(?:의\d+)?)?$/.test(ref);
const paragraph = (n) => String.fromCodePoint(n <= 20 ? 0x245f + n : 0x323c + n); // ①…⑳ ㉑…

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
    if (!quoted.some((q) => m.index > q.index && m.index < q.index + q[0].length)) marks.push({ at: m.index, ref: refKey(m[0]), para: m[0].startsWith("부칙") ? 0 : +(/제\s*(\d+)\s*항$/.exec(m[0])?.[1] ?? 0) });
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
    } else if (m.ref) {
      refs.push((last = { ...now, ref: m.ref, ...(m.para && { para: m.para }) }));
      for (const q of quotes) q.next ??= last;
    } else quotes.push({ text: m.quote, near: last, next: null });
  }
  return { refs, quotes };
}

function find(doc, ref) {
  if (!ref.startsWith("부칙")) return pick(doc, ref).map((x) => `${x.id}\n${x.text}`).join("\n");
  const [, id, art] = /^부칙 (제\d+(?:-\d+)?호|\d+\. \d+\. \d+)(?: (제\d+조(?:의\d+)?))?$/.exec(ref) ?? [];
  const hits = doc.articles.filter((x) => x.where === "부칙" && (id.startsWith("제") ? x.id.includes(id) : /(\d{4})\D+(\d{1,2})\D+(\d{1,2})/.exec(x.id)?.slice(1).map(Number).join(". ") === id));
  return hits.filter((x) => !art || new RegExp(`^\\s*${art}(?!의\\d)`, "m").test(x.text)).map((x) => `${x.id}\n${x.text}`).join("\n");
}

/** 그 조문의 지금 글과 시행 전 개정의 글. */
async function source(title, ref) {
  const doc = await rule(title), a = doc.annexes.find((x) => x.id === ref);
  const about = { stale: doc.stale, early: doc.effective > today() };
  if (a) { const got = await annex(title, doc, a); return { now: got.text, next: "", ...about, stale: doc.stale ?? got.stale }; }
  const next = await Promise.all((doc.upcoming ?? []).map((u) => upcoming(title, u.bookid).then((d) => find(d, ref), () => "")));
  const was = await Promise.all((doc.ahead ?? []).map((x) => upcoming(title, x.before).then((d) => find(d, ref), () => "")));
  return { now: [find(doc, ref), ...was].filter(Boolean).join("\n"), next: next.join("\n"), ...about };
}

/** 인용을 하나씩 대조한 결과. */
export async function inspect(text) {
  const { refs, quotes } = citations(text), sound = new Set(), texts = new Map(), early = new Set(), failed = new Set(), stale = new Set();
  const nameOf = (r) => `${r.rule} ${r.ref}`;
  const unique = [...new Map(refs.map((r) => [`${r.rule ?? r.law ?? ""}|${r.ref}`, r])).values()];
  const laws = new Set(), bad = [], unknown = new Set(), uncarried = new Set();
  for (const r of unique) {
    if (r.law) laws.add(`${r.law} ${r.ref}`);
    else if (!r.rule) unknown.add(r.ref);
    else if (vague(r.ref)) unknown.add(nameOf(r));
    else if (!carries(r.rule, r.ref)) uncarried.add(nameOf(r));
    else {
      try {
        const s = await source(r.rule, r.ref);
        if (s.stale) stale.add(r.rule);
        if (s.now || s.next.trim()) {
          sound.add(nameOf(r));
          texts.set(nameOf(r), { now: bare(s.now), next: bare(s.next) });
          if (!s.now || s.early) early.add(nameOf(r));
          for (const n of new Set(refs.filter((x) => x.rule === r.rule && x.ref === r.ref && x.para).map((x) => x.para))) {
            const has = (t) => t && (t.includes(paragraph(n)) || (n === 1 && !t.includes("②")));
            if (n > 35 || !(has(s.now) || has(s.next))) bad.push(`✗ ${nameOf(r)}에 제${n}항이 없음`);
          }
        }
        // 규정 이름 없이 쓴 '제51조' 는 앞에서 이름을 붙여 든 다른 규정의 조문일 수 있다
        else if (!unique.some((o) => o !== r && o.ref === r.ref && (o.law || sound.has(nameOf(o))))) bad.push(`✗ ${r.rule}에 ${r.ref}이(가) 없음`);
      } catch (e) {
        failed.add(`${r.rule}: ${e.message}`);
      }
    }
  }
  let same = 0;
  const skipped = [], moved = [];
  for (const q of quotes) {
    const parts = q.text.split(/…|\.{3}|\(중략\)/).map(bare).map((x) => x.replace(/[.,;:]+$/, "")).filter((x) => x.length >= 6);
    if (!parts.length) continue;
    const within = (s) => { let p = 0; return parts.every((x) => (p = s.indexOf(x, p)) >= 0 && ((p += x.length), true)); };
    const short = `“${q.text.slice(0, 40)}${q.text.length > 40 ? "…" : ""}”`, beside = [q.near, q.next].filter((r) => r?.rule).map(nameOf);
    const home = [...beside, ...texts.keys()].find((k) => texts.has(k) && (within(texts.get(k).now) || within(texts.get(k).next)));
    if (home) {
      same++;
      if (!within(texts.get(home).now)) early.add(short);
      if (beside.length && !beside.includes(home)) moved.push(`${short} 은(는) ${home}의 글임(옆에 적은 조문: ${beside.join(", ")})`);
    } else if (!q.near?.rule || !texts.has(nameOf(q.near))) skipped.push(q.text);
    else bad.push(`✗ 인용문이 이 글에서 든 규정 조문에 없음: “${q.text.slice(0, 80)}${q.text.length > 80 ? "…" : ""}” (바로 앞 인용: ${nameOf(q.near)})`);
  }
  return { ok: sound.size, same, bad, moved, early: [...early], laws: [...laws], skipped, unknown: [...unknown], uncarried: [...uncarried], failed: [...failed], stale: [...stale] };
}

export async function checkCitations({ text }) {
  const { ok, same, bad, moved, early, laws, skipped, unknown, uncarried, failed, stale } = await inspect(text), out = [];
  out.push(`이 서버에 있는 규정의 조문 인용 ${ok}곳 확인, 그대로 옮긴 글 ${same}곳 원문과 같음, 문제 ${bad.length}곳.`, ...bad);
  if (moved.length) out.push(`⚠ 옮긴 글과 조문이 어긋남: ${moved.join(" / ")}`);
  if (uncarried.length) out.push(`대조하지 못한 인용(이 서버에 싣지 않는 별표·별지·부칙이며 없다는 뜻이 아님): ${uncarried.join(", ")}`);
  if (stale.length) out.push(`⚠ 오늘 받지 못해 전에 받은 자료로 대조한 규정: ${stale.join(", ")}`);
  if (early.length) out.push(`⚠ 아직 시행 전인 글: ${early.join(", ")} — 시행일을 밝혀 적을 것`);
  if (laws.length) out.push(`대조하지 않은 법령 인용 ${laws.length}곳(이 서버에 없음 — 법제처 MCP 로 확인할 것): ${laws.join(", ")}`);
  if (skipped.length) out.push(`대조하지 않은 인용문 ${skipped.length}곳(법령이거나 출처를 알 수 없음): ${skipped.map((x) => `“${x.slice(0, 40)}…”`).join(", ")}`);
  if (unknown.length) out.push(`어느 규정인지 알 수 없는 인용: ${unknown.join(", ")} — 규정 이름을 붙이고, 부칙은 번호나 날짜까지 적을 것`);
  if (failed.length) out.push(`⚠ 받지 못해 대조하지 못한 규정: ${failed.join(" / ")}`);
  if (bad.some((x) => x.includes("인용문"))) out.push("원문을 옮긴 것이면 고치고, 지어 쓴 말이면 작은따옴표로 바꿀 것.");
  out.push("이 대조는 조와 항이 있는지와 옮긴 글이 같은지만 본다. 호와 목, 해석과 결론이 맞는지는 보지 않는다.");
  return out.join("\n");
}
