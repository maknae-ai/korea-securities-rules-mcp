const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", times: "×", divide: "÷", hellip: "…", ldquo: "“", rdquo: "”", lsquo: "‘", rsquo: "’", deg: "°", plusmn: "±", le: "≤", ge: "≥", sum: "∑", radic: "√", minus: "−", ndash: "–", mdash: "—", bull: "•", sigma: "σ", Sigma: "Σ", rarr: "→", uarr: "↑", darr: "↓", larr: "←" };

export const unescape = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(/^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1)) : (NAMED[e] ?? m));

export const squash = (s) => s.split(/\s+/).filter(Boolean).join(" ");

/** HTML → 줄마다 다듬은 글. 표는 칸을 ' | ' 로 이어 한 줄로. 글로 옮길 수 없는 그림은 자리에 표시한다. */
export function toText(html) {
  const s = html
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<!--[\s\S]*?-->/gi, "")
    .replace(/<img\b[^>]*>/gi, (t) => (/histIcon|icon_print|btn_hi/i.test(t) ? "" : "[그림 — 원문 화면에서 확인]"))
    .replace(/<tr\b[\s\S]*?<\/tr>/gi, (row) => {
      const cells = [...row.matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => squash(unescape(m[1].replace(/<br\s*\/?>|<\/p>/gi, " / ").replace(/<[^>]+>/g, ""))).replace(/(^[ /]+|[ /]+$)/g, ""));
      return cells.length ? `\n| ${cells.join(" | ").replace(/</g, "&lt;")} |\n` : "";
    })
    .replace(/<\/?(div|p|br|li|table|ul|ol|h\d|dt|dd)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, "");
  return unescape(s).split("\n").map(squash).filter(Boolean).join("\n");
}
