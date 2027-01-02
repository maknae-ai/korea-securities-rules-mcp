// 클로드의 커넥터로 붙는 원격 방식(Streamable HTTP). 묻는 내용과 넣은 글은 기록하지도 저장하지도 않는다.
import fs from "node:fs";
import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

const MAX_BODY = 1_000_000; // 검토서 한 건을 통째로 넣어도 넉넉하다
const MAX_BATCH = 5; // 한 번에 묶어 보낼 수 있는 물음 수
const MAX_ACTIVE = 40; // 한꺼번에 처리하는 요청 수. 넘으면 잠시 뒤 다시 오라고 한다

/** USAGE_FILE 을 주면 날짜별로 도구를 부른 횟수(calls)와 인용 대조까지 마친 답의 수(answers)만 센다. 누가 무엇을 물었는지는 남기지 않는다. */
export function counter(file) {
  let days = {};
  try { days = JSON.parse(fs.readFileSync(file, "utf8")); } catch { /* 처음 */ }
  return (body) => {
    const names = [body].flat().filter((m) => m?.method === "tools/call").map((m) => m.params?.name);
    if (!names.length) return;
    const d = (days[new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" })] ??= { calls: 0, answers: 0 });
    d.calls += names.length;
    d.answers += names.filter((n) => n === "check_citations").length;
    try { fs.writeFileSync(`${file}.tmp`, JSON.stringify(days)); fs.renameSync(`${file}.tmp`, file); } catch { /* 못 세도 답은 한다 */ }
  };
}

/** list: 규정마다 언제 것인지 적은 목록. 소개 페이지가 그대로 보여 준다. */
export function serve(create, port, list, host = "127.0.0.1") {
  let active = 0;
  const count = process.env.USAGE_FILE ? counter(process.env.USAGE_FILE) : null;
  const fail = (res, code, message) => {
    if (!res.headersSent) res.writeHead(code, { "Content-Type": "application/json", ...(code === 503 && { "Retry-After": "5" }) });
    res.end(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32000, message } }));
  };
  const server = http.createServer({ connectionsCheckingInterval: 5000 }, async (req, res) => {
    const pathname = req.url.split("?")[0];
    if (pathname === "/health") return res.end("ok");
    if (pathname === "/rules") {
      try { return res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" }).end(JSON.stringify(await list())); } catch { return fail(res, 503, "규정을 받지 못함"); }
    }
    if (pathname !== "/mcp") return fail(res, 404, "없는 주소");
    if (req.method !== "POST") return fail(res, 405, "POST 만 받음");
    let mcp, counted = false;
    try {
      const chunks = [];
      let size = 0;
      for await (const c of req) {
        if ((size += c.length) > MAX_BODY) return fail(res, 413, "글이 너무 김");
        chunks.push(c);
      }
      let body;
      try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { return fail(res, 400, "JSON 이 아님"); }
      if (Array.isArray(body) && body.length > MAX_BATCH) return fail(res, 413, "한 번에 너무 많이 물음");
      // 다 받은 뒤부터 센다: 보내다 만 연결이 자리를 차지하지 못하게
      if (active >= MAX_ACTIVE) return fail(res, 503, "지금 쓰는 사람이 많음. 잠시 뒤 다시 시도할 것");
      active++; counted = true;
      if (req.headers["cf-ray"]) count?.(body); // 바깥에서 온 것만. 이 컴퓨터에서 해 본 시험은 세지 않는다
      mcp = create();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    } catch {
      fail(res, 500, "처리하지 못함");
    } finally {
      if (counted) active--;
      if (mcp) res.writableEnded ? mcp.close() : res.on("close", () => mcp.close());
    }
  });
  server.requestTimeout = 20_000; // 보내는 데 걸리는 시간만 잰다. 답을 만드는 시간은 들지 않는다
  server.maxConnections = 2000;
  server.listen(port, host, () => console.error(`http://${host}:${port}/mcp`));
  return server;
}
