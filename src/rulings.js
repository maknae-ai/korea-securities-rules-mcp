// 금융위원회·금융감독원 법령해석과 비조치의견서 — 금융규제·법령해석포털(better.fsc.go.kr). 물은 것만 그때 찾아 읽는다.
import { Site } from "./http.js";
import { squash, unescape } from "./html.js";
import { hwpText } from "./hwp.js";
import { daily } from "./store.js";

const BASE = "https://better.fsc.go.kr", PATH = "/fsc_new/replyCase/";
const site = new Site(BASE);
const KINDS = {
  "법령해석": { list: "selectReplyCaseLawreqList.do", view: "LawreqDetail.do", idx: "lawreqIdx", no: "lawreqNumber", menu: 85 },
  "비조치의견서": { list: "selectReplyCaseOpinionList.do", view: "OpinionDetail.do", idx: "opinionIdx", no: "opinionNumber", menu: 86 },
};
const EMPTY = { searchReplyRegDateStart: "", searchReplyRegDateEnd: "", searchStatus: "", searchCategory: "", searchLawType: "", searchChartIdx: "" };

const search = (kind, term) => daily(`rulings|${kind}|${term}`, () => site.queue(async () => {
  const k = KINDS[kind];
  const j = JSON.parse(await site.text(PATH + k.list, { ...EMPTY, draw: "1", start: "0", length: "3000", searchKeyword: term, searchCondition: "all" }));
  if (!Array.isArray(j.data)) throw new Error("금융규제·법령해석포털 목록 형식이 바뀌어 읽지 못함");
  if (j.recordsFiltered > j.data.length) throw new Error(`'${term}' 회신이 너무 많아 다 받지 못함. 더 좁은 낱말로 찾을 것`);
  return j.data.map((d) => ({ id: `${kind} ${d[k.idx]}`, title: squash(unescape(d.title ?? "").replace(/^[▪□ㅇ\s]+/, "")), no: d[k.no] ?? "", by: d.dpNm ?? "", field: d.category ?? "", done: d.status }));
}));

export async function findRulings({ query, limit = 10 }) {
  const all = [...new Set(query.split(/[\s,·]+/).filter((t) => t.length > 1))], terms = all.slice(0, 4);
  if (!terms.length) throw new Error("찾을 낱말을 두 글자 이상으로 적어 주세요");
  const hits = new Map(), none = [];
  await Promise.all(terms.map(async (t) => {
    const got = (await Promise.all(Object.keys(KINDS).map((k) => search(k, t)))).flat();
    if (!got.length) none.push(t);
    for (const g of got) {
      const h = hits.get(g.id) ?? { ...g, score: 0, has: [] };
      h.score += (1 + (g.title.includes(t) ? 1 : 0)) / Math.log(2 + got.length); // 드문 낱말이 든 것, 제목에 든 것을 위로
      h.has.push(t);
      hits.set(g.id, h);
    }
  }));
  const rows = [...hits.values()].filter((h) => h.done !== "반려").sort((a, b) => b.has.length - a.has.length || b.score - a.score || +b.id.split(" ")[1] - +a.id.split(" ")[1]);
  if (!rows.length) return "맞는 회신을 찾지 못함. 낱말을 줄이거나 바꿔 볼 것. 당국의 입장이 없다는 뜻은 아님.";
  const out = rows.slice(0, limit).map((r, i) => `${i + 1}. [${r.id}] ${r.title}\n   ${[r.by, r.field, `일련번호 ${r.no}`, terms.length > 1 ? `든 낱말: ${r.has.join(", ")}` : ""].filter(Boolean).join(" · ")}`);
  out.push("", `모두 ${rows.length}건 중 ${Math.min(limit, rows.length)}건. 제목만으로 답하지 말고 read_ruling 으로 회답과 이유를 읽을 것.`);
  if (all.length > 4) out.push(`⚠ 앞의 네 낱말로만 찾음. 찾지 않은 낱말: ${all.slice(4).join(", ")}`);
  if (none.length) out.push(`⚠ 어느 회신에도 없는 낱말: ${none.join(", ")}`);
  return out.join("\n");
}

