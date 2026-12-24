/* ── retailView 단위 테스트 (node --test, 의존성 0) ────────────────────────
   /api/retail/<id> 응답 + 경락 원/kg → 상세 '소비자가' 탭 뷰모델(KAMIS 버전).
   순수 모듈로 둔 이유: useLive/api.js는 import.meta.env 때문에 node --test로 못 연다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { retailView, tone } from "./retail-detail.js";

const RD = { cropId: "cheongyang", name: "청양고추", source: "KAMIS 소매가격(전국 평균)", asOf: "2026-09-10",
  kindName: "청양고추(100g)", rankName: "상품", unit: "100g", price: 1205, perKgFactor: 10, pricePerKg: 12050,
  d1: -0.5, d7: 3.7, d30: 8.1, d365: -4.2, prevDay: 1211, prevWeek: 1162, prevMonth: 1115, prevYear: 1258, normal: 1238, normalPct: -2.7,
  series: [{ date: "2026-09-08", price: 1180 }, { date: "2026-09-09", price: 1211 }, { date: "2026-09-10", price: 1205 }], staleDays: 1 };

test("tone: ±1% 안은 보합", () => {
  assert.equal(tone(3.7), "up"); assert.equal(tone(-2.7), "down"); assert.equal(tone(0.9), "flat"); assert.equal(tone(null), null);
});

// 경락 = 상세 헤더와 같은 값(차트 등급의 마지막 거래일 원/kg). 2026-11-03 — 전엔 최근 5거래일 평균·원/kg이라
// 헤더(원/10kg·마지막 거래일)와 단위도 값도 달랐다(청양 특 11/2: 헤더 48,500원 vs 탭 5,379원/kg).
const AUC = { perKg: 3500, date: "2026-09-10", gradeLabel: "특" };

test("무게 단위 + 상자: 헤더와 같은 상자 단위·같은 날 경락으로 비교", () => {
  const v = retailView(RD, { auction: AUC, boxKg: 10, today: "2026-09-11" });
  assert.equal(v.priceText, "1,205원");
  assert.equal(v.perKgText, "kg당 12,050원");
  assert.equal(v.bigValue, 120500); assert.equal(v.bigUnit, "10kg 환산"); assert.equal(v.subText, "100g에 1,205원");
  assert.equal(v.d7Text, "+3.7%"); assert.equal(v.d7Tone, "up");
  assert.deepEqual(v.compare, {
    unit: "10kg", auctionValue: 35000, retailValue: 120500, ratio: 3.4,
    auctionLabel: "가락 경락 · ‘특’ · 9/10", retailLabel: "전국 소매 · KAMIS 9/10",
  });
  assert.deepEqual(v.rows.map((r) => [r.k, r.txt, r.tone]), [["w", "+3.7%", "up"], ["m", "+8.1%", "up"], ["y", "-4.2%", "down"], ["n", "-2.7%", "down"]]);
  assert.deepEqual(v.rows.map((r) => r.baseText), ["당시 116,200원/10kg", "당시 111,500원/10kg", "당시 125,800원/10kg", "당시 123,800원/10kg"]);
  assert.deepEqual(v.spark, [1180, 1211, 1205]);
  assert.equal(v.sparkRange, "9/8~9/10");
  assert.equal(v.perKg, 12050);
  assert.equal(v.title, "청양고추(100g)"); // 품목명이 이미 들어 있으면 그대로
  assert.equal(retailView({ ...RD, name: "고구마", kindName: "밤(1kg)" }, {}).title, "고구마 밤(1kg)");
  assert.equal(retailView({ ...RD, name: "청상추", kindName: "청(100g)" }, {}).title, "청상추 청(100g)");
  assert.equal(v.asOfLabel, "9/10"); assert.equal(v.stale, false);
  assert.equal(v.footer, "KAMIS 소매가격 · 전국 평균 · 상품 기준 · 9/10 조사");
});

test("상자 없는 품목(boxKg 1)은 kg 축 그대로 · 등급 라벨 없으면 생략", () => {
  const v = retailView(RD, { auction: { perKg: 3500, date: "2026-09-10" }, today: "2026-09-11" });
  assert.equal(v.bigValue, 12050); assert.equal(v.bigUnit, "kg당");
  assert.deepEqual(v.compare, {
    unit: "kg", auctionValue: 3500, retailValue: 12050, ratio: 3.4,
    auctionLabel: "가락 경락 · 9/10", retailLabel: "전국 소매 · KAMIS 9/10",
  });
  assert.deepEqual(v.rows.map((r) => r.baseText), ["당시 kg당 11,620원", "당시 kg당 11,150원", "당시 kg당 12,580원", "당시 kg당 12,380원"]);
});

test("경락일과 소매 조사일이 7일 넘게 떨어지면 배율을 내지 않고 이유를 적는다", () => {
  // 적상추 실제(2026-11-02): 가락 경락이 10/13에 끊겨 3주 전 경락 vs 11/2 소매 → '0.8배'로 읽혔다.
  const rd = { ...RD, asOf: "2026-11-02" };
  const far = retailView(rd, { auction: { perKg: 11500, date: "2026-10-13", gradeLabel: "등급 미상" }, boxKg: 10, today: "2026-11-03" });
  assert.equal(far.compare, null);
  assert.equal(far.noCompareText, "가락 경락이 10/13 이후 없어 같은 시기끼리 비교할 수 없습니다.");
  const near = retailView(rd, { auction: { perKg: 3500, date: "2026-10-30" }, boxKg: 10, today: "2026-11-03" }); // 주말 끼면 며칠 차이는 정상
  assert.notEqual(near.compare, null); assert.equal(near.noCompareText, null);
  assert.equal(retailView(rd, { auction: null, boxKg: 10 }).noCompareText, "경락 자료가 없어 비교할 수 없습니다.");
});

test("개수 단위: 환산·배율 없음, null 행 생략, L과 등급 문구", () => {
  const rd = { ...RD, kindName: "캠벨얼리(1kg)", rankName: "L과", unit: "10개", perKgFactor: null, pricePerKg: null, d30: null, normalPct: null, series: [{ date: "2026-09-10", price: 1205 }] };
  const v = retailView(rd, { auction: AUC, boxKg: 10, today: "2026-09-11" });
  assert.equal(v.perKgText, null); assert.equal(v.perKg, null); assert.equal(v.compare, null);
  assert.equal(v.bigValue, 1205); assert.equal(v.bigUnit, "10개 기준"); assert.equal(v.subText, null);
  assert.deepEqual(v.rows.map((r) => r.k), ["w", "y"]);
  assert.deepEqual(v.rows.map((r) => r.baseText), ["당시 1,162원/10개", "당시 1,258원/10개"]); // 개수 단위는 조사 단위 그대로
  assert.equal(retailView({ ...RD, prevWeek: null }, {}).rows[0].baseText, null); // 기준값 없으면 생략
  assert.equal(v.spark, null); assert.equal(v.sparkRange, null);
  assert.match(v.footer, /L과 기준/);
});

test("경락 없으면 비교 없음 · 7일 초과면 'N일 전 조사'", () => {
  const v = retailView(RD, { auction: null, boxKg: 10, today: "2026-09-25" });
  assert.equal(v.compare, null);
  assert.equal(v.staleDays, 15); assert.equal(v.stale, true);
  assert.equal(v.footer, "KAMIS 소매가격 · 전국 평균 · 상품 기준 · 15일 전 조사");
  assert.equal(retailView(null, {}), null);
  assert.equal(retailView({ ...RD, price: null }, {}), null);
});
