import test from "node:test";
import assert from "node:assert/strict";
import { MAX_BARS, RANGES, aggregateBars, bucketKey, buildRangeBars, dropThinDays, linkBodies, pickUnit, seasonalNormalMap, sliceRange, volumeSeries } from "./candle-bars.js";

// 연속 날짜 n개짜리 포인트 — 범위·단위 선택 테스트용
const days = (n, from = "2021-01-01") => Array.from({ length: n }, (_, i) => ({ date: new Date(Date.parse(from) + i * 86400000).toISOString().slice(0, 10) }));

test("linkBodies: 몸통 시작값은 직전 봉의 평균가", () => {
  const bars = linkBodies([
    { time: "2026-07-27", close: 2409, high: 4000, low: 1048 },
    { time: "2026-07-28", close: 2206, high: 4835, low: 350 },
  ]);
  assert.equal(bars[1].open, 2409);
  assert.equal(bars[1].close, 2206); // 2,409 → 2,206 하락 = 파랑
});

test("linkBodies: 첫 봉은 직전이 없어 시작=끝(보합 회색)", () => {
  const bars = linkBodies([{ time: "2026-07-27", close: 2409, high: 4000, low: 1048 }]);
  assert.equal(bars[0].open, 2409);
});

test("linkBodies: 직전 평균이 그날 낙찰 범위 밖이면 꼬리를 넓혀 몸통을 감싼다", () => {
  // 전날 평균 5,000인데 오늘은 최고 4,000까지밖에 안 갔다 → high가 몸통을 못 담으면 봉이 깨진다.
  const bars = linkBodies([
    { time: "2026-07-27", close: 5000, high: 5200, low: 4800 },
    { time: "2026-07-28", close: 3000, high: 4000, low: 2500 },
  ]);
  assert.equal(bars[1].high, 5000);
  assert.equal(bars[1].low, 2500);
});

test("linkBodies: 고/저 없는 소스(화훼 일봉)는 꼬리 없이 몸통만 — NaN을 흘리지 않는다", () => {
  const bars = linkBodies([
    { time: "2026-07-27", close: 1200, high: undefined, low: undefined },
    { time: "2026-07-28", close: 900, high: NaN, low: NaN },
  ]);
  assert.deepEqual([bars[1].open, bars[1].high, bars[1].low], [1200, 1200, 900]);
  assert.ok(bars.every((b) => Number.isFinite(b.high) && Number.isFinite(b.low)));
});

test("aggregateBars: 고/저 없는 소스도 -Infinity가 아니라 몸통 범위로 떨어진다", () => {
  const { bars } = aggregateBars([{ date: "2026-07-10", vw: 1000, v: 5 }], "month", 1, null, 1);
  assert.deepEqual([bars[0].high, bars[0].low], [1000, 1000]);
});

test("linkBodies: 원본 배열을 건드리지 않는다", () => {
  const src = [{ time: "a", close: 100, high: 100, low: 100 }, { time: "b", close: 200, high: 200, low: 200 }];
  linkBodies(src);
  assert.equal(src[1].open, undefined);
});

test("bucketKey: 주는 epoch주 정수, 나머지는 연/월 문자열", () => {
  assert.equal(bucketKey("2026-07-27", "week"), bucketKey("2026-07-28", "week"));
  // epoch 기준이라 한 칸이 목→수로 끊긴다(1970-01-01이 목요일). 요일·타임존 영향은 없다.
  assert.equal(bucketKey("2026-07-23", "week"), bucketKey("2026-07-27", "week"));
  assert.notEqual(bucketKey("2026-07-22", "week"), bucketKey("2026-07-23", "week"));
  assert.equal(bucketKey("2026-07-28", "month"), "2026-07");
  assert.equal(bucketKey("2026-07-28", "quarter"), "2026-Q2");
  assert.equal(bucketKey("2026-07-28", "half"), "2026-H1");
  assert.equal(bucketKey("2026-07-28", "year"), "2026");
});