/** 합친 칸이 되풀이된 줄('| 회답 | 같은 글 | 같은 글 |')은 한 번만. 담당자 이름과 전화번호 줄은 뺀다. */
export const once = (s) => s.split("\n").filter((l) => !/^\|.*(?:담당자|연락처)/.test(l)).map((l) => (l.startsWith("| ") ? `| ${l.slice(2, -2).split(" | ").filter((c) => c.trim()).filter((c, i, a) => c !== a[i - 1]).join(" | ")} |` : l)).join("\n");
const plain = (s) => unescape(s.replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, "\n").replace(/<[^>]+>/g, "")).split("\n").map(squash).filter(Boolean).join("\n");
export function parse(page) {
  const body = page.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, ""), got = {};
  for (const m of body.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>\s*<td\b[^>]*>/gi)) {
    const from = m.index + m[0].length; // 칸 안에 표가 또 들 수 있다 — 짝이 맞는 </td> 까지
    let depth = 1, to = body.length;
    for (const t of body.slice(from).matchAll(/<(\/?)td\b/gi)) if (!(depth += t[1] ? -1 : 1)) { to = from + t.index; break; }
    const k = plain(m[1]), v = plain(body.slice(from, to).replace(/<\/(?:td|th)>\s*(?=<t[dh]\b)/gi, " | ").replace(/<\/tr>/gi, "\n"));
    if (v && (got[k]?.length ?? 0) < v.length) got[k] = v;
  }
  return got;
}

export async function readRuling({ id }) {
  const m = /(법령해석|비조치의견서)\s*(\d+)/.exec(id);
  if (!m) throw new Error("find_rulings 가 준 번호를 '법령해석 4980' 꼴로 적어 주세요");
  const k = KINDS[m[1]], path = `${PATH}${k.view}?stNo=11&muNo=${k.menu}&muGpNo=75&${k.idx}=${m[2]}`;
  const d = await daily(`ruling|${m[1]}|${m[2]}`, () => site.queue(async () => {
    const page = await site.text(path), got = parse(page);
    // 회답을 '첨부 참조'로만 적은 회신은 붙은 회신문을 읽는다
    let 회신문 = "";
    if ((got.회답 ?? "").length < 60)
      for (const [, href, name] of page.matchAll(/href="(\/fsc_new\/file\/displayFile\.do\?[^"]+)"\s+title="([^"]+?\.hwpx?)[ "]/gi))
        try { 회신문 += (await hwpText(await site.request(encodeURI(unescape(href))), { cells: false })).text + "\n"; } catch (e) { 회신문 += `(${unescape(name)}: 읽지 못함 — ${e.message})\n`; }
    if (!got.회답 && !got.질의요지 && !got.이유 && !회신문) throw new Error(`${m[0]} 회신을 읽지 못함(없는 번호이거나 화면이 바뀜)`);
    return { ...got, 회신문: once(회신문.trim()), 제목: plain(/<(?:td|th|p|h\d|div)[^>]*class="[^"]*(?:subject|title)[^"]*"[^>]*>([\s\S]*?)<\//i.exec(page.slice(page.indexOf("상세보기")))?.[1] ?? "") };
  }));
  const out = [`■ ${m[0]}${d.제목 ? ` — ${d.제목}` : ""}`, [d.소관부서 && `소관 ${d.소관부서}`, d.등록자 && !/관리자/.test(d.등록자) && `회신 ${d.등록자}`, d.회신일 && `회신일 ${d.회신일}`].filter(Boolean).join(" · "), `원문: ${BASE}${path}`,
    "⚠ 회신한 날의 법령과 질의한 사실관계를 전제로 한 답임. 그 뒤 조문이 바뀌었는지 확인하고, 사안이 다르면 그대로 적용하지 말 것"];
  if (d.첨부파일 && !d.회신문) out.push(`첨부: ${squash(d.첨부파일)} (읽지 않음 — 회답은 아래에 있음)`);
  for (const s of ["질의요지", "회답", "이유", "회신문"]) if (d[s]) out.push("", `[${s}]`, d[s]);
  return out.join("\n");
}
