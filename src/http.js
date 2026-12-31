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
    this.down = 0; // 이때까지는 부르지 않는다
  }

  /** 빈 줄에 세워 실행한다. 여러 단계가 한 묶음인 일(첨부 받기)은 통째로 넣고, alone 이면 저희끼리는 한 번에 하나만 돈다. */
  queue(job, { alone = false } = {}) {
    const lane = alone ? 0 : (this.next = (this.next + 1) % this.lanes.length);
    const run = this.lanes[lane].then(job);
    this.lanes[lane] = run.catch(() => {}).then(() => sleep(this.gap));
    return run;
  }

  /** 한 건 요청. 전송이 중간에 끊기거나 잠깐 막히면(429·5xx) 다시 부른다. queue 안에서만 쓴다. */
  async request(path, form, { referer, json, tries = 4, timeout = 30_000 } = {}) {
    const host = new URL(this.base).host;
    if (Date.now() < this.down) throw new Error(`${host}: 응답이 없어 잠시 부르지 않음. 2분 뒤 다시 할 것`);
    let last, slow = 0;
    for (let i = 0; i < tries; i++) {
      if (i) await sleep(800 * 2 ** (i - 1));
      try {
        const headers = { "User-Agent": UA };
        if (this.cookies.size) headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
        if (referer) headers.Referer = this.base + referer;
        if (json) Object.assign(headers, { "Content-Type": "application/json", Accept: "application/json, text/event-stream" });
        const r = await fetch(this.base + path, {
          method: form || json ? "POST" : "GET",
          body: json ? JSON.stringify(json) : form ? new URLSearchParams(form) : undefined,
          headers,
          signal: AbortSignal.timeout(timeout),
        });
        for (const c of r.headers.getSetCookie()) {
          const m = /^([^=;]+)=([^;]*)/.exec(c);
          if (m) this.cookies.set(m[1], m[2]);
        }
        if (r.status === 429 || r.status >= 500) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
        if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { fatal: true });
        const buf = Buffer.from(await r.arrayBuffer());
        const want = Number(r.headers.get("content-length") || 0);
        if (want && !r.headers.get("content-encoding") && buf.length !== want) throw new Error(`전송이 중간에 끊김 ${buf.length}/${want}`);
        return buf;
      } catch (e) {
        last = e;
        if (e.fatal || (e.name === "TimeoutError" && ++slow === 2)) break;
      }
    }
    // 멈춘 사이트를 규정마다 따로 기다리지 않게, 한 번 끝까지 안 되면 줄 선 요청도 바로 돌려보낸다
    if (!last.fatal && !(last.status >= 500 && last.status !== 503)) this.rest();
    throw new Error(`${host}: ${last.name === "TimeoutError" ? "응답이 없음" : last.message}`, { cause: last });
  }

  /** 2분 동안 부르지 않는다. */
  rest() {
    this.down = Date.now() + 120_000;
  }

  async text(path, form, opt) {
    return (await this.request(path, form, opt)).toString("utf8");
  }
}