test("aggregateBars: 한 칸의 값은 그 기간 거래량가중 평균(마지막 날 값이 아니다)", () => {
  // 같은 달 3일: 1,000원 100kg / 2,000원 100kg / 5,000원 1kg.
  // 마지막 날 값(5,000)을 쓰면 1kg 거래가 한 달을 대표해버린다.
  const pts = [
    { date: "2026-07-01", vw: 1000, h: 1100, l: 900, v: 100 },
    { date: "2026-07-02", vw: 2000, h: 2100, l: 1900, v: 100 },
    { date: "2026-07-03", vw: 5000, h: 5000, l: 5000, v: 1 },
  ];
  const { bars } = aggregateBars(pts, "month", 1, null, 1);
  assert.equal(bars.length, 1);
  assert.equal(bars[0].close, Math.round((1000 * 100 + 2000 * 100 + 5000 * 1) / 201));
  assert.equal(bars[0].high, 5000); // 꼬리는 기간 중 실제 최고/최저
  assert.equal(bars[0].low, 900);
  assert.equal(bars[0].vol, 201);
  assert.equal(bars[0].time, "2026-07-03"); // x축 위치는 그 칸의 마지막 거래일
});

test("aggregateBars: 거래량이 없으면 단순평균으로 떨어진다", () => {
  const pts = [
    { date: "2026-07-01", vw: 1000, h: 1000, l: 1000 },
    { date: "2026-07-02", vw: 2000, h: 2000, l: 2000 },
  ];
  const { bars } = aggregateBars(pts, "month", 1, null, 1);
  assert.equal(bars[0].close, 1500);
  assert.equal(bars[0].vol, undefined);
});

test("aggregateBars: 칸 사이도 몸통이 이어진다 — 이번 칸 시작 = 지난 칸 평균", () => {
  const pts = [
    { date: "2026-06-10", vw: 1000, h: 1000, l: 1000, v: 10 },
    { date: "2026-07-10", vw: 3000, h: 3200, l: 2800, v: 10 },
  ];
  const { bars } = aggregateBars(pts, "month", 1, null, 1);
  assert.equal(bars[1].open, 1000);
  assert.equal(bars[1].close, 3000);
});

test("aggregateBars: scale은 몸통·꼬리에 함께 걸린다(원/kg → 도매 상자)", () => {
  const pts = [{ date: "2026-07-10", vw: 1000, h: 1200, l: 800, v: 5 }];
  const { bars } = aggregateBars(pts, "month", 10, null, 1);
  assert.deepEqual([bars[0].open, bars[0].close, bars[0].high, bars[0].low], [10000, 10000, 12000, 8000]);
});

test("aggregateBars: 평년선은 같은 칸의 평균, 2점 미만이면 null", () => {
  const pts = [
    { date: "2026-06-10", vw: 1000, h: 1000, l: 1000, v: 1 },
    { date: "2026-07-10", vw: 2000, h: 2000, l: 2000, v: 1 },
  ];
  const nm = new Map([["2026-06-10", 900], ["2026-07-10", 1800]]);
  const { normalLine } = aggregateBars(pts, "month", 1, nm, 2);
  assert.deepEqual(normalLine, [{ time: "2026-06-10", value: 1800 }, { time: "2026-07-10", value: 3600 }]);
  assert.equal(aggregateBars(pts.slice(0, 1), "month", 1, nm, 1).normalLine, null);
});

test("bucketKey: day는 그 날짜 자체가 키 — 일봉도 aggregateBars를 그대로 탄다", () => {
  assert.equal(bucketKey("2026-07-28", "day"), "2026-07-28");
  assert.notEqual(bucketKey("2026-07-27", "day"), bucketKey("2026-07-28", "day"));
});

