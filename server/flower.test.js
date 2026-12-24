/* ── aggregateFlowerDay 단위 테스트 (node --test, 의존성 0) ────────────────
   화훼 API 행 → 물량가중 원/속 대표가 + 등급 특/상 접기 로직 고정. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { aggregateFlowerDay, flowerHeadline, representativeFlowerDays } from "./flower.js";

const row = (lvNm, totAmt, totQty) => ({ lvNm, totAmt: String(totAmt), totQty: String(totQty) });

test("물량가중 원/속 대표가 + 특/상 접기(특1+특2 합산·보 제외)", () => {
  const items = [
    row("특1", 10000, 10),  // 특: 1000/속
    row("특2", 6000, 10),   // 특: 600/속 → 특 합산 16000/20 = 800
    row("상1", 4000, 20),   // 상: 200/속
    row("보3", 5000, 10),   // 등급 제외(대표가엔 포함)
  ];
  const out = aggregateFlowerDay(items, { asOf: "2026-07-27", flowerId: "rose", pumName: "장미" });
  // 대표가 = ΣtotAmt/ΣtotQty = 25000/50 = 500
  assert.equal(out.headlinePerBunch, 500);
  assert.equal(out.totalBunch, 50);
  assert.equal(out.gradePrices.length, 2);           // 보3 제외
  const teuk = out.gradePrices.find((g) => g.grade === "특");
  const sang = out.gradePrices.find((g) => g.grade === "상");
  assert.equal(teuk.vwapPerBunch, 800);              // (10000+6000)/20
  assert.equal(teuk.volumeBunch, 20);
  assert.equal(teuk.volumeShare, 40);                // 20/50
  assert.equal(sang.vwapPerBunch, 200);              // 4000/20
});

test("물량·금액 0/음수 행은 무시, 등급 없으면 gradePrices 빈 배열", () => {
  const items = [
    row("특1", 0, 10),      // 금액 0 → 무시
    row("보1", 3000, 10),   // 등급 제외
    { lvNm: "특1", totAmt: "abc", totQty: "5" }, // 파싱 실패 → 금액 0 → 무시
  ];
  const out = aggregateFlowerDay(items, { asOf: "2026-07-27", flowerId: "chrys", pumName: "국화" });
  assert.equal(out.headlinePerBunch, 300);           // 보1만 유효: 3000/10
  assert.deepEqual(out.gradePrices, []);             // 특 유효행 없음
});

test("빈 입력 → headline null", () => {
  const out = aggregateFlowerDay([], { asOf: "2026-07-27", flowerId: "rose" });
  assert.equal(out.headlinePerBunch, null);
  assert.equal(out.totalBunch, 0);
});

/* ── flowerHeadline: 대표가·전일대비 ──────────────────────────────────────
   실제 장미 관측값. 07-28은 310속(평소 16,000~20,000속)뿐인 잔여거래일이라
   대표가로 쓰면 전일대비가 +173%로 폭등한 것처럼 보인다 → 기준에서 제외해야 한다. */
const day = (asOf, headlinePerBunch, totalBunch) => ({ asOf, headlinePerBunch, totalBunch });
const ROSE = [
  day("2026-07-24", 5381, 17486),
  day("2026-07-27", 4938, 20113),
  day("2026-07-28", 1721, 310),   // 잔여거래 — 평소 물량의 1.5%
  day("2026-07-29", 4710, 16132),
];

test("극소물량 잔여거래일은 전일 기준에서 제외한다", () => {
  const out = flowerHeadline(ROSE);
  assert.equal(out.asOf, "2026-07-29");
  assert.equal(out.pricePerBunch, 4710);
  assert.equal(out.changePercent, -4.6); // 4710 vs 4938(07-27), 310속짜리 07-28 건너뜀
  assert.equal(out.dir, "down");
});

test("최신일이 극소물량이면 그 날은 대표가에서도 제외한다", () => {
  const out = flowerHeadline(ROSE.slice(0, 3)); // 07-28(310속)로 끝나는 시계열
  assert.equal(out.asOf, "2026-07-27");
  assert.equal(out.pricePerBunch, 4938);
  assert.equal(out.changePercent, -8.2); // 4938 vs 5381(07-24)
});

