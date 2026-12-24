import test from "node:test";
import assert from "node:assert/strict";
import { candleDir, candleDirs } from "./candle-color.js";

const bar = (open, close, extra = {}) => ({ open, close, high: Math.max(open, close), low: Math.min(open, close), ...extra });

test("전 봉보다 오르면 상승색 — 그 봉이 음봉(시>종)이어도", () => {
  // 지난주 종가 10,000 → 이번 주 12,000에 시작해 11,000에 마감. 주 대비로는 +10%.
  assert.equal(candleDir(bar(12000, 11000), bar(9000, 10000)), "up");
});

test("전 봉보다 내리면 하락색 — 그 봉이 양봉(시<종)이어도", () => {
  assert.equal(candleDir(bar(8000, 9500), bar(9000, 10000)), "down");
});

test("전 봉 종가와 같으면 보합", () => {
  assert.equal(candleDir(bar(9000, 10000), bar(11000, 10000)), "flat");
});

test("첫 봉은 전 봉이 없으니 시가 대비로 판정", () => {
  assert.equal(candleDir(bar(9000, 10000), null), "up");
  assert.equal(candleDir(bar(10000, 9000), null), "down");
  assert.equal(candleDir(bar(10000, 10000), null), "flat");
});

test("vwap 단일값 소스(시=고=저=종)도 전 봉 대비로 오르내림이 보인다", () => {
  // 등급 실봉·시장평균 폴백은 하루 vwap 하나뿐이라 시가=종가. 시가 대비 규칙이면 전부 상승색이 된다.
  const bars = [1200, 1300, 1300, 1100].map((v) => bar(v, v));
  assert.deepEqual(candleDirs(bars), ["flat", "up", "flat", "down"]);
});

test("candleDirs는 봉 배열 순서대로 방향을 돌려준다", () => {
  const bars = [bar(1000, 1100), bar(1100, 1050), bar(1000, 1300)];
  assert.deepEqual(candleDirs(bars), ["up", "down", "up"]);
});

test("빈 입력·결측값은 보합으로 떨어진다(색 예외 없음)", () => {
  assert.deepEqual(candleDirs([]), []);
  assert.deepEqual(candleDirs(null), []);
  assert.equal(candleDir(null, null), "flat");
  assert.equal(candleDir({ close: null, open: 100 }, null), "flat");
  assert.equal(candleDir({ close: 100 }, null), "flat"); // open·prev 둘 다 없음
});
