import { FSS_TITLES, TITLES, annex, articleKey, carries, choose, guide, issuer, pick, resolve, rule, search, setting, snippet, today, upcoming } from "./store.js";
import PROCEDURES from "../data/procedures.json" with { type: "json" };

const PAGE = 30_000; // 한 번에 주는 글자 수
const LAW_NOTE = "법률·시행령·판례와 그 밖의 고시는 이 서버에 없음. 함께 연결된 법제처 도구(search_law_name, get_article, search_precedent 등)로 원문을 확인하고, 최근 바뀐 조문이면 read_addenda 로 부칙도 읽는다. 상장사 일이면 상법만 보지 말고 자본시장법 제165조의2부터의 특례와 상법 제542조의2부터의 상장회사 특례를 함께 본다. 그 도구가 없으면 법제처 MCP(https://www.law.go.kr/lawmcp)나 국가법령정보센터에서 확인할 것.";
const same = (a, b) => a.replace(/\s+/g, "") === b.replace(/\s+/g, "");

/** 앞쪽 규정 정보 — 판·시행일·주의. */
function header(title, doc) {
  const out = [`■ ${title} (${issuer(title)}) — ${doc.version}`, `원문: ${doc.url}`];
  if (doc.stale) out.push(`⚠ ${doc.stale}`);
  if (issuer(title) === "금융투자협회" && !doc.effective && doc.articles.some((a) => a.where === "부칙")) out.push("⚠ 이 판의 시행일을 부칙에서 읽지 못함. 아직 시행 전일 수 있으니 부칙을 읽어 확인할 것");
  if (doc.effective > today()) out.push(`⚠ 아직 시행 전인 판임(시행일 ${doc.effective})`);
  for (const w of doc.warnings ?? []) out.push(`⚠ ${w}`);
  for (const u of doc.upcoming ?? []) out.push(`⚠ 시행 전 개정이 있음: ${u.label}`);
  for (const x of doc.ahead ?? []) out.push(`⚠ 이 판에는 시행 전 개정이 미리 섞여 있음: ${x.label}`);
  return out;
}
function page(text, offset) {
  if (offset >= text.length && offset > 0) return `이어지는 글이 없음(전체 ${text.length}자)`;
  const cut = text.slice(offset, offset + PAGE), next = offset + cut.length;
  return next < text.length ? `${cut}\n\n… 이어서 읽으려면 offset=${next} (전체 ${text.length}자)` : cut;
}

const clip = (s) => (s.length > PAGE ? `${s.slice(0, PAGE)}\n\n⚠ 뒤가 더 있음(전체 ${s.length}자). 나머지는 원문 화면에서 볼 것` : s);

export async function findRules({ query, rule: name, limit = 10 }) {
  const wait = [];
  let titles = name ? [resolve(name)] : TITLES;
  if (!name && (await setting())?.fss)
    for (const t of FSS_TITLES) {
      const { doc, why } = await guide(t);
      doc ? (titles = [...titles, t]) : wait.push(`${t}(${why.split("(")[0].split(":")[0]})`);
    }
  const { rows, missing, failed, stale, early, unread } = await search(query, titles);
  const out = rows.slice(0, limit).map((r, i) => {
    const s = snippet(r.text, query);
    return `${i + 1}. ${r.title} ${r.annex ? `[${r.id}]` : r.id}${s ? `\n   ${s}` : ""}`;
  });
  if (!out.length) out.push("맞는 조문을 찾지 못함. 낱말을 줄이거나 바꿔 볼 것. 규정에 없다는 뜻은 아님.");
  else out.push("", `모두 ${rows.length}곳 중 ${Math.min(limit, rows.length)}곳. 발췌이므로 인용하기 전에 read_rule 로 전문을 읽을 것.`);
  if (missing.length) out.push(`⚠ 찾아본 글에 없는 낱말: ${missing.join(", ")}`);
  if (unread) out.push(`본문을 아직 열지 않아 제목만 찾아본 별표 ${unread}건이 있음. 표에 있을 만한 숫자면 read_rule 로 별표를 열어 볼 것.`);
  const ahead = [...early].filter(([t]) => rows.slice(0, limit).some((r) => r.title === t));
  if (ahead.length) out.push(`⚠ 아직 시행 전인 판에서 찾은 규정: ${ahead.map(([t, d]) => `${t}(${d}부터)`).join(", ")}`);
  if (wait.length) out.push(`⚠ 아직 찾아보지 못한 금융감독원 자료: ${wait.join(", ")}`);
  if (failed.length) out.push(`⚠ 받지 못해 찾아보지 않은 규정: ${failed.join(" / ")}`);
  if (stale.length) out.push(`⚠ 오늘 받지 못해 전에 받은 자료로 찾은 규정: ${stale.join(", ")}`);
  return out.join("\n");
}