test("대표 거래일이 1개뿐이면 changePercent null · dir flat", () => {
  const out = flowerHeadline([day("2026-07-29", 4710, 16132)]);
  assert.equal(out.pricePerBunch, 4710);
  assert.equal(out.changePercent, null);
  assert.equal(out.dir, "flat");
});

test("빈 시계열 → null", () => {
  assert.equal(flowerHeadline([]), null);
});

/* ── flowerHeadline: 전주 대비 ─────────────────────────────────────────────
   홈·목록·관심은 전주 대비 축이라 이게 null이면 화훼가 홈에서 통째로 빠진다
   (screens.jsx가 `d7 != null`로 거른다). 실제로 그래서 안 보였다.
   규칙은 청과(katmarket.js loadGarakHeadline)와 같아야 한다 —
   **7일 전(같은 요일) 이전의 가장 가까운 거래일**. 같은 화면에 두 축이 섞이면 안 된다. */
const ROSE_WEEK = [
  day("2026-08-03", 5926, 14309),
  day("2026-08-05", 8675, 14611),
  day("2026-08-07", 6273, 22109),
  day("2026-08-10", 8004, 20251),
];

test("전주 대비 = 7일 전 같은 요일 기준(월→월). 실관측 장미 값", () => {
  const out = flowerHeadline(ROSE_WEEK);
  assert.equal(out.asOf, "2026-08-10");
  assert.equal(out.weekAgoPricePerBunch, 5926);      // 08-03(월), 08-05·08-07이 아니다
  assert.equal(out.changePercentWeek, 35.1);         // (8004-5926)/5926
  assert.equal(out.dirWeek, "up");
  assert.equal(out.changePercent, 27.6);             // 전일대비는 08-07 기준 — 축이 다르다
});

test("전주 대비: 7일 전 당일이 휴장이면 그 이전 가장 가까운 거래일을 쓴다", () => {
  // 08-03이 없다 → 7일 전 이전에서 가장 가까운 07-31
  const out = flowerHeadline([day("2026-07-31", 4236, 14467), ...ROSE_WEEK.slice(1)]);
  assert.equal(out.weekAgoPricePerBunch, 4236);
  assert.equal(out.changePercentWeek, 89.0);
});

test("전주 대비: 7일치가 없으면 우기지 않고 null(전일대비는 살아있다)", () => {
  const out = flowerHeadline(ROSE_WEEK.slice(2)); // 08-07, 08-10 뿐
  assert.equal(out.changePercentWeek, null);
  assert.equal(out.dirWeek, "flat");
  assert.equal(out.changePercent, 27.6);
});

test("전주 대비도 극소물량 잔여거래일은 기준에서 뺀다 — 1,721원짜리 가짜 급등을 막는다", () => {
  const withThin = [day("2026-08-03", 1721, 200), ...ROSE_WEEK.slice(1)]; // 08-03이 잔여거래(200속)
  const out = flowerHeadline(withThin);
  // 08-03이 빠지면 7일 전 이전에 남는 거래일이 없다(08-05는 08-03보다 뒤).
  // 여기서 1721을 기준 삼으면 +365%가 찍힌다 — 모르면 null이 맞다.
  assert.equal(out.weekAgoPricePerBunch, null);
  assert.equal(out.changePercentWeek, null);
});

test("representativeFlowerDays: 잔여거래일만 걸러내고 순서는 보존한다", () => {
  const out = representativeFlowerDays(ROSE);
  assert.deepEqual(out.map((d) => d.asOf), ["2026-07-24", "2026-07-27", "2026-07-29"]);
});

test("representativeFlowerDays: 판단 근거(물량)가 없는 구 캐시는 버리지 않는다", () => {
  const legacy = [{ asOf: "2026-07-27", headlinePerBunch: 4938 }, ...ROSE];
  const out = representativeFlowerDays(legacy);
  assert.equal(out.length, 4); // 구 캐시 1 + 대표 3, 310속짜리만 제외
});

test("물량이 고르게 적은 시장은 제외하지 않는다(중앙값 상대 기준)", () => {
  // 전 기간 물량이 20~30속대 — 절대 임계값이면 전부 잘려나간다.
  const thin = [day("2026-07-27", 1000, 22), day("2026-07-28", 1100, 25), day("2026-07-29", 1200, 24)];
  const out = flowerHeadline(thin);
  assert.equal(out.asOf, "2026-07-29");
  assert.equal(out.changePercent, 9.1); // 1200 vs 1100
});
