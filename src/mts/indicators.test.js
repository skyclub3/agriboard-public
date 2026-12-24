/* ── computeOutlook 단위 테스트 (node --test, 의존성 0) ──────────────────
   합성 시계열로 지표 엔진의 판정 경계를 고정한다. 실행: npm test          */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeOutlook } from "./indicators.js";

// 시작일부터 n일 연속 일봉 생성. price/vol은 (i, date) => 값 함수.
function mkBars(startISO, n, priceFn, volFn = () => 1000) {
  const [y, m, d] = startISO.split("-").map(Number);
  const out = [];
  for (let i = 0; i < n; i += 1) {
    const dt = new Date(Date.UTC(y, m - 1, d + i));
    const iso = dt.toISOString().slice(0, 10);
    out.push({ date: iso, vwapPerKg: priceFn(i, iso), volumeKg: volFn(i, iso) });
  }
  return out;
}
const last = (bars) => bars[bars.length - 1].date;

test("데이터 5봉 미만이면 null (지표를 억지로 만들지 않는다)", () => {
  assert.equal(computeOutlook(null, 0, null), null);
  assert.equal(computeOutlook([], 0, null), null);
  assert.equal(computeOutlook(mkBars("2026-06-01", 4, () => 1000), 0, null), null);
});

test("강한 상승 추세: trend>0 · 20일 위치 100 — 다만 판정은 유보한다", () => {
  const bars = mkBars("2026-06-01", 30, (i) => 1000 + i * 20);
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.trend > 5, `trend=${out.trend}`);
  assert.equal(out.pos, 100); // 마지막 종가가 20일 최고
  // 최근 흐름은 누수 없는 검증에서 예측력이 사라진 지표 → 가중치 0.25라 단독으로는 판정 못 한다
  assert.equal(out.phase.label, "엇갈리는 흐름");
  // dy=0이라 평년은 점수를 못 준다 → 코멘트에도 안 나온다(근거=점수 준 요인만).
  assert.equal(out.comment, "요즘 오르는 중");
});

test("강한 하락 추세: trend<0 · 20일 위치 0 — 역시 판정은 유보", () => {
  const bars = mkBars("2026-06-01", 30, (i) => 2000 - i * 20);
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.trend < -5, `trend=${out.trend}`);
  assert.equal(out.pos, 0); // 마지막 종가가 20일 최저
  assert.equal(out.phase.label, "엇갈리는 흐름");
});

test("반입 급증은 상승 신호를 상쇄한다(공급 압력 → 혼조)", () => {
  // 상승 추세(+0.25)와 반입 급증(-0.25)이 상쇄 → 0 = 혼조. 둘 다 약한 지표라 가중치가 같다.
  const bars = mkBars("2026-06-01", 30, (i) => 1000 + i * 20, (i) => (i >= 25 ? 3000 : 1000));
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.volTrend > 12, `volTrend=${out.volTrend}`);
  assert.equal(out.phase.label, "엇갈리는 흐름");
});

test("변동성: 등락 없는 시계열은 '낮음'", () => {
  const bars = mkBars("2026-06-01", 30, () => 1500);
  const out = computeOutlook(bars, 0, last(bars));
  assert.equal(out.volPct, 0);
  assert.equal(out.volLevel, "낮음");
});

test("신뢰도: 매일 거래면 '높음', 5일 미만이면 '낮음'", () => {
  const dense = mkBars("2026-06-01", 30, () => 1000);
  assert.equal(computeOutlook(dense, 0, last(dense)).confidence.level, "높음");
  // 오래된 25봉 + 최근 20일 창에는 4봉만
  const sparse = [...mkBars("2026-01-01", 25, () => 1000), ...mkBars("2026-06-27", 4, () => 1000)];
  const out = computeOutlook(sparse, 0, "2026-06-30");
  assert.equal(out.confidence.level, "낮음");
});

test("다년 데이터: 계절 승률·계절 위치·반입 예년비", () => {
  // 2022~2025 연중 우상향(연중 doy*5원 상승 → 이맘때+2주 ≈ +3.7% > 2% 승리) + 2026 상반기
  const bars = [];
  for (const y of [2022, 2023, 2024, 2025]) {
    for (let i = 0; i < 365; i += 3) { // 3일 간격(near() 허용오차 6일 이내)
      const dt = new Date(Date.UTC(y, 0, 1 + i));
      if (dt.getUTCFullYear() !== y) break;
      const doy = Math.round((dt - Date.UTC(y, 0, 1)) / 86400000);
      bars.push({ date: dt.toISOString().slice(0, 10), vwapPerKg: 1000 + doy * 5, volumeKg: 1000 });
    }
  }
  bars.push(...mkBars("2026-05-01", 61, (i) => 1600 + i * 5)); // 현재 연도(6/30까지)
  const out = computeOutlook(bars, 10, "2026-06-30");
  // 승률: 4개년 전부 2주 뒤 상승
  assert.ok(out.baseRate, "baseRate 없음");
  assert.equal(out.baseRate.total, 4);
  assert.equal(out.baseRate.winN, 4);
  assert.ok(out.baseRate.med > 0);
  // 계절: 연중 우상향 곡선이라 다음 달이 더 높다 → up, 위치는 0~100 범위
  assert.ok(out.season, "season 없음");
  assert.equal(out.season.dir, "up");
  assert.ok(out.season.pos >= 0 && out.season.pos <= 100);
  // 반입 예년비: 물량이 전 구간 동일 → 0%
  assert.equal(out.volVsNormal, 0);
});

