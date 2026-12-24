/* ── loadKatMarketSummary 단위 테스트 (node --test, 의존성 0) ──────────────
   임시 캐시 디렉터리에 시장별·일자별 픽스처를 심어 집계 로직을 고정한다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { loadGarakHeadline, loadKatMarketSummary, loadSeasonNormal } from "./katmarket.js";

function fixture(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  for (const [rel, obj] of Object.entries(files)) {
    const fp = path.join(root, ".cache", "katmarket", rel);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, JSON.stringify(obj));
  }
  return root;
}
const scr = (asOf, vwap, kg) => ({ asOf, tradeCount: 10, gradePrices: [{ grade: "전체", vwapPerKg: vwap, volumeKg: kg, volumeShare: 100 }], source: "at.agromarket 상장경매 (web·경락 평균가·경매+정가수의)" });

test("시장별 마지막 거래일 스냅샷 + 물량가중 평균 대비 등락 + hi/lo", () => {
  const root = fixture({
    "tomato/110001/2026-07-20.json": scr("2026-07-20", 1000, 100),
    "tomato/110001/2026-07-22.json": scr("2026-07-22", 1200, 100),
    "tomato/220001/2026-07-21.json": scr("2026-07-21", 800, 100),
  });
  const out = loadKatMarketSummary("tomato", { root });
  assert.equal(out.markets.length, 2);
  const garak = out.markets.find((m) => m.code === "110001");
  const daegu = out.markets.find((m) => m.code === "220001");
  assert.equal(garak.price, 1200);
  assert.equal(garak.tradeCount, 10);
  assert.equal(garak.asOf, "2026-07-22");
  assert.equal(daegu.price, 800);
  assert.equal(garak.chg, 20);
  assert.equal(daegu.chg, -20);
  assert.equal(garak.dir, "up");
  assert.equal(garak.hi, true);
  assert.equal(daegu.lo, true);
  assert.equal(out.asOf, "2026-07-22");
});

test("시계열은 시장별 전 거래일 오름차순 {d,v,q}", () => {
  const root = fixture({
    "tomato/110001/2026-07-22.json": scr("2026-07-22", 1200, 90),
    "tomato/110001/2026-07-20.json": scr("2026-07-20", 1000, 80),
  });
  const out = loadKatMarketSummary("tomato", { root });
  assert.deepEqual(out.series["110001"], [
    { d: "2026-07-20", v: 1000, q: 80 },
    { d: "2026-07-22", v: 1200, q: 90 },
  ]);
});

test("공식 API(katOrigin) 파일은 전등급 물량가중가로 접어 스크래퍼 자료에 이어 붙인다", () => {
  const root = fixture({
    "tomato/110008/2026-07-21.json": scr("2026-07-21", 900, 40),
    // 특 1000원 80kg + 상 500원 20kg → 900원 100kg (첫 등급만 읽으면 1000원이 된다)
    "tomato/110008/2026-07-22.json": koriMkt("2026-07-22", [
      { grade: "특", vwapPerKg: 1000, volumeKg: 80 }, { grade: "상", vwapPerKg: 500, volumeKg: 20 },
    ]),
  });
  const out = loadKatMarketSummary("tomato", { root });
  assert.equal(out.markets[0].asOf, "2026-07-22");
  assert.deepEqual(out.series["110008"], [{ d: "2026-07-21", v: 900, q: 40 }, { d: "2026-07-22", v: 900, q: 100 }]);
});

test("출처를 모르는 파일과 거래 없는 날은 건너뛴다", () => {
  const root = fixture({
    "tomato/110001/2026-07-21.json": { ...scr("2026-07-21", 9999, 50), source: "기타" },
    "tomato/110001/2026-07-22.json": koriMkt("2026-07-22", []),
  });
  assert.equal(loadKatMarketSummary("tomato", { root }).markets.length, 0);
});

test("데이터 없는 품목은 빈 결과", () => {
  const root = fixture({});
  const out = loadKatMarketSummary("tomato", { root });
  assert.deepEqual(out.markets, []);
  assert.deepEqual(out.series, {});
  assert.equal(out.asOf, null);
});

test("가락 대표가 + 전일대비(마지막 vs 직전 거래일)", () => {
  const root = fixture({
    "tomato/110001/2026-07-20.json": scr("2026-07-20", 1000, 80),
    "tomato/110001/2026-07-21.json": scr("2026-07-21", 1100, 90),
    "tomato/220001/2026-07-21.json": scr("2026-07-21", 800, 50),
  });
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.pricePerKg, 1100);
  assert.equal(out.prevPricePerKg, 1000);
  assert.equal(out.changePercent, 10);
  assert.equal(out.dir, "up");
  assert.equal(out.asOf, "2026-07-21");
  assert.equal(out.unit, "kg");
  assert.equal(out.series.length, 2);
});

test("가락 거래일 1개면 changePercent null·dir flat", () => {
  const root = fixture({ "tomato/110001/2026-07-21.json": scr("2026-07-21", 1100, 90) });
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.pricePerKg, 1100);
  assert.equal(out.prevPricePerKg, null);
  assert.equal(out.changePercent, null);
  assert.equal(out.dir, "flat");
});

test("가락 데이터 없으면 null", () => {
  const root = fixture({ "tomato/220001/2026-07-21.json": scr("2026-07-21", 800, 50) });
  assert.equal(loadGarakHeadline("tomato", { root }), null);
});

// ── board2 대표가 = katOrigin 전등급 물량가중 vwap (가락 우선·강서 폴백) ──
const kori = (asOf, grades) => ({ asOf, tradeCount: 50, gradePrices: grades, source: "aT 공영도매시장 경매원천정보 (katOrigin·가락)" });
const koriMkt = (asOf, grades) => ({ asOf, tradeCount: 50, gradePrices: grades, source: "aT 공영도매시장 경매원천정보 (katOrigin·시장별)" });
function putFile(root, rel, obj) {
  const fp = path.join(root, rel);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, JSON.stringify(obj));
}

test("board2: 가락 katorigin 전등급 물량가중 vwap을 대표가로", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  // 특 1000원 80kg + 상 500원 20kg → (1000*80+500*20)/100 = 900
  putFile(root, ".cache/katorigin/tomato/2026-07-23.json", kori("2026-07-23", [
    { grade: "특", vwapPerKg: 900, volumeKg: 80 }, { grade: "상", vwapPerKg: 450, volumeKg: 20 },
  ]));
  putFile(root, ".cache/katorigin/tomato/2026-07-24.json", kori("2026-07-24", [
    { grade: "특", vwapPerKg: 1000, volumeKg: 80 }, { grade: "상", vwapPerKg: 500, volumeKg: 20 },
  ]));
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.pricePerKg, 900);        // 마지막날(07-24) 전등급 vwap
  assert.equal(out.prevPricePerKg, 810);    // 전날(07-23): (900*80+450*20)/100 = 810
  assert.equal(out.changePercent, 11.1);    // (900-810)/810*100
  assert.equal(out.asOf, "2026-07-24");
  assert.equal(out.market, "110001");
  assert.equal(out.marketName, "가락시장");
});

test("board2: 가락 결측 최신일이면 강서(110008)로 폴백", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  putFile(root, ".cache/katorigin/tomato/2026-07-22.json", kori("2026-07-22", [{ grade: "특", vwapPerKg: 800, volumeKg: 100 }]));
  putFile(root, ".cache/katmarket/tomato/110008/2026-07-24.json", koriMkt("2026-07-24", [{ grade: "특", vwapPerKg: 1200, volumeKg: 100 }]));
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.pricePerKg, 1200);
  assert.equal(out.asOf, "2026-07-24");
  assert.equal(out.market, "110008");
  assert.equal(out.marketName, "강서시장");
});

/* ── maxDays: 최신 N일만 읽기 ────────────────────────────────────────────
   board2는 37품목 전부를 훑는데 품목당 캐시가 1,300일치다. 전량 파싱하면 요청마다
   약 48,000개 JSON을 읽어 9초가 걸렸다(백필로 파일이 늘수록 악화). 실제로 쓰는 건
   마지막 2거래일뿐이므로 최신부터 필요한 만큼만 읽는다. */
