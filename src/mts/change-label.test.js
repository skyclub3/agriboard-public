import test from "node:test";
import assert from "node:assert/strict";
import { prevLabel } from "./change-label.js";

test("prevLabel: 하루 차이면 직전 거래일보다", () => {
  assert.equal(prevLabel("2026-08-06", "2026-08-05"), "직전 거래일보다");
});

test("prevLabel: 주말·공휴일 휴장도 직전 거래일로 본다(금→월 3일, 연휴 4일)", () => {
  // 월요일 화면의 비교 대상은 금요일이다 — '어제'라고 부르면 대부분의 월요일에 틀린다.
  assert.equal(prevLabel("2026-08-10", "2026-08-07"), "직전 거래일보다"); // 월→금
  assert.equal(prevLabel("2026-08-06", "2026-08-02"), "직전 거래일보다"); // 4일
});

test("prevLabel: 5일 이상 벌어지면 '직전 거래일'이라 뭉개지 않고 날짜를 밝힌다", () => {
  assert.equal(prevLabel("2026-08-06", "2026-08-01"), "8/1 대비");
});

test("prevLabel: 실제로 틀렸던 사례들 — 감사에서 걸린 5품목", () => {
  assert.equal(prevLabel("2026-08-06", "2026-07-29"), "7/29 대비");  // 생강 +162.5% · 우엉 · 사과
  assert.equal(prevLabel("2026-08-06", "2026-07-21"), "7/21 대비");  // 적상추 −20.8%
  assert.equal(prevLabel("2026-05-29", "2026-05-01"), "5/1 대비");   // 감 +116.4%
});

test("prevLabel: 앞자리 0을 떼서 읽기 좋게", () => {
  assert.equal(prevLabel("2026-08-06", "2026-01-05"), "1/5 대비");
});

test("prevLabel: 직전 날짜를 모르면 간격을 우기지 않는다", () => {
  assert.equal(prevLabel("2026-08-06", null), "직전 거래일보다");
  assert.equal(prevLabel(null, "2026-08-05"), "직전 거래일보다");
  assert.equal(prevLabel(null, null), "직전 거래일보다");
});

test("prevLabel: 순서가 뒤집혔거나 같은 날이면 우기지 않는다", () => {
  assert.equal(prevLabel("2026-08-05", "2026-08-06"), "직전 거래일보다");
  assert.equal(prevLabel("2026-08-06", "2026-08-06"), "직전 거래일보다");
});

test("prevLabel: 임계값을 바꿀 수 있다", () => {
  assert.equal(prevLabel("2026-08-06", "2026-08-02", { maxGapDays: 2 }), "8/2 대비");
});