export const ASK = `아직 규정을 받지 않은 컴퓨터임. 답을 짐작하지 말고, 먼저 아래 글을 사용자에게 그대로 보여 주고 고르게 할 것. 사용자가 고르기 전에는 setup 을 부르지 않는다. 고르면 setup 을 부르고, 끝나면 처음 질문에 이어서 답한다.

처음 한 번만 여쭤봅니다. **규정 원문을 이 컴퓨터에 받아 둘까요?**
이 컴퓨터가 각 기관 홈페이지에서 직접 받아 여기에만 보관합니다.

1. **기본** — 거래소·금융투자협회·금융위원회 규정 ${TITLES.length}건 (10~20초)
2. **금감원 자료까지** — 기본에 더해 ${FSS_TITLES.join(", ")} (뒤에서 30초~5분 받고, 그동안 기본 규정은 바로 쓸 수 있습니다)

금감원은 홈페이지 자료를 영리 목적이 아닌 개인적 이용에 한해 자유롭게 쓰게 하고, 허락 없는 복제와 배포는 금지합니다. 회사 업무로 써도 되는지는 정책에 나와 있지 않습니다.`;

/** 받아 둔 적이 없으면 일을 하기 전에 먼저 묻게 한다. */
export const afterSetup = (job) => async (args) => ((await setting()) ? job(args) : ASK);

export async function setup({ choice }) {
  const all = choice === "금감원 자료까지", t0 = Date.now();
  await choose(all);
  const got = await Promise.allSettled(TITLES.map(rule)), bad = TITLES.filter((_, i) => got[i].status === "rejected");
  const out = [`기본 규정 ${TITLES.length - bad.length}/${TITLES.length}건을 받음(${Math.max(1, Math.round((Date.now() - t0) / 1000))}초).`];
  if (bad.length) out.push(`⚠ 받지 못한 규정: ${bad.join(", ")}. 물을 때 다시 받음. 까닭: ${[...new Set(got.filter((g) => g.status === "rejected").map((g) => g.reason.message))].slice(0, 4).join(" / ")}. 외국이나 회사 인터넷에서는 기관 사이트가 막혀 있을 수 있음`);
  if (all) {
    const s = await Promise.all(FSS_TITLES.map(guide)), left = FSS_TITLES.filter((_, i) => !s[i].doc);
    out.push(left.length ? `금융감독원 자료 ${left.length}건은 뒤에서 받는 중. 30초~5분 걸리며, 클로드를 닫으면 멈췄다가 다음에 이어 받음.` : `금융감독원 자료 ${FSS_TITLES.length}건도 준비됨.`);
  }
  out.push("이제 사용자의 처음 질문에 이어서 답할 것. 질문이 없었으면 무엇을 물어볼 수 있는지 한두 가지 예를 들 것.");
  return out.join("\n");
}

