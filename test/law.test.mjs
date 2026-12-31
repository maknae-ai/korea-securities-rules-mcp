import test from "node:test";
import assert from "node:assert/strict";
import { parseAddenda } from "../src/law.js";

const head = (id, t, note = "") => `<a name="J${id}"></a><div class="pgroup"><p class="pty3"><a onclick="arView('ar${id}','<${t}>')" href="#AJAX"><img alt="부칙 <${t}>접기" src="/x/brn-fold.svg" /></a><a class="nun" onclick="arView('ar${id}','<${t}>')"><span class="bl"> 부 칙</span><span class="sfon">&lt;${t}&gt;</span> ${note}</a><a onclick="arView('ar${id}','<${t}>');return false;" href="#AJAX"><img alt="부칙 <${t}>보기" src="/x/btn_more_bu.gif" /></a></p>`;
test("법령 화면에서 부칙을 공포된 차례대로, 단추 글 없이 뽑는다", () => {
  const a = parseAddenda(`<p>제1조 본문</p>${head(1, "법률 제100호, 2020. 1. 1.")}<p><span class="bl">제1조(시행일)</span> 공포한 날부터 시행한다.</p></div>${head(2, "법률 제200호, 2026. 3. 6.", "(다른법)")}<p><span class="bl">제1조(시행일)</span> 둘.</p><div id="ar2"><p>제2조(경과조치) ① 셋.</p><p> 1. 넷</p></div></div>`);
  assert.deepEqual(a, [
    { title: "법률 제100호, 2020. 1. 1.", text: "제1조(시행일) 공포한 날부터 시행한다." },
    { title: "법률 제200호, 2026. 3. 6.", text: "(다른법)\n제1조(시행일) 둘.\n제2조(경과조치) ① 셋.\n1. 넷" },
  ]);
});