test("sliceRange: 마지막 거래일 기준으로 자른다(오늘 기준이 아니다)", () => {
  // 수집이 밀려 데이터가 2026-07-10에서 끊겨 있어도 '5일' 탭이 비면 안 된다.
  const pts = ["2026-07-01", "2026-07-06", "2026-07-07", "2026-07-08", "2026-07-10"].map((date) => ({ date }));
  assert.deepEqual(sliceRange(pts, 7).map((p) => p.date), ["2026-07-06", "2026-07-07", "2026-07-08", "2026-07-10"]);
  assert.equal(sliceRange(pts, 1).length, 1);
});

test("sliceRange: 빈 입력·비배열은 빈 배열", () => {
  assert.deepEqual(sliceRange([], 7), []);
  assert.deepEqual(sliceRange(null, 7), []);
});

test("pickUnit: 칸이 120 이하가 되는 첫 단위를 고른다", () => {
  assert.equal(pickUnit(days(5)), "day");       // 5일 탭
  assert.equal(pickUnit(days(22)), "day");      // 1개월 탭
  assert.equal(pickUnit(days(125)), "week");    // 6개월 탭 — 일봉이면 120 초과
  assert.equal(pickUnit(days(250)), "week");    // 1년 탭
  assert.equal(pickUnit(days(1262)), "month");  // 5년 탭 — 주봉도 261칸이라 초과
});

test("pickUnit: 경계값 120은 일봉을 유지한다", () => {
  assert.equal(MAX_BARS, 120);
  assert.equal(pickUnit(days(120)), "day");
  assert.equal(pickUnit(days(121)), "week");
});

test("pickUnit: 데이터가 짧은 품목의 5년 탭도 빈 화면이 안 된다", () => {
  // 1년치만 있는 품목: 일봉 250칸(초과) → 주봉 53칸으로 내려앉는다.
  assert.equal(pickUnit(days(250, "2025-07-29")), "week");
});

test("RANGES: 탭 5개 · 라벨과 범위가 고정", () => {
  assert.deepEqual(RANGES.map((r) => r.label), ["5일", "1개월", "6개월", "1년", "5년"]);
  assert.deepEqual(RANGES.map((r) => r.days), [7, 31, 183, 366, 1827]);
});

test("buildRangeBars: 데이터를 자르지 않는다 — 창만 좁힌다(이동평균 lookback·줌아웃용)", () => {
  const pts = days(400).map((p, i) => ({ ...p, vw: 1000 + i, h: 1000 + i, l: 1000 + i, v: 1 }));
  const r = buildRangeBars(pts, 1); // 1개월
  assert.equal(r.unit, "day");
  assert.equal(r.bars.length, 400); // 전체가 들어간다
  assert.equal(r.visible, 31);      // 처음 보이는 칸만 한 달치
  assert.ok(r.bars.length > r.visible, "창 앞쪽에 MA가 쓸 과거가 남아 있어야 한다");
});

test("buildRangeBars: 한 칸 크기는 '보이는 창' 기준으로 고른다", () => {
  const pts = days(400).map((p, i) => ({ ...p, vw: 1000 + i, h: 1000 + i, l: 1000 + i, v: 1 }));
  assert.equal(buildRangeBars(pts, 1).unit, "day");    // 31칸 → 일봉
  assert.equal(buildRangeBars(pts, 4).unit, "week");   // 400칸 → 120 초과 → 주봉
});

test("buildRangeBars: 20일선이 그려질 만큼 봉이 들어간다", () => {
  const pts = days(400).map((p, i) => ({ ...p, vw: 1000 + i, h: 1000 + i, l: 1000 + i, v: 1 }));
  const r = buildRangeBars(pts, 0); // 5일 — 가장 짧은 탭
  assert.equal(r.visible, 7);
  assert.ok(r.bars.length > 20, "가장 짧은 탭에서도 20일선 계산에 쓸 봉이 충분해야 한다");
});

test("buildRangeBars: 창 안 거래일이 2개 미만이면 빈 결과(안내 문구용)", () => {
  const pts = [{ date: "2026-07-28", vw: 1000, h: 1000, l: 1000, v: 1 }];
  assert.deepEqual(buildRangeBars(pts, 0), { bars: [], unit: "day", visible: 0, normalLine: null });
  assert.deepEqual(buildRangeBars([], 0).bars, []);
});