/** 이 조문을 다루는 최근 부칙 — 본문 숫자와 지금 적용되는 숫자가 다를 수 있다(단계 적용·경과조치). */
function addenda(doc, hits) {
  const no = /^제\d+(?:-\d+)?조(?:의\d+)?/.exec(hits[0].id)?.[0];
  if (!no) return [];
  const cites = new RegExp(`(?:^|[^」\\d])${no}(?!의\\d)`), from = +today().slice(0, 4) - (issuer(doc.title ?? "") === "금융위원회" || /고시/.test(doc.version) ? 6 : 3); // 발행공시규정은 몇 해 전에 낸 사채에도 걸린다
  // 부칙이 조문 번호를 들지 않고 '이 규정 시행 후 발행하는 …부터' 라고만 적기도 한다. 조문에 적힌 개정일로도 짝을 찾는다
  const day = (t) => /(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})/.exec(t)?.slice(1).map(Number).join("-");
  const changed = new Set(hits.flatMap((h) => [...h.text.matchAll(/<(?:개정|신설|전문개정)[^>]*>|\[(?:전문개정|본조신설)[^\]]*\]/g)].flatMap((m) => m[0].match(/\d{4}\.\s*\d{1,2}\.\s*\d{1,2}/g) ?? [])).map(day));
  return doc.articles.filter((a) => a.where === "부칙" && +(/(\d{4})\.\s*\d/.exec(a.id)?.[1] ?? 0) >= from
    && (cites.test(a.text.replace(/^제\d+조\([^)]*\)/gm, "")) || (changed.has(day(a.id)) && /적용례|경과조치|적용한다/.test(a.text))));
}

/** 시행 전 개정이 이 별표를 바꾸는지. */
async function annexChange(title, u, a, text) {
  try {
    const next = await upcoming(title, u.bookid), b = next.annexes.find((x) => x.id === a.id);
    if (next.effective !== u.date) throw new Error("시행 전 판을 열지 못함");
    if (!b) return `⚠ 시행 전 개정(${u.label})에는 이 별표가 없음. ${u.date}부터 없어지는지 원문 화면에서 확인할 것`;
    const then = b.file === a.file ? text : (await annex(title, next, b)).text;
    if (same(text, then)) return `시행 전 개정(${u.label})은 이 별표를 바꾸지 않음.`;
    return `⚠ 시행 전 개정(${u.label})이 이 별표를 바꿈. ${u.date}부터:\n${clip(then)}`;
  } catch (e) {
    return `⚠ 시행 전 개정(${u.label})이 이 별표를 바꾸는지 확인하지 못함: ${e.message}`;
  }
}

/** 긴 조문에서 호·목을 번호로 짚어 달리 정한 단서. 본문 원칙만 읽고 답하지 않게 따로 뽑아 준다. */
export function provisos(text) {
  if (text.length < 1500) return [];
  return [...new Set(text.split("\n").flatMap((l) => {
    const para = /^[①-⑳]/.exec(l)?.[0] ?? "";
    return [...l.replace(/<[^<>]*(?:개정|신설|삭제)[^<>]*>/g, "").matchAll(/다만, (?:(?!다만, ).)*?다\.(?=\s|$)/g)].map((m) => m[0]).filter((x) => /제\d+(?:호|항)/.test(x)).map((x) => `${para} ${x}`.trim());
  }))];
}

