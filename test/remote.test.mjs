import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { counter } from "../src/remote.js";

test("횟수만 세고 물은 말은 남기지 않는다", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "usage-")), "u.json");
  const call = (name) => ({ method: "tools/call", params: { name, arguments: { query: "비밀 질문" } } });
  const count = counter(file);
  count({ method: "tools/list" });
  assert.equal(fs.existsSync(file), false);
  count(call("read_rule")); count([call("find_rules"), call("check_citations")]); count(null); count({ method: "tools/call" });
  counter(file)(call("check_citations")); // 다시 켜도 이어서 센다
  const text = fs.readFileSync(file, "utf8");
  assert.deepEqual(Object.values(JSON.parse(text)), [{ calls: 5, answers: 2 }]);
  assert.ok(!text.includes("비밀"));
});