test("maxDays: 최신 N거래일만 읽는다", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  for (const [d, v] of [["2026-07-20", 100], ["2026-07-21", 200], ["2026-07-22", 300], ["2026-07-23", 400], ["2026-07-24", 500]]) {
    putFile(root, `.cache/katorigin/tomato/${d}.json`, kori(d, [{ grade: "특", vwapPerKg: v, volumeKg: 100 }]));
  }
  const out = loadGarakHeadline("tomato", { root, maxDays: 2 });
  assert.equal(out.series.length, 2);       // 5일치가 있어도 2일만 읽음
  assert.equal(out.pricePerKg, 500);        // 최신
  assert.equal(out.prevPricePerKg, 400);    // 직전
  assert.equal(out.changePercent, 25);
  assert.equal(out.asOf, "2026-07-24");
});

test("maxDays: 무거래일은 건너뛰고 '거래 있는' N일을 채운다", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  putFile(root, ".cache/katorigin/tomato/2026-07-20.json", kori("2026-07-20", [{ grade: "특", vwapPerKg: 100, volumeKg: 100 }]));
  putFile(root, ".cache/katorigin/tomato/2026-07-21.json", kori("2026-07-21", []));  // 무거래
  putFile(root, ".cache/katorigin/tomato/2026-07-22.json", kori("2026-07-22", []));  // 무거래
  putFile(root, ".cache/katorigin/tomato/2026-07-23.json", kori("2026-07-23", [{ grade: "특", vwapPerKg: 200, volumeKg: 100 }]));
  const out = loadGarakHeadline("tomato", { root, maxDays: 2 });
  assert.equal(out.pricePerKg, 200);
  assert.equal(out.prevPricePerKg, 100);    // 무거래 2일을 건너뛰고 07-20을 찾아냄
  assert.equal(out.changePercent, 100);
});