test("평년 대비가 국면 점수를 주도한다(유일하게 살아남은 지표)", () => {
  const flat = mkBars("2026-06-01", 30, () => 1000); // trend≈0·반입 안정
  // dy=-30 (평년 대비 크게 저평가) → +1.5 → 단독으로 상방
  assert.equal(computeOutlook(flat, -30, last(flat)).phase.label, "오르는 흐름");
  const rise = mkBars("2026-06-01", 30, (i) => 1000 + i * 20);
  // 상승 추세(+0.25) + 저평가(+1.5) = 1.75 → 상방
  assert.equal(computeOutlook(rise, -30, last(rise)).phase.label, "오르는 흐름");
  // 상승 추세(+0.25)여도 고평가(-1.5)가 이긴다 = -1.25 → 하방
  assert.equal(computeOutlook(rise, 30, last(rise)).phase.label, "내리는 흐름");
});

/* ── 가중치 프로필 ──────────────────────────────────────────────────────
   누수 없는 검증(기준선·목표를 둘 다 미래로) 결과 평년 대비만 살아남았다.
   물량·최근 흐름은 창 공유 아티팩트였다 — indicators.js 주석 참고.        */

test("프로필: 평년 대비가 판정을 주도한다(다른 지표 없이도 방향이 정해진다)", () => {
  const flat = mkBars("2026-01-01", 40, () => 1000); // 추세·물량 변화 없음
  assert.equal(computeOutlook(flat, -40, last(flat)).phase.label, "오르는 흐름");
  assert.equal(computeOutlook(flat, 50, last(flat)).phase.label, "내리는 흐름");
  assert.equal(computeOutlook(flat, 0, last(flat)).phase.label, "엇갈리는 흐름");
});

test("프로필: 오르는 중이라는 것만으로는 '오르는 흐름'이 되지 않는다", () => {
  // 최근 흐름은 누수 제거 후 상관 -0.02~-0.06으로 사라진 지표 → 가중치 0.25
  const rising = mkBars("2026-01-01", 40, (i) => 1000 + i * 12);
  assert.equal(computeOutlook(rising, 0, last(rising)).phase.label, "엇갈리는 흐름");
});

test("프로필: 물량 급증만으로는 '내리는 흐름'이 되지 않는다", () => {
  const bars = mkBars("2026-01-01", 40, () => 1000, (i) => (i >= 35 ? 3000 : 1000));
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.volTrend > 12, "물량 급증 자체는 잡혀야 한다");
  assert.equal(out.phase.label, "엇갈리는 흐름");
});

test("프로필: 평년 대비 고평가 극단은 추가 감점된다(dyHigh)", () => {
  const flat = mkBars("2026-01-01", 40, () => 1000);
  const mid = computeOutlook(flat, 30, last(flat));   // dyBand 초과, dyHigh 이하
  const ext = computeOutlook(flat, 60, last(flat));   // dyHigh 초과
  assert.equal(mid.phase.label, "내리는 흐름");
  assert.equal(ext.phase.label, "내리는 흐름");
  assert.ok(ext.dy > mid.dy);
});

test("프로필: 모르는 품목도 기본 프로필로 동작한다", () => {
  const flat = mkBars("2026-01-01", 40, () => 1000);
  assert.equal(computeOutlook(flat, -40, last(flat), "무슨품목").phase.label,
               computeOutlook(flat, -40, last(flat)).phase.label);
});

/* ── 코멘트·신뢰도 ──────────────────────────────────────────────────────
   코멘트는 '화면의 근거로 판정을 재현할 수 있어야 한다'는 규칙을 지킨다.
   실제로 점수를 준 요인만 말하고, 0점 항목은 말하지 않는다.                 */

test("코멘트: 점수를 주지 않은 요인은 근거로 말하지 않는다", () => {
  // 평년 대비 -17.9%는 데드밴드(20) 안이라 0점 → 코멘트에 나오면 안 된다.
  const bars = mkBars("2026-01-01", 40, () => 1000);
  const out = computeOutlook(bars, -17.9, last(bars));
  assert.ok(!out.comment.includes("예년보다"), `0점 항목이 근거로 나왔다: ${out.comment}`);
});

test("코멘트: 점수를 준 요인은 반드시 말한다", () => {
  const bars = mkBars("2026-01-01", 40, () => 1000);
  const out = computeOutlook(bars, -40, last(bars)); // 데드밴드 밖 → 점수 있음
  assert.ok(out.comment.includes("예년보다"), out.comment);
});

