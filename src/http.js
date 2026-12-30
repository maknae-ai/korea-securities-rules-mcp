// 원 사이트에 부담을 주지 않게 서버마다 동시에 최대 세 건, 간격을 두고 부른다.
const UA = "korea-securities-rules-mcp (+local MCP server)";
const GAP_MS = 150;
const LANES = 3;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class Site {
  constructor(base, { lanes = LANES, gap = GAP_MS } = {}) {
    this.gap = gap;
    this.base = base;
    this.cookies = new Map();
    this.lanes = Array(lanes).fill(Promise.resolve());
    this.next = 0;
  }

  /** 빈 줄에 세워 실행한다. 여러 단계가 한 묶음인 일(첨부 받기)은 통째로 넣고, alone 이면 저희끼리는 한 번에 하나만 돈다. */
  queue(job, { alone = false } = {}) {
    const lane = alone ? 0 : (this.next = (this.next + 1) % this.lanes.length);
    const run = this.lanes[lane].then(job);
    this.lanes[lane] = run.catch(() => {}).then(() => sleep(this.gap));
    return run;
  }

  /** 한 건 요청. 전송이 중간에 끊기거나 잠깐 막히면(429·5xx) 다시 부른다. queue 안에서만 쓴다. */
  async request(path, form, { referer, tries = 4, timeout = 60_000 } = {}) {
    let last;
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(800 * 2 ** (i - 1));
      try {
        const headers = { "User-Agent": UA };
        if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
        if (referer) headers.Referer = this.base + referer;
        const r = await fetch(this.base + path, {
          method: form ? "POST" : "GET",
          body: form ? new URLSearchParams(form) : undefined,
          headers,
          signal: AbortSignal.timeout(timeout),
        });
        for (const c of r.headers.getSetCookie()) {
          const m = /^([^=;]+)=([^;]*)/.exec(c);
          if (m) this.cookies.set(m[1], m[2]);
        }
        if (r.status === 429 || r.status >= 500) throw new Error(`HTTP ${r.status}`);
        if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { fatal: true });
        const buf = Buffer.from(await r.arrayBuffer());
        const want = Number(r.headers.get("content-length") || 0);
        if (want && !r.headers.get("content-encoding") && buf.length !== want) throw new Error(`전송이 중간에 끊김 ${buf.length}/${want}`);
        return buf;
      } catch (e) {
        last = e;
        if (e.fatal) break;
      }
    }
    throw new Error(`${new URL(this.base).host}: ${last?.message}`, { cause: last });
  }

  async text(path, form, opt) {
    return (await this.request(path, form, opt)).toString("utf8");
  }
}