export async function readRule({ rule: name, article, offset = 0 }) {
  const title = resolve(name), doc = await rule(title), head = header(title, doc);
  if (!article) {
    const toc = [];
    let where = null;
    for (const a of doc.articles) {
      if (a.where !== where) toc.push(`[${(where = a.where) || "본문"}]`);
      toc.push(a.id);
    }
    if (doc.annexes.length) toc.push("[별표]", ...doc.annexes.map((a) => `${a.id} ${a.title}`));
    if (doc.articles.length > 3) return [...head, "", "목차 (읽을 조문을 article 로 지정할 것)", page(toc.join("\n"), offset)].join("\n");
    return [...head, "", page(doc.articles.map((a) => a.text).join("\n\n"), offset)].join("\n");
  }

  const key = articleKey(article), attached = doc.annexes.find((a) => a.id === key);
  if (attached) {
    const got = await annex(title, doc, attached);
    for (const w of [got.stale, ...got.warnings].filter(Boolean)) head.push(`⚠ ${w} — 원문 첨부와 대조할 것`);
    const text = got.text.startsWith("[별표") ? got.text : `[${attached.id}] ${attached.title}\n${got.text}`;
    const out = [...head, "", page(text, offset)];
    if (!offset) for (const u of doc.upcoming ?? []) out.push("", await annexChange(title, u, attached, got.text));
    return out.join("\n");
  }
  const hits = pick(doc, article);
  if (!hits.length)
    for (const u of doc.upcoming ?? []) {
      const next = await upcoming(title, u.bookid), then = pick(next, article);
      if (then.length) return [...header(title, next), "", page(then.map((x) => `${x.id}\n${x.text}`).join("\n\n"), offset)].join("\n");
    }
  if (!hits.length && !carries(title, key)) throw new Error(`${title}의 '${article}'은(는) 이 서버에 실려 있지 않음(없다는 뜻이 아님). 원문 화면에서 볼 것: ${doc.url}`);
  if (!hits.length) throw new Error(`${title}에 '${article}'이(가) 없음. article 없이 부르면 목차를 볼 수 있음.`);
  const text = hits.map((a) => `${a.where && a.where !== "부칙" ? `(${a.where})\n` : ""}${a.id}\n${a.text}`).join("\n\n");
  // 금융투자협회 전문 파일의 경고는 뒤에 붙은 별표·별지에서 나온다
  const out = [...head.filter((l) => !(doc.warnings ?? []).some((w) => l === `⚠ ${w}`) || /^별/.test(hits[0].where) || issuer(title) !== "금융투자협회"), "", page(text, offset)];
  if (offset) return out.join("\n");

  const except = provisos(text);
  if (except.length) out.push("", "⚠ 이 조문은 항목에 따라 기한이나 기준이 다름. 묻는 항목의 호·목이 아래 단서에 들어 있는지 먼저 보고, 들어 있으면 본문 원칙이 아니라 단서를 따를 것:", ...except.map((x) => `- ${x}`));

  const add = addenda(doc, hits);
  if (add.length) out.push("", `⚠ 이 조문을 다루는 부칙이 있음. 본문의 숫자·기한이 단계적으로 적용되거나 경과조치가 있을 수 있으니 답하기 전에 article 로 읽을 것: ${add.map((a) => a.id).join(" / ")}`);

  const show = (list) => list.map((x) => `${x.id}\n${x.text}`).join("\n\n"), sum = (list) => list.map((x) => x.id + x.text).join("");
  for (const x of doc.ahead ?? []) {
    try {
      const [was, will] = (await Promise.all([x.before, x.after].map((id) => upcoming(title, id)))).map((d) => pick(d, article));
      if (!same(sum(was), sum(will))) out.push("", `⚠ 위 글에는 ${x.date}부터 시행되는 개정(${x.label})이 미리 들어 있음. ${x.date} 전까지는 아래 글이 적용됨:`, clip(show(was)) || "(아직 없는 조문임)");
    } catch (e) {
      out.push("", `⚠ 시행 전 개정(${x.label})이 위 글에 미리 들어 있는지 확인하지 못함: ${e.message}`);
    }
  }
  // 시행 전 개정이 이 조문을 바꾸는지 견줘 준다. 개정이 겹치면 뒤 판에 앞 개정이 섞여 있으므로 먼저 한 개정부터 바로 앞 판과 견준다
  let prev = hits;
  for (const u of [...(doc.upcoming ?? [])].reverse()) {
    try {
      const next = await upcoming(title, u.bookid);
      if (next.version === doc.version) throw new Error("시행 전 판을 열지 못함");
      const then = pick(next, article), changed = !same(sum(prev), sum(then));
      prev = then;
      if (!changed) out.push("", `시행 전 개정(${u.label})은 이 조문을 바꾸지 않음.`);
      else out.push("", `⚠ 시행 전 개정(${u.label})이 이 조문을 바꿈. ${u.date}부터:`, clip(show(then)) || "(조문이 없어짐)");
      const later = then.length ? addenda(next, then).filter((x) => !add.some((y) => y.id === x.id)) : [];
      if (later.length) out.push(`⚠ 시행 전 개정의 부칙도 읽을 것: ${later.map((x) => x.id).join(" / ")}`);
    } catch (e) {
      out.push("", `⚠ 시행 전 개정(${u.label})이 이 조문을 바꾸는지 확인하지 못함: ${e.message}`);
    }
  }
  const cited = [...new Set([...text.matchAll(/별표\s*(\d+(?:의\d+)?)/g)].map((m) => `별표 ${m[1]}`))].filter((id) => doc.annexes.some((a) => a.id === id));
  if (cited.length) out.push("", `이 조문이 가리키는 별표(같은 규정에서 article 로 읽을 것): ${cited.join(", ")}`);
  return out.join("\n");
}