test("buildRangeBars: scale·평년선을 그대로 통과시킨다", () => {
  const pts = days(40).map((p, i) => ({ ...p, vw: 100, h: 100, l: 100, v: 1 }));
  const nm = new Map(pts.map((p) => [p.date, 90]));
  const r = buildRangeBars(pts, 1, 10, nm, 10);
  assert.equal(r.bars.at(-1).close, 1000);
  assert.equal(r.normalLine.at(-1).value, 900);
});

test("seasonalNormalMap: 같은 시기 과거 연도 평균을 날짜별로 만든다", () => {
  const pts = [
    { date: "2024-07-10", vw: 1000 }, { date: "2024-07-11", vw: 2000 },
    { date: "2025-07-10", vw: 9999 },
  ];
  const { normalMap } = seasonalNormalMap(pts, { minYears: 1 });
  assert.equal(normalMap.get("2025-07-10"), 1500); // 2024년 ±7일 안의 1000·2000 평균
  assert.equal(normalMap.has("2024-07-10"), false); // 첫 해는 참고할 과거가 없다
});

test("seasonalNormalMap: 미래 연도는 절대 섞지 않는다(그 시점에 몰랐을 값)", () => {
  const pts = [
    { date: "2024-07-10", vw: 1000 },
    { date: "2025-07-10", vw: 2000 },
    { date: "2026-07-10", vw: 3000 },
  ];
  const { normalMap } = seasonalNormalMap(pts, { minYears: 1 });
  assert.equal(normalMap.get("2025-07-10"), 1000);        // 2024만
  assert.equal(normalMap.get("2026-07-10"), 1500);        // 2024·2025 평균
});

test("seasonalNormalMap: 과거 연도가 minYears 미만이면 평년을 만들지 않는다", () => {
  const pts = [{ date: "2024-07-10", vw: 1000 }, { date: "2025-07-10", vw: 2000 }];
  const { normalMap } = seasonalNormalMap(pts); // 기본 minYears=2
  assert.equal(normalMap.size, 0, "1개년만으로 '평년'이라 부르면 안 된다");
});

test("seasonalNormalMap: 거래일이 어긋나도 ±창 안 이웃 날짜로 메운다", () => {
  // 작년 7/10엔 거래가 없고 7/13에만 있었다 — 그래도 평년이 나와야 한다.
  const pts = [{ date: "2024-07-13", vw: 1000 }, { date: "2025-07-10", vw: 2000 }];
  const { normalMap } = seasonalNormalMap(pts, { minYears: 1 });
  assert.equal(normalMap.get("2025-07-10"), 1000);
  // 창 밖(30일 차이)이면 안 잡힌다
  const far = seasonalNormalMap([{ date: "2024-06-10", vw: 1000 }, { date: "2025-07-10", vw: 2000 }], { minYears: 1 });
  assert.equal(far.normalMap.size, 0);
});

test("seasonalNormalMap: years는 마지막 날짜가 참고한 과거 연도 수", () => {
  const pts = [
    { date: "2023-07-10", vw: 1 }, { date: "2024-07-10", vw: 2 },
    { date: "2025-07-10", vw: 3 }, { date: "2026-07-10", vw: 4 },
  ];
  assert.equal(seasonalNormalMap(pts, { minYears: 1 }).years, 3);
});

test("seasonalNormalMap: 빈 입력은 빈 맵", () => {
  assert.equal(seasonalNormalMap([]).normalMap.size, 0);
  assert.equal(seasonalNormalMap(null).years, 0);
});