test("maxDays 미지정이면 전 구간(기존 동작 유지)", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  for (const [d, v] of [["2026-07-22", 300], ["2026-07-23", 400], ["2026-07-24", 500]]) {
    putFile(root, `.cache/katorigin/tomato/${d}.json`, kori(d, [{ grade: "특", vwapPerKg: v, volumeKg: 100 }]));
  }
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.series.length, 3);
});

test("board2: katorigin이 스크래퍼보다 우선", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "km-"));
  putFile(root, ".cache/katorigin/tomato/2026-07-24.json", kori("2026-07-24", [{ grade: "특", vwapPerKg: 1000, volumeKg: 100 }]));
  putFile(root, ".cache/katmarket/tomato/110001/2026-07-24.json", scr("2026-07-24", 7777, 100)); // 스크래퍼(안전망)
  const out = loadGarakHeadline("tomato", { root });
  assert.equal(out.pricePerKg, 1000);       // 스크래퍼 7777 아님
  assert.equal(out.market, "110001");
});

// katOrigin(경매원천) 캐시 픽스처 — loadGarakHeadline/loadSeasonNormal용
function originFixture(cropId, rows) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ko-"));
  for (const [date, vwap, kg] of rows) {
    const fp = path.join(root, ".cache", "katorigin", cropId, `${date}.json`);
    fs.mkdirSync(path.dirname(fp), { recursive: true });
    fs.writeFileSync(fp, JSON.stringify({
      asOf: date, source: "aT 경매원천정보(katOrigin)",
      gradePrices: [{ grade: "상", vwapPerKg: vwap, volumeKg: kg ?? 100 }],
    }));
  }
  return root;
}

test("헤드라인에 전주 대비가 실린다 — 7일 전 이전의 가장 가까운 거래일 기준", () => {
  const root = originFixture("tomato", [
    ["2026-07-14", 1000], ["2026-07-15", 1100], ["2026-07-20", 1300],
    ["2026-07-21", 1400], ["2026-07-22", 1200],
  ]);
  const h = loadGarakHeadline("tomato", { root, maxDays: 10 });
  assert.equal(h.asOf, "2026-07-22");
  assert.equal(h.changePercent, -14.3);                 // 전날(1400) 대비
  assert.equal(h.changePercentWeek, 9.1);               // 7/15(1100) 대비 — 딱 7일 전, 7/14보다 가깝다
  assert.equal(h.dirWeek, "up");
});

test("전주 대비: 7일 전 데이터가 없으면 null(0으로 채우지 않는다)", () => {
  const root = originFixture("tomato", [["2026-07-21", 1400], ["2026-07-22", 1200]]);
  const h = loadGarakHeadline("tomato", { root, maxDays: 10 });
  assert.equal(h.changePercent, -14.3);
  assert.equal(h.changePercentWeek, null);
  assert.equal(h.dirWeek, "flat");
});

test("동기평년: 같은 시기 과거 연도만 물량가중 평균(올해는 안 섞는다)", () => {
  const root = originFixture("tomato", [
    ["2024-07-20", 1000, 100], ["2025-07-21", 2000, 100],
    ["2026-07-22", 9999, 100], // 올해 — 평년에 들어가면 안 된다
  ]);
  const n = loadSeasonNormal("tomato", "2026-07-22", { root });
  assert.equal(n.perKg, 1500);
  assert.equal(n.years, 2);
});

test("동기평년: 과거 2개년 미만이면 만들지 않는다", () => {
  const root = originFixture("tomato", [["2025-07-21", 2000], ["2026-07-22", 1000]]);
  assert.equal(loadSeasonNormal("tomato", "2026-07-22", { root }), null);
});

test("동기평년: ±7일 창 밖 과거 데이터는 안 쓴다(계절이 다르다)", () => {
  const root = originFixture("tomato", [
    ["2024-03-20", 1000], ["2025-03-21", 2000], ["2026-07-22", 1000],
  ]);
  assert.equal(loadSeasonNormal("tomato", "2026-07-22", { root }), null);
});
