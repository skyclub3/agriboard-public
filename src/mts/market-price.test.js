/* ── 시장 행 표시가 단위 테스트 (node --test, 의존성 0) ── */
import { test } from "node:test";
import assert from "node:assert/strict";
import { marketQuote } from "./market-price.js";

test("시장 포장이 달라도 품목 단위 하나로 환산한다", () => {
  assert.deepEqual(marketQuote(14277, "10kg 상자"), { price: 142770, unit: "10kg 상자" }); // 춘천(파렛트)
  assert.deepEqual(marketQuote(6750, "10kg 상자"), { price: 67500, unit: "10kg 상자" });   // 구미(1kg 상자)
});
test("공판장도 값과 단위가 같이 움직인다", () => {
  assert.deepEqual(marketQuote(10307, "10kg 상자"), { price: 103070, unit: "10kg 상자" });
});
test("상자 단위가 없으면 원/kg 그대로", () => {
  assert.deepEqual(marketQuote(4525, "1kg"), { price: 4525, unit: "1kg" });
  assert.deepEqual(marketQuote(4525, null), { price: 4525, unit: "kg" });
});
