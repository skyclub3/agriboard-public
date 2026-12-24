/* ── 인증키 점검 판정 단위 테스트 (node --test, 의존성 0) ── */
import { test } from "node:test";
import assert from "node:assert/strict";
import { judge } from "./check-keys.js";

const ok = JSON.stringify({ response: { header: { resultCode: "0" }, body: {} } });

test("data.go.kr 정상 응답", () => assert.equal(judge("at", 200, ok).ok, true));
test("한도 초과는 키 오류가 아니다", () => {
  assert.equal(judge("at", 429, "API token quota exceeded").ok, true);
});
test("거부된 키", () => {
  assert.equal(judge("at", 401, "Unauthorized").ok, false);
  assert.equal(judge("at", 200, "<r>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</r>").ok, false);
});
test("200이어도 오류 코드·HTML이면 실패", () => {
  assert.equal(judge("at", 200, JSON.stringify({ response: { header: { resultCode: "30" } } })).ok, false);
  assert.equal(judge("flower", 200, "<html>Error Page</html>").ok, false);
});
test("KAMIS: 000·001은 연결만 확인(키 검증 아님), 그 외 코드는 실패", () => {
  const r = judge("kamis", 200, '{"data":{"error_code":"000","item":[]}}');
  assert.equal(r.ok, true);
  assert.equal(r.unverified, true);
  assert.equal(judge("kamis", 200, '{"data":["001"]}').ok, true);
  assert.equal(judge("kamis", 200, '{"data":{"error_code":"900"}}').ok, false);
});
test("판정 문구에 응답 원문(키 포함 가능)을 싣지 않는다", () => {
  assert.ok(!judge("at", 401, "Unauthorized key=SECRET123").message.includes("SECRET123"));
});
