/* ── 가격 달력 셀 생성 단위 테스트 (node --test, 의존성 0) ─────────────────
   실행: npm test. 규칙 근거는 price-calendar.js 머리말(측정 2026-09-18). */
import test from "node:test";
import assert from "node:assert/strict";
import { buildMonthCells, classify, demoInput, fromGradeBars, shiftMonth, sameMonthLastYear, tradingWeekdays, ymOf } from "./price-calendar.js";
import { holidaysOf } from "./holidays.js";

test("classify 5단계 경계", () => {
  assert.equal(classify(84, 100), "vlow");
  assert.equal(classify(90, 100), "low");
  assert.equal(classify(100, 100), "mid");
  assert.equal(classify(110, 100), "high");
  assert.equal(classify(116, 100), "vhigh");
});

test("월~금만, 주말 셀 없음, 1일 요일에 맞춘 leading", () => {
  const { leading, cells } = buildMonthCells(demoInput());
  assert.equal(leading, 1); // 2026-09-01 화요일 → 월요일 한 칸 비움
  assert.equal(cells.length, 22); // 9월 평일 수
  assert.ok(cells.every((c) => c.weekday >= 1 && c.weekday <= 5));
});

test("데모: 기준일까지 actual, 이후 future, 추석 holiday, 고점·저점", () => {
  const { cells, summary } = buildMonthCells(demoInput());
  const by = Object.fromEntries(cells.map((c) => [c.day, c]));
  assert.equal(by[10].kind, "actual");
  assert.equal(by[10].isToday, true);
  assert.equal(by[10].isMax, true);
  assert.equal(by[4].isMin, true);
  assert.equal(by[11].kind, "future");
  assert.equal(by[25].kind, "holiday");
  assert.equal(summary.tradingDays, 8);
  assert.equal(summary.isCurrentMonth, true);
  assert.equal(by[10].vsAvgPct, Math.round((31670 / summary.avg - 1) * 100));
  // 미래 칸엔 값이 없다 — '예상'을 넣지 않는다
  assert.ok(cells.filter((c) => c.isFuture).every((c) => c.value == null));
});

test("기준일(asOf)이 어제면 '오늘' 표시가 없고, 기준일 다음 평일은 future(결측 아님)", () => {
  const inp = { ...demoInput(), today: "2026-09-11" };
  const { cells } = buildMonthCells(inp);
  const by = Object.fromEntries(cells.map((c) => [c.day, c]));
  assert.equal(by[10].isToday, false);
  assert.equal(by[11].kind, "future"); // 아직 공표 전인 날을 '거래 없음'으로 찍지 않는다
  assert.equal(by[11].isToday, true); // '오늘' 표시는 값 없는 미래 칸에도 붙는다
});

test("과거 평일에 자료가 없으면 missing, 주말 실거래 행은 버리고 개수만 보고", () => {
  const inp = demoInput();
  inp.actual = inp.actual.filter((r) => r.d !== "2026-09-03");
  inp.actual.push({ d: "2026-09-05", v: 1, q: 1 }); // 토요일
  const { cells, summary } = buildMonthCells(inp);
  assert.equal(cells.find((c) => c.day === 3).kind, "missing");
  assert.equal(summary.weekendDropped, 1);
  assert.ok(!cells.some((c) => c.day === 5));
});

test("1일이 주말이면 leading 0", () => {
  const { leading, cells } = buildMonthCells({ year: 2026, month: 8, asOf: "2026-08-31", actual: [] }); // 2026-08-01 토
  assert.equal(leading, 0);
  assert.equal(cells[0].day, 3);
});

test("공휴일에 실거래가 있으면 거래일로 본다(actual 우선)", () => {
  const inp = demoInput();
  inp.asOf = "2026-09-25";
  inp.actual.push({ d: "2026-09-24", v: 30000, q: 20 });
  const by = Object.fromEntries(buildMonthCells(inp).cells.map((c) => [c.day, c]));
  assert.equal(by[24].kind, "actual");
  assert.equal(by[25].kind, "holiday");
});

test("월 이동 헬퍼", () => {
  assert.deepEqual(shiftMonth({ y: 2026, m: 1 }, -1), { y: 2025, m: 12 });
  assert.deepEqual(shiftMonth({ y: 2026, m: 12 }, 1), { y: 2027, m: 1 });
  assert.deepEqual(sameMonthLastYear({ y: 2026, m: 9 }), { y: 2025, m: 9 });
  assert.deepEqual(ymOf("2026-09-17"), { y: 2026, m: 9 });
});

test("fromGradeBars: 원/kg×상자kg, 톤 단위, 극소물량 날 제외(헤더·차트와 같은 규칙)", () => {
  const bars = [];
  for (let i = 1; i <= 12; i++) bars.push({ date: `2026-09-${String(i).padStart(2, "0")}`, vwapPerKg: 3000 + i, volumeKg: 200000 });
  bars.push({ date: "2026-09-14", vwapPerKg: 40000, volumeKg: 840 }); // 배추 840kg 사례
  const out = fromGradeBars(bars, 10);
  assert.equal(out[0].v, 30010);
  assert.equal(out[0].q, 200);
  assert.ok(!out.some((r) => r.d === "2026-09-14"));
  // 화훼: volumeKg 슬롯이 '속' 수 → count 옵션이면 톤 환산 없음
  assert.equal(fromGradeBars([{ date: "2026-09-16", vwapPerKg: 14301, volumeKg: 7688 }], 1, { count: true })[0].q, 7688);
});

test("공휴일 표: 2026 추석·설날, 주말 중복 무관, 고정 공휴일", () => {
  const h = holidaysOf(2026);
  assert.equal(h["2026-09-25"], "추석");
  assert.equal(h["2026-02-17"], "설날");
  assert.equal(h["2026-10-09"], "한글날");
  assert.equal(holidaysOf(2031)["2031-01-01"], "신정"); // 표 밖 연도는 고정 공휴일만
});

test("경매 요일을 자료에서 읽는다: 월·수·금만 거래(화훼)면 화·목은 off, 청과처럼 월~금이면 전부", () => {
  const mwf = [];
  for (let i = 0; i < 400; i++) {
    const d = new Date(Date.UTC(2025, 8, 1) + i * 864e5); const w = d.getUTCDay();
    if (w === 1 || w === 3 || w === 5) mwf.push({ d: d.toISOString().slice(0, 10), v: 5000, q: 1 });
  }
  const on = tradingWeekdays(mwf);
  assert.deepEqual([...on].sort(), [1, 3, 5]);
  const asOf = mwf.at(-1).d;
  const { cells } = buildMonthCells({ year: +asOf.slice(0, 4), month: +asOf.slice(5, 7), asOf, actual: mwf, weekdaysOn: on });
  assert.ok(cells.filter((c) => c.weekday === 2 || c.weekday === 4).every((c) => c.kind === "off"));
  assert.ok(!cells.some((c) => c.kind === "missing"));
  assert.deepEqual([...tradingWeekdays(demoInput().actual)].sort(), [1, 2, 3, 4, 5]); // 20일 미만 → 전부
});
