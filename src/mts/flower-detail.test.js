/* ── flowerDetailPatch 단위 테스트 (node --test, 의존성 0) ─────────────────
   /api/flower/<id> 응답 → 상세화면이 쓰는 crop patch(청과와 동일 shape) 매핑 고정.
   장미 상세가 비어 보이던 원인: 훅이 gradeSeries만 심고 realSeries/price/d1을 안 심었다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { flowerDetailPatch } from "./flower-detail.js";

const FD = {
  flowerId: "rose",
  asOf: "2026-07-29",
  name: "장미",
  pricePerBunch: 4710,
  unit: "속",
  marketName: "양재 화훼공판장",
  series: [
    { d: "2026-07-24", v: 5381, q: 17486 },
    { d: "2026-07-27", v: 4938, q: 20113 },
    { d: "2026-07-29", v: 4710, q: 16132 },
  ],
  grades: { 특: [{ date: "2026-07-29", vwapPerKg: 5591, volumeKg: 11278 }] },
  today: [{ grade: "특", vwapPerKg: 5591, volumeShare: 69.9 }],
};

test("가격 시계열을 realSeries(cur·labels)로 옮긴다", () => {
  const p = flowerDetailPatch(FD);
  assert.deepEqual(p.realSeries.cur, [5381, 4938, 4710]);
  assert.deepEqual(p.realSeries.labels, ["7/24", "7/27", "7/29"]);
  assert.equal(p.realSeries.py, null);
});

test("대표가·단위·전일대비를 심는다", () => {
  const p = flowerDetailPatch(FD);
  assert.equal(p.price, 4710);
  assert.equal(p.unit, "속");
  assert.equal(p.d1, -4.6); // 4710 vs 4938
  assert.equal(p.dir, "down");
  assert.equal(p.real, true);
  assert.equal(p.marketName, "양재 화훼공판장");
});

test("등급 시계열·당일 등급을 그대로 전달한다", () => {
  const p = flowerDetailPatch(FD);
  assert.deepEqual(p.gradeSeries, FD.grades);
  assert.deepEqual(p.gradeToday, FD.today);
});

test("일봉(dailyBars)은 date·vwap 형태로 — 차트가 청과와 같은 필드를 읽는다", () => {
  const p = flowerDetailPatch(FD);
  assert.deepEqual(p.dailyBars.at(-1), { date: "2026-07-29", vwap: 4710, volumeKg: 16132 });
});

test("거래일 1개면 d1 없음(억지로 0을 만들지 않는다)", () => {
  const p = flowerDetailPatch({ ...FD, series: [{ d: "2026-07-29", v: 4710, q: 16132 }] });
  assert.equal(p.d1, undefined);
  assert.equal(p.price, 4710);
});

test("시계열이 없으면 realSeries를 만들지 않는다", () => {
  const p = flowerDetailPatch({ ...FD, series: [] });
  assert.equal(p.realSeries, undefined);
  assert.equal(p.price, 4710); // 헤드라인은 남는다
});

test("응답이 없으면 null", () => {
  assert.equal(flowerDetailPatch(null), null);
});
