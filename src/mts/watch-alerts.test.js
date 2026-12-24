import test from "node:test";
import assert from "node:assert/strict";
import { watchAlerts } from "./watch-alerts.js";

// 실데이터 품목 하나 — board2가 실어주는 필드 구성 그대로
const crop = (id, dy, extra = {}) => ({
  id, name: id, real: true, realPrice: true,
  dy, normalPrice: 3000, normalYears: 5, asOf: "2026-08-05", ...extra,
});
const set = (...ids) => new Set(ids);

test("watchAlerts: 관심 품목만, |평년 대비| 큰 순으로", () => {
  const crops = [crop("a", -44), crop("b", 12), crop("c", -31), crop("d", 99)];
  const out = watchAlerts(crops, set("a", "b", "c"));
  assert.deepEqual(out.map((o) => o.id), ["a", "c", "b"]); // 44 > 31 > 12, d는 관심 아님
});

test("watchAlerts: 최대 3장 — 임계값이 아니라 순위로 자른다", () => {
  // 임계값 방식이면 변동성 큰 철에 화면이 뒤덮인다(실측: |d7| 8% 이상이 72%)
  const crops = [crop("a", 50), crop("b", 40), crop("c", 30), crop("d", 20), crop("e", 10)];
  assert.equal(watchAlerts(crops, set("a", "b", "c", "d", "e")).length, 3);
  assert.equal(watchAlerts(crops, set("a", "b", "c", "d", "e"), { max: 5 }).length, 5);
});

test("watchAlerts: 방향은 평년 대비 부호 — 높으면 up, 낮으면 down", () => {
  const out = watchAlerts([crop("hi", 31), crop("lo", -44)], set("hi", "lo"));
  assert.deepEqual(out.map((o) => [o.id, o.dir]), [["lo", "down"], ["hi", "up"]]);
});

test("watchAlerts: 전국기준 품목은 dy가 비어 오므로 저절로 빠진다(하드코딩 목록 없음)", () => {
  // 적상추·우엉·생강·사과 — 서버가 dyPercent를 안 실어준다(평년은 가락 기준이라 축이 어긋남)
  const crops = [crop("red-lettuce", null), crop("burdock", undefined), crop("cheongyang", -44)];
  assert.deepEqual(watchAlerts(crops, set("red-lettuce", "burdock", "cheongyang")).map((o) => o.id), ["cheongyang"]);
});

test("watchAlerts: 평년 연도가 2개 미만이면 '평년'이라 부르지 않는다", () => {
  const crops = [crop("a", -40, { normalYears: 1 }), crop("b", -10, { normalYears: 2 })];
  assert.deepEqual(watchAlerts(crops, set("a", "b")).map((o) => o.id), ["b"]);
});

test("watchAlerts: 신선도 강등 품목(목업)은 제외 — 목업에도 dy가 있어 진짜 카드처럼 나간다", () => {
  // App.jsx:54가 7일 초과 품목을 DEMO_CROPS로 되돌리는데 배추 목업엔 dy 12.5가 박혀 있다
  const mock = { id: "baechu", name: "배추", dy: 12.5, normalYears: 5, normalPrice: 3000 }; // real 없음
  assert.deepEqual(watchAlerts([mock, crop("real", -20)], set("baechu", "real")).map((o) => o.id), ["real"]);
});

test("watchAlerts: real 또는 realPrice 둘 중 하나만 있어도 실데이터로 본다", () => {
  const a = { id: "a", name: "a", real: true, dy: -30, normalYears: 5, normalPrice: 3000 };
  const b = { id: "b", name: "b", realPrice: true, dy: -20, normalYears: 5, normalPrice: 3000 };
  assert.deepEqual(watchAlerts([a, b], set("a", "b")).map((o) => o.id), ["a", "b"]);
});

test("watchAlerts: dy가 숫자가 아니면 버린다(NaN이 순위를 오염시키지 않게)", () => {
  const crops = [crop("nan", Number.NaN), crop("str", "-44"), crop("ok", -10)];
  assert.deepEqual(watchAlerts(crops, set("nan", "str", "ok")).map((o) => o.id), ["ok"]);
});

test("watchAlerts: 빈 입력·비배열·watch 없음 방어", () => {
  assert.deepEqual(watchAlerts([], new Set()), []);
  assert.deepEqual(watchAlerts(null, null), []);
  assert.deepEqual(watchAlerts([crop("a", -44)], null), []);
});

test("watchAlerts: 카드에 필요한 값을 그대로 넘긴다(화면이 다시 계산하지 않게)", () => {
  const [o] = watchAlerts([crop("cheongyang", -44)], set("cheongyang"));
  assert.deepEqual(o, { id: "cheongyang", name: "cheongyang", dy: -44, dir: "down", normalPrice: 3000, normalYears: 5, asOf: "2026-08-05" });
});