const flat = (s) => s.replace(/\s+/g, "").toLowerCase();
export async function procedure({ procedure: name, market }) {
  const all = Object.entries(PROCEDURES);
  const list = () => all.map(([, p]) => `- ${p.name}`).join("\n");
  if (!name) return `준비된 절차\n${list()}`;
  const q = flat(name);
  const p = (all.find(([id, x]) => [id, x.name, ...x.aliases].some((y) => flat(y) === q)) ??
    all.map((e) => [e, Math.max(0, ...e[1].aliases.filter((y) => q.includes(flat(y))).map((y) => y.length))]).filter(([, n]) => n).sort((a, b) => b[1] - a[1])[0]?.[0])?.[1];
  if (!p) return `'${name}'에 맞는 절차가 없음. find_rules 로 찾아볼 것.\n준비된 절차\n${list()}`;
  const m = !market ? null : /코스닥|kosdaq/i.test(market) ? "코스닥" : "유가";

  const out = [`■ ${p.name}${m ? ` — ${m === "유가" ? "유가증권시장(코스피)" : "코스닥시장"}` : ""}`, "이 목록은 출발점이며 빠짐없는 점검표가 아님. 회사 상황에 따라 다른 조문이 더 걸릴 수 있음."];
  let n = 0, laws = false;
  for (const s of p.steps) {
    const items = s.items.filter((i) => !m || !i.market || i.market === m);
    if (!items.length) continue;
    out.push("", `${++n}. ${s.step}`);
    for (const i of items) {
      if (i.law) out.push(`   - [법령] ${i.law} ${i.article} — ${i.note}`), (laws = true);
      else out.push(`   - ${!m && i.market ? `(${i.market}) ` : ""}${i.rule}${i.article ? ` ${i.article}` : ""} — ${i.note}`);
    }
  }
  const used = [...new Set(p.steps.flatMap((s) => s.items).filter((i) => i.rule && (!m || !i.market || i.market === m)).map((i) => i.rule))];
  const docs = await Promise.all(used.map((t) => rule(t).then((d) => `- ${t}: ${d.version}${(d.upcoming ?? []).map((u) => ` ⚠ 시행 전 개정 있음(${u.label})`).join("")}${d.stale ? ` ⚠ ${d.stale}` : ""}`, (e) => `- ${t}: 받지 못함(${e.message})`)));
  out.push("", "지금 판", ...docs, "", "본문은 read_rule 로 읽고 인용할 것.");
  if (laws) out.push(`[법령] 표시: ${LAW_NOTE}`);
  return out.join("\n");
}
export { LAW_NOTE, PROCEDURES };
