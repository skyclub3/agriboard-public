/* ── server/retail.js 단위 테스트 (node --test, 의존성 0) ──────────────────
   KAMIS 소매 행 선택(계절 품종 폴백)·kg 환산·비교 %·시계열 병합·응답 조립을 고정한다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { retailNum, parseAsOf, perKgFactor, pct, pickRetailRow, retailSeries, buildRetail } from "./retail.js";

const row = (o) => ({ cat: "200", item_name: "풋고추", item_code: "242", kind_name: "청양고추(100g)", kind_code: "03", rank: "상품", rank_code: "04", unit: "100g",
  day1: "당일 (09/10)", dpr1: "1,205", dpr2: "1,211", dpr3: "1,162", dpr4: "1,150", dpr5: "1,115", dpr6: "1,258", dpr7: "1,238", ...o });
const CY = { cat: "200", item: "242", kinds: ["03"] };

test("retailNum: 천단위 콤마·대시", () => {
  assert.equal(retailNum("5,633"), 5633);
  assert.equal(retailNum("-"), null);
  assert.equal(retailNum(""), null);
  assert.equal(retailNum(null), null);
  assert.equal(retailNum(12), 12);
});

test("parseAsOf: day1 라벨에서 조사일, 연말 넘김", () => {
  assert.equal(parseAsOf("당일 (09/10)", "2026-09-11"), "2026-09-10");
  assert.equal(parseAsOf("당일 (12/31)", "2027-01-02"), "2026-12-31");
  assert.equal(parseAsOf("당일", "2026-09-11"), null);
});

test("perKgFactor: 무게 단위만 환산", () => {
  assert.equal(perKgFactor("100g"), 10);
  assert.equal(perKgFactor("1.5kg"), 1 / 1.5);
  assert.equal(retailNum("1,205.5"), 1205.5);
  assert.equal(parseAsOf("당일 (9/1)", "2026-09-11"), "2026-09-01");
  assert.equal(perKgFactor("50g"), 20);
  assert.equal(perKgFactor("500g"), 2);
  assert.equal(perKgFactor("1kg"), 1);
  assert.equal(perKgFactor("2kg"), 0.5);
  assert.equal(perKgFactor("1포기"), null);
  assert.equal(perKgFactor("10개"), null);
  assert.equal(perKgFactor(""), null);
});

test("pct: 소수 1자리, 기준 없으면 null", () => {
  assert.equal(pct(1205, 1162), 3.7);
  assert.equal(pct(1205, 1238), -2.7);
  assert.equal(pct(1205, null), null);
  assert.equal(pct(1205, 0), null);
  assert.equal(pct(null, 1000), null);
});

test("pickRetailRow: kinds 우선순위 → 값 있는 첫 행", () => {
  const rows = [
    row({ item_code: "411", cat: "400", kind_code: "05", kind_name: "후지(10개)", dpr1: "-" }),
    row({ item_code: "411", cat: "400", kind_code: "07", kind_name: "홍로(10개)", dpr1: "22,968" }),
  ];
  const r = pickRetailRow(rows, { cat: "400", item: "411", kinds: ["05", "07"] });
  assert.equal(r.kind_name, "홍로(10개)"); // 후지는 값이 없어 홍로로
});

test("pickRetailRow: 계절 폴백은 anyKind 옵트인 품목만", () => {
  const rows = [row({ item_code: "211", kind_code: "03", kind_name: "가을(1포기)", dpr1: "4,100" })];
  assert.equal(pickRetailRow(rows, { cat: "200", item: "211", kinds: ["02"] }), null); // 기본: kinds 엄격
  assert.equal(pickRetailRow(rows, { cat: "200", item: "211", kinds: ["02"], anyKind: true }).kind_name, "가을(1포기)");
});

test("pickRetailRow: item을 공유하는 형제 품목은 고르지 않는다(쪽파↔대파)", () => {
  const rows = [
    row({ item_name: "파", item_code: "246", kind_code: "00", kind_name: "대파(1kg)", unit: "1kg", dpr1: "2,644" }),
    row({ item_name: "파", item_code: "246", kind_code: "02", kind_name: "쪽파(1kg)", unit: "1kg", dpr1: "-" }),
  ];
  assert.equal(pickRetailRow(rows, { cat: "200", item: "246", kinds: ["02"] }), null); // 쪽파 값 없음 → 대파로 대체 금지
  assert.equal(pickRetailRow(rows, { cat: "200", item: "246", kinds: ["00"] }).kind_name, "대파(1kg)");
});

test("pickRetailRow: ranks만 있고 kinds 없으면 그 품목 전 품종이 후보", () => {
  const rows = [row({ cat: "400", item_name: "감귤", item_code: "415", kind_code: "02", rank_code: "15", rank: "M과", dpr1: "7,583" })];
  assert.equal(pickRetailRow(rows, { cat: "400", item: "415", ranks: ["15", "16"] }).rank, "M과");
});

test("pickRetailRow: ranks 우선순위(포도 L과) + itemName 선택", () => {
  const rows = [
    row({ cat: "400", item_name: "포도", item_code: "414", kind_code: "01", rank_code: "25", rank: "M과", dpr1: "6,634" }),
    row({ cat: "400", item_name: "포도", item_code: "414", kind_code: "01", rank_code: "24", rank: "L과", dpr1: "7,240" }),
    row({ cat: "400", item_name: "자두", item_code: "417", kind_code: "00", rank_code: "04", dpr1: "9,000" }),
  ];
  assert.equal(pickRetailRow(rows, { cat: "400", item: "414", kinds: ["01"], ranks: ["24", "25"] }).rank, "L과");
  assert.equal(pickRetailRow(rows, { cat: "400", itemName: "자두" }).item_name, "자두");
  assert.equal(pickRetailRow(rows, { cat: "200", item: "999" }), null);
  assert.equal(pickRetailRow([row({ dpr1: "-" })], CY), null);
});

test("retailSeries: 조사일 기준 병합·중복 제거·60일 창", () => {
  const files = [
    { regday: "2026-09-12", rows: [row({ day1: "당일 (09/11)", dpr1: "1,300" })] }, // 토요일 요청 → 금요일 값
    { regday: "2026-09-11", rows: [row({ day1: "당일 (09/11)", dpr1: "1,290" })] },
    { regday: "2026-09-10", rows: [row({ dpr1: "1,205" })] },
    { regday: "2026-06-01", rows: [row({ day1: "당일 (06/01)", dpr1: "900" })] }, // 60일 밖
    { regday: "2026-09-09", rows: [row({ day1: "당일 (09/09)", dpr1: "-" })] }, // 값 없음 → 제외
  ];
  const s = retailSeries(files, CY);
  assert.deepEqual(s, [{ date: "2026-09-10", price: 1205 }, { date: "2026-09-11", price: 1300 }]);
});

test("buildRetail: 응답 조립(청양 100g → 원/kg, 비교 4종, 신선도)", () => {
  const files = [{ regday: "2026-09-10", rows: [row()] }];
  const r = buildRetail("cheongyang", CY, files, "2026-09-11");
  assert.equal(r.asOf, "2026-09-10");
  assert.equal(r.kindName, "청양고추(100g)");
  assert.equal(r.rankName, "상품");
  assert.equal(r.unit, "100g");
  assert.equal(r.price, 1205);
  assert.equal(r.perKgFactor, 10);
  assert.equal(r.pricePerKg, 12050);
  assert.equal(r.d1, -0.5);
  assert.equal(r.d7, 3.7);
  assert.equal(r.d30, 8.1);
  assert.equal(r.d365, -4.2);
  assert.equal(r.normal, 1238);
  assert.equal(r.normalPct, -2.7);
  assert.deepEqual([r.prevDay, r.prevWeek, r.prevMonth, r.prevYear], [1211, 1162, 1115, 1258]); // 그때 가격(소매 단위)
  assert.equal(r.staleDays, 1);
  assert.deepEqual(r.series, [{ date: "2026-09-10", price: 1205 }]);
  assert.match(r.source, /KAMIS/);
});

test("buildRetail: 개수 단위는 pricePerKg null · 최신 파일에 값 없으면 이전 파일", () => {
  const files = [
    { regday: "2026-09-14", rows: [row({ day1: "당일 (09/14)", dpr1: "-" })] },
    { regday: "2026-09-12", rows: [row({ item_code: "211", kind_code: "02", kind_name: "여름(고랭지)(1포기)", unit: "1포기", day1: "당일 (09/11)", dpr1: "5,633", dpr7: "-" })] },
  ];
  const r = buildRetail("baechu", { cat: "200", item: "211", kinds: ["02"] }, files, "2026-09-14");
  assert.equal(r.asOf, "2026-09-11");
  assert.equal(r.price, 5633);
  assert.equal(r.perKgFactor, null);
  assert.equal(r.pricePerKg, null);
  assert.equal(r.normal, null);
  assert.equal(r.normalPct, null);
  assert.equal(r.staleDays, 3);
  assert.equal(buildRetail("x", CY, [], "2026-09-14"), null);
});
