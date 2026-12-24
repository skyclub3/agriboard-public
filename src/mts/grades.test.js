/* ── 등급 축 결정 규칙 (node --test) ────────────────────────────────────
   품목마다 거래되는 등급이 다르다. 특/상 고정은 청양엔 맞지만 전 품목엔 틀리다.
   최근 1년 거래량 비중 실측:
     청양 특74/상24 · 오이 특85/상13 · 배추 특96/상2 · 적상추 무등급91/특9 · 우엉 상42/보통14  */
import test from "node:test";
import assert from "node:assert/strict";
import { gradeAxis, gradeShares, gradeLabel } from "./grades.js";

// {등급: [{date, volumeKg}]} 만들기
const mk = (spec, asOf = "2026-07-28") => {
  const out = {};
  for (const [g, vol] of Object.entries(spec)) out[g] = [{ date: asOf, vwapPerKg: 1000, volumeKg: vol }];
  return out;
};

test("gradeShares: 최근 창 안 거래량 비중(%)", () => {
  const s = gradeShares(mk({ 특: 740, 상: 240, 보통: 20 }), { asOf: "2026-07-28" });
  assert.equal(Math.round(s["특"]), 74);
  assert.equal(Math.round(s["상"]), 24);
  assert.equal(Math.round(s["보통"]), 2);
});

test("gradeShares: 창 밖(1년 초과) 거래는 안 센다", () => {
  const series = { 특: [{ date: "2020-01-01", volumeKg: 9999 }, { date: "2026-07-28", volumeKg: 100 }] };
  assert.equal(Math.round(gradeShares(series, { asOf: "2026-07-28" })["특"]), 100);
});

test("등급 축: 특·상이 둘 다 실하면 토글 2개(청양·오이)", () => {
  assert.deepEqual(gradeAxis(mk({ 특: 740, 상: 240, 보통: 20 })).grades, ["특", "상"]);
  assert.deepEqual(gradeAxis(mk({ 특: 850, 상: 130, 보통: 20 })).grades, ["특", "상"]);
});

test("등급 축: 한 등급이 지배하면 축을 접는다(배추·시금치)", () => {
  const ax = gradeAxis(mk({ 특: 960, 상: 20, 무등급: 20 }));
  assert.deepEqual(ax.grades, ["특"]);
  assert.equal(ax.single, true, "토글을 띄우면 누를 게 없는 버튼이 생긴다");
});

test("등급 축: 무등급이 시장 자체면 그걸 쓴다(적상추 무등급 91%)", () => {
  const ax = gradeAxis(mk({ 무등급: 910, 특: 90 }));
  assert.deepEqual(ax.grades, ["무등급"]);
  assert.equal(ax.single, true);
});

test("등급 축: 무등급이 지배적이지 않으면 축에 올리지 않는다(감 '.' 24%)", () => {
  // '.'은 원본이 등급명을 안 준 행 — 24%나 되지만 '등급'으로 고를 대상은 아니다.
  const ax = gradeAxis(mk({ 특: 740, ".": 240, 상: 20 }));
  assert.deepEqual(ax.grades, ["특"]);
  assert.equal(ax.single, true);
});

test("등급 축: 이름 있는 등급이 여럿이면 비중 순으로 최대 3개(우엉)", () => {
  const ax = gradeAxis(mk({ 상: 420, ".": 200, 보통: 140, 중: 120, 하: 120 }));
  assert.deepEqual(ax.grades, ["상", "보통", "중"]);
  assert.equal(ax.single, false);
});

test("등급 축: 자료가 없으면 빈 축(등급 UI 자체를 숨긴다)", () => {
  assert.deepEqual(gradeAxis(null).grades, []);
  assert.deepEqual(gradeAxis({}).grades, []);
  assert.equal(gradeAxis({}).single, true);
});

test("등급 축: 문턱을 넘는 등급이 하나도 없으면 가장 큰 등급 하나로 떨어진다", () => {
  const ax = gradeAxis(mk({ 보통: 50, 중: 30, 하: 20 }), { minShare: 60 });
  assert.deepEqual(ax.grades, ["보통"]);
  assert.equal(ax.single, true);
});

test("gradeLabel: 원본이 안 준 등급명은 '등급 미상'으로 보여준다", () => {
  assert.equal(gradeLabel("."), "등급 미상");
  assert.equal(gradeLabel("무등급"), "등급 미상");
  assert.equal(gradeLabel("특"), "특");
});
