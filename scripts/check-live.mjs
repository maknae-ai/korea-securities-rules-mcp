// 실제 사이트에 붙어 점검한다: 모든 규정이 읽히는지, 절차 묶음이 가리키는 조문이 다 있는지, (--annex) 별표가 원본과 맞는지.
import { FSS_TITLES, TITLES, annex, articleKey, guide, pick, rule } from "../src/store.js";
import { PROCEDURES } from "../src/tools.js";
const t0 = Date.now(), bad = [], docs = {};
await Promise.all(TITLES.map(async (t) => { try { docs[t] = await rule(t); if (docs[t].warnings?.length) console.log("⚠", t, docs[t].warnings); } catch (e) { bad.push(`${t}: ${e.message}`); } }));
console.log(`규정 ${Object.keys(docs).length}/${TITLES.length}건 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
const seen = new Set();
for (const p of Object.values(PROCEDURES)) for (const i of p.steps.flatMap((s) => s.items)) {
  if (!i.rule || !i.article || seen.has(i.rule + i.article + i.note)) continue;
  seen.add(i.rule + i.article + i.note);
  const a = docs[i.rule]?.annexes.find((x) => x.id === articleKey(i.article)), hit = a ? [`${a.id} ${a.title}`] : pick(docs[i.rule] ?? { articles: [] }, i.article).map((x) => x.id);
  if (!hit.length) bad.push(`절차: ${i.rule} ${i.article} 없음`);
  if (process.argv.includes("--list")) console.log(`${i.rule} ${i.article} [${i.note}] → ${hit.join(" / ").slice(0, 110)}`);
}
if (process.argv.includes("--annex")) {
  const all = Object.entries(docs).flatMap(([t, d]) => d.annexes.map((a) => [t, d, a]));
  let ok = 0;
  await Promise.all(all.map(async ([t, d, a]) => { try { const r = await annex(t, d, a); r.warnings.length ? bad.push(`${t} ${a.id}: ${r.warnings}`) : ok++; } catch (e) { bad.push(`${t} ${a.id}: ${e.message}`); } }));
  console.log(`별표 ${ok}/${all.length}건 원본과 같음 ${((Date.now() - t0) / 1000).toFixed(1)}초`);
}
if (process.argv.includes("--fss")) {
  process.env.RULES_SETUP = "all";
  for (const t of FSS_TITLES) {
    let r;
    while (!(r = await guide(t)).doc && r.why.startsWith("지금")) await new Promise((ok) => setTimeout(ok, 1000));
    r.doc ? console.log(`${t}: ${r.doc.version}, ${r.doc.articles.length}조각 ${((Date.now() - t0) / 1000).toFixed(0)}초`) : bad.push(`${t}: ${r.why}`);
  }
}
console.log(bad.length ? `문제 ${bad.length}건\n${bad.join("\n")}` : "문제 없음");
process.exitCode = bad.length ? 1 : 0;