test("dropThinDays: 극소물량 날은 봉에서 뺀다(가짜 급등 방지)", () => {
  // 배추 2026-02-24 실제 사례: 840kg 거래가 vwap 12,351원(중앙값의 15배)을 만들었다.
  const pts = [
    { date: "2026-02-20", vw: 800, v: 400000 },
    { date: "2026-02-24", vw: 12351, v: 840 },
    { date: "2026-02-25", vw: 830, v: 380000 },
  ];
  assert.deepEqual(dropThinDays(pts).map((p) => p.date), ["2026-02-20", "2026-02-25"]);
});

test("dropThinDays: 원래 물량이 고르게 적은 시장은 잘려나가지 않는다", () => {
  // 절대 임계값이 아니라 '중앙값 상대'라, 소규모 품목 전체가 사라지지 않는다.
  const pts = [1000, 900, 1100, 950].map((v, i) => ({ date: `2026-07-0${i + 1}`, vw: 500, v }));
  assert.equal(dropThinDays(pts).length, 4);
});

test("dropThinDays: 물량 정보가 없으면 그대로 둔다(임의로 버리지 않는다)", () => {
  const pts = [{ date: "2026-07-01", vw: 500 }, { date: "2026-07-02", vw: 600 }];
  assert.equal(dropThinDays(pts).length, 2);
  assert.deepEqual(dropThinDays([]), []);
  assert.deepEqual(dropThinDays(null), []);
});

test("dropThinDays: 남는 게 2개 미만이면 거르지 않는다(차트를 통째로 비우지 않는다)", () => {
  const pts = [{ date: "2026-07-01", vw: 500, v: 100000 }, { date: "2026-07-02", vw: 900, v: 1 }];
  assert.equal(dropThinDays(pts).length, 2);
});

// ── volumeSeries(거래량 히스토그램) ────────────────────────────────────
const vbars = (vols) => vols.map((v, i) => ({ time: `2026-07-${String(i + 1).padStart(2, "0")}`, close: 1000, vol: v }));

test("volumeSeries: 봉마다 {time, value, dir} — 색은 팔레트를 아는 쪽이 dir로 정한다", () => {
  const bars = vbars([100, 200, 300]);
  const { show, data } = volumeSeries(bars, ["flat", "up", "down"]);
  assert.equal(show, true);
  assert.deepEqual(data, [
    { time: "2026-07-01", value: 100, dir: "flat" },
    { time: "2026-07-02", value: 200, dir: "up" },
    { time: "2026-07-03", value: 300, dir: "down" },
  ]);
});

test("volumeSeries: 물량 있는 봉이 절반 미만이면 아예 안 그린다(dropThinDays와 같은 판정)", () => {
  // 시장평균 폴백처럼 vol이 안 실려 오는 소스 — 막대 두세 개만 뜨면 대표성을 오히려 오독시킨다
  const { show, data } = volumeSeries(vbars([100, undefined, undefined, undefined]), ["up", "up", "up", "up"]);
  assert.equal(show, false);
  assert.deepEqual(data, []);
});

test("volumeSeries: 정확히 절반이면 그린다(경계는 '미만'일 때만 끈다)", () => {
  const { show } = volumeSeries(vbars([100, 200, undefined, undefined]), ["up", "up", "up", "up"]);
  assert.equal(show, true);
});

test("volumeSeries: 물량 없는 봉은 빈칸으로 둔다 — 0으로 채우면 '거래 없음'이 아니라 '0kg 거래'로 읽힌다", () => {
  const { data } = volumeSeries(vbars([100, undefined, 300, 400]), ["up", "up", "up", "up"]);
  assert.deepEqual(data[1], { time: "2026-07-02" });
  assert.equal("value" in data[1], false);
});

test("volumeSeries: dirs가 모자라도 flat으로 떨어진다(색 없는 막대를 만들지 않는다)", () => {
  const { data } = volumeSeries(vbars([100, 200]), []);
  assert.deepEqual(data.map((d) => d.dir), ["flat", "flat"]);
});

test("volumeSeries: 빈 입력·비배열 방어", () => {
  assert.deepEqual(volumeSeries([], []), { show: false, data: [] });
  assert.deepEqual(volumeSeries(null, null), { show: false, data: [] });
});
