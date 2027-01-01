import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { Site } from "../src/http.js";

const open = (handler) => new Promise((ok) => { const s = http.createServer(handler).listen(0, "127.0.0.1", () => ok([s, new Site(`http://127.0.0.1:${s.address().port}`, { gap: 0 })])); });

test("멈춘 사이트는 한 번만 기다리고 줄 선 요청은 바로 돌려보낸다", async (t) => {
  // 도착한 수가 아니라 부른 수를 센다: 느린 컴퓨터에서는 50ms 안에 서버까지 닿지 못할 때가 있다
  let n = 0;
  const real = globalThis.fetch;
  t.mock.method(globalThis, "fetch", (...a) => { n++; return real(...a); });
  const [s, site] = await open(() => {});
  const got = await Promise.allSettled(Array.from({ length: 21 }, () => site.queue(() => site.text("/", undefined, { timeout: 50 }))));
  s.closeAllConnections(), s.close();
  assert.ok(got.every((g) => g.status === "rejected"));
  assert.equal(n, 6); // 세 줄이 두 번씩
});
test("한 화면만 오류(500)면 다른 화면은 계속 부른다", async () => {
  const [s, site] = await open((q, r) => { r.statusCode = q.url === "/bad" ? 500 : 200; r.end("ok"); });
  await assert.rejects(site.text("/bad", undefined, { tries: 1 }), /HTTP 500/);
  assert.equal(await site.text("/good"), "ok");
  s.close();
});