test("코멘트: 엇갈릴 때는 오를 이유와 내릴 이유를 갈라서 보여준다", () => {
  // 오르는 추세(+) 와 물량 급증(-) 이 맞선다.
  const bars = mkBars("2026-01-01", 40, (i) => 1000 + i * 12, (i) => (i >= 35 ? 3000 : 1000));
  const out = computeOutlook(bars, 0, last(bars));
  assert.equal(out.phase.label, "엇갈리는 흐름");
  assert.ok(out.comment.includes("오를 이유") && out.comment.includes("내릴 이유"), out.comment);
});

test("코멘트: 아무 요인도 점수를 못 주면 그렇다고 말한다", () => {
  const bars = mkBars("2026-01-01", 40, () => 1000);
  assert.equal(computeOutlook(bars, 0, last(bars)).comment, "뚜렷한 신호가 없습니다");
});

test("신뢰도: 20일 중 거래일 중앙값이 14일이라 기준을 그에 맞춘다", () => {
  const daily = mkBars("2026-06-11", 20, () => 1000); // 20일 연속 거래
  assert.equal(computeOutlook(daily, 0, last(daily)).confidence.level, "높음");
  // 20일 창에 11일만 거래 → 보통
  const some = [...mkBars("2026-01-01", 25, () => 1000), ...mkBars("2026-06-20", 11, () => 1000)];
  assert.equal(computeOutlook(some, 0, "2026-06-30").confidence.level, "보통");
  const few = [...mkBars("2026-01-01", 25, () => 1000), ...mkBars("2026-06-25", 6, () => 1000)];
  assert.equal(computeOutlook(few, 0, "2026-06-30").confidence.level, "낮음");
});

/* ── 가격 흐름 화면 재설계(2026-08-21)용 지표 ──────────────────────────
   trend5: 최근 5일 평균 vs 직전 5일 평균 — '최근 5일 흐름' 행.
   yearRange: 최근 1년(365일) 실거래 최저~최고와 지금(5일 평균)의 위치.
   극소물량 날은 범위에서 뺀다(배추 840kg이 최고가를 15배로 띄운 사례). */

test("trend5: 최근 5일 평균을 직전 5일 평균과 비교한다", () => {
  const rise = mkBars("2026-06-01", 30, (i) => 1000 + i * 20);
  const out = computeOutlook(rise, 0, last(rise));
  assert.ok(out.trend5 > 5, `trend5=${out.trend5}`); // (1540-1440)/1440 ≈ +6.9%
  const fall = mkBars("2026-06-01", 30, (i) => 2000 - i * 20);
  assert.ok(computeOutlook(fall, 0, last(fall)).trend5 < -5);
});

test("trend5: 10봉 미만이면 null (직전 5일 창이 없다)", () => {
  const bars = mkBars("2026-06-01", 8, () => 1000);
  assert.equal(computeOutlook(bars, 0, last(bars)).trend5, null);
});

test("yearRange: 최근 1년 최저·최고와 지금 위치(0저~100고)", () => {
  const bars = mkBars("2025-07-01", 400, (i) => 1000 + i * 2); // 우상향 400일
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.yearRange, "yearRange 없음");
  assert.ok(out.yearRange.hi > out.yearRange.lo);
  assert.ok(out.yearRange.pos >= 90, `pos=${out.yearRange.pos}`); // 지금이 연중 최고 부근
});

test("yearRange: 극소물량 날의 극단가는 연중 최고·최저에서 뺀다", () => {
  // 342번째 날 하루만 물량 1%·가격 100배 → 범위에 들어가면 하위 0%대로 왜곡된다
  const bars = mkBars("2025-07-01", 400, (i) => (i === 341 ? 100000 : 1500), (i) => (i === 341 ? 10 : 1000));
  const out = computeOutlook(bars, 0, last(bars));
  assert.ok(out.yearRange, "yearRange 없음");
  assert.ok(out.yearRange.hi < 100000, `hi=${out.yearRange.hi}`);
});

test("yearRange: 걸친 기간이 반년 미만이면 null ('연중'이라 부를 수 없다)", () => {
  const bars = mkBars("2026-05-01", 60, (i) => 1000 + i);
  assert.equal(computeOutlook(bars, 0, last(bars)).yearRange, null);
});

test("신뢰도: 창이 실제로 걸친 기간이 너무 길면 '낮음'으로 떨어뜨린다", () => {
  // 적상추처럼 20거래일이 106일에 걸치면 '최근 20일 추세'라 부를 수 없다.
  const sparse = [];
  for (let i = 0; i < 22; i += 1) sparse.push(...mkBars(new Date(Date.UTC(2026, 0, 1 + i * 7)).toISOString().slice(0, 10), 1, () => 1000));
  const out = computeOutlook(sparse, 0, last(sparse));
  assert.ok(out.confidence.spanDays > 45, `spanDays=${out.confidence.spanDays}`);
  assert.equal(out.confidence.level, "낮음");
});
