/* ── 가격 달력 · 순수 데이터 계층 (UI 없음, node --test 가능) ──────────────
   가격 흐름 탭의 「이 달 가격 달력」 카드가 쓰는 셀 생성 로직. 목적은 하나 —
   **이번 달 실거래가 언제 높았고 낮았는지**. 예측·예상은 넣지 않는다.
   측정(34품목·5년 등급 시계열, 2026-09-18)으로 정한 규칙:
   · 미래 칸에 '예상'을 넣지 않는다. 작년 같은 요일 값은 예측력이 없었다
     (월 안 일별 패턴 상관 0.24, 수준보정해도 오차 18% > 월평균 한 값 15%).
     미래 평일은 빈 칸, 명절만 미리 표시. 작년은 월 이동으로 "그 달의 실거래 달력"을 본다.
   · 요일 인사이트 없음 — 다음 달 재현율 61%(동전 50%)라 말하지 않는다.
   · 격자는 월~금 5열. 가락 경매원천 자료에 토요일 거래가 0%. 주말 행이 오면 버리고 개수만 보고.
   · 색 5단계 = 그 달 실거래 평균 대비 ≤-15% / ≤-5% / ±5% / <+15% / ≥+15%.
   · 극소물량 날은 차트·헤더와 같은 규칙(dropThinDays)으로 뺀다 → 그 날은 '거래 없음' 칸.
   입력 시계열 형식: [{ d: "YYYY-MM-DD", v: 원/포장, q: 톤 }] — 앱의 등급 시계열은 fromGradeBars로 옮긴다. */
import { dropThinDays } from "./candle-bars.js";

export const LEVELS = ["vlow", "low", "mid", "high", "vhigh"];
export const LEVEL_LABEL = { vlow: "매우 낮음", low: "낮음", mid: "보통", high: "높음", vhigh: "매우 높음" };
export const WD = ["일", "월", "화", "수", "목", "금", "토"];

const pad = (n) => String(n).padStart(2, "0");
export const iso = (dt) => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
export const parse = (s) => new Date(`${s}T00:00:00Z`);
export const weekday = (s) => parse(s).getUTCDay(); // 0=일
export const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const ymKey = (y, m) => `${y}-${pad(m)}`;
export const ymOf = (dateStr) => ({ y: +String(dateStr).slice(0, 4), m: +String(dateStr).slice(5, 7) });
export const shiftMonth = ({ y, m }, delta) => { const t = y * 12 + (m - 1) + delta; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; };
export const sameMonthLastYear = ({ y, m }) => ({ y: y - 1, m });

/** 월 평균 대비 5단계 */
export function classify(v, avg) {
  if (!avg) return "mid";
  const r = v / avg - 1;
  if (r <= -0.15) return "vlow";
  if (r <= -0.05) return "low";
  if (r < 0.05) return "mid";
  if (r < 0.15) return "high";
  return "vhigh";
}

/**
 * 앱 등급 시계열 [{date, vwapPerKg, volumeKg}] → 달력 시계열 [{d, v(원/포장), q(톤)}].
 * 헤더·차트와 같은 등급·같은 상자kg·같은 극소물량 제외 규칙을 쓴다 — 달력 값이 헤더와 어긋나지 않게.
 */
export function fromGradeBars(bars, scale = 1, { count = false } = {}) {
  const pts = dropThinDays((bars || []).filter((b) => b?.date && b.vwapPerKg > 0).map((b) => ({ b, v: b.volumeKg || 0 })));
  // 화훼는 volumeKg 슬롯에 '속' 수가 들어 있다(flower.js volumeBunch) → count=true면 톤 환산 없이 그대로.
  return pts.map(({ b }) => ({ d: b.date, v: Math.round(b.vwapPerKg * scale), q: b.volumeKg > 0 ? (count ? Math.round(b.volumeKg) : Math.round(b.volumeKg / 100) / 10) : null }));
}

export const ALL_WEEKDAYS = new Set([1, 2, 3, 4, 5]);
/**
 * 경매가 서는 요일(1~5)을 시계열에서 읽는다 — 화훼(양재)는 월·수·금만 경매라 화·목을 '거래 없음'으로
 * 찍으면 결측처럼 보인다. 마지막 1년 거래일 중 비중 10% 미만 요일은 비경매 요일. 자료가 20일 미만이면 전부.
 */
export function tradingWeekdays(series) {
  if (!series?.length) return ALL_WEEKDAYS;
  const end = series[series.length - 1].d;
  const start = `${+end.slice(0, 4) - 1}${end.slice(4)}`;
  const recent = series.filter((r) => r.d > start);
  if (recent.length < 20) return ALL_WEEKDAYS;
  const cnt = [0, 0, 0, 0, 0, 0, 0];
  for (const r of recent) cnt[weekday(r.d)]++;
  const on = new Set([1, 2, 3, 4, 5].filter((w) => cnt[w] / recent.length >= 0.1));
  return on.size ? on : ALL_WEEKDAYS;
}

/**
 * 달력 셀 생성 — 월~금만.
 * @param {object} p
 * @param {number} p.year  @param {number} p.month 1-12
 * @param {string} p.asOf  "YYYY-MM-DD" 자료 기준일(마지막 거래일). 이 날 이후 평일은 future
 * @param {string} [p.today] 실제 오늘(데모는 스냅샷 기준일). '오늘' 표시에만 쓴다 — 기준일이 어제면 '오늘' 표시가 안 붙는다
 * @param {Array}  p.actual   실거래 [{d,v,q}] (다른 달 행이 섞여 있어도 걸러냄)
 * @param {object} p.holidays { "YYYY-MM-DD": "추석" }
 * @param {Set<number>} [p.weekdaysOn] 경매 요일(1~5). 기본 월~금. 빠진 요일은 자료 없을 때 'off'(빈 칸)
 * @returns {{ leading:number, cells:Cell[], summary:object }}
 *   Cell.kind: "actual" | "holiday" | "future" | "missing"(과거 경매 요일인데 자료 없음 = 임시 휴장/결측/극소물량) | "off"(비경매 요일)
 */
export function buildMonthCells({ year, month, asOf, today = asOf, actual = [], holidays = {}, weekdaysOn = ALL_WEEKDAYS }) {
  const ym = ymKey(year, month);
  const rows = actual.filter((r) => r.d.startsWith(ym));
  const isWeekend = (d) => { const w = weekday(d); return w === 0 || w === 6; };
  const weekendDropped = rows.filter((r) => isWeekend(r.d)).length;
  const act = new Map(rows.filter((r) => !isWeekend(r.d)).map((r) => [r.d, r]));
  const n = daysInMonth(year, month);
  const fw = weekday(`${ym}-01`);
  const leading = fw >= 1 && fw <= 5 ? fw - 1 : 0; // 1일이 주말이면 첫 주는 다음 월요일부터

  const cells = [];
  for (let day = 1; day <= n; day++) {
    const d = `${ym}-${pad(day)}`;
    if (isWeekend(d)) continue;
    const wd = weekday(d);
    const hol = holidays[d] || null;
    const a = act.get(d);
    const base = { date: d, day, weekday: wd, wdLabel: WD[wd], isToday: d === today, isFuture: d > asOf, holiday: hol };
    if (a) cells.push({ ...base, kind: "actual", value: a.v, volume: a.q ?? null });
    else if (!weekdaysOn.has(wd)) cells.push({ ...base, kind: "off", value: null }); // 비경매 요일 — 명절보다 먼저(어차피 안 서는 날)
    else if (hol) cells.push({ ...base, kind: "holiday", value: null });
    else if (d > asOf) cells.push({ ...base, kind: "future", value: null });
    else cells.push({ ...base, kind: "missing", value: null });
  }

  const actualCells = cells.filter((c) => c.kind === "actual");
  const avg = actualCells.length ? actualCells.reduce((s, c) => s + c.value, 0) / actualCells.length : 0;
  const maxA = actualCells.reduce((m, c) => (!m || c.value > m.value ? c : m), null);
  const minA = actualCells.reduce((m, c) => (!m || c.value < m.value ? c : m), null);

  let prev = null;
  for (const c of cells) {
    if (c.kind === "actual") {
      c.level = classify(c.value, avg);
      c.vsAvgPct = avg ? Math.round((c.value / avg - 1) * 100) : null;
      c.changeWon = prev ? c.value - prev.value : null;
      c.changePct = prev ? Math.round(((c.value - prev.value) / prev.value) * 1000) / 10 : null;
      prev = c;
    }
    c.isMax = !!maxA && c.date === maxA.date;
    c.isMin = !!minA && c.date === minA.date;
  }
  return { leading, cells, summary: { avg, tradingDays: actualCells.length, max: maxA, min: minA, weekendDropped, isCurrentMonth: String(asOf).startsWith(ym), weekdaysOn } };
}

/** 데모 — 2026년 9월 청양고추(가락·특) 가정. 실제 연결 전 화면 확인용 */
export function demoInput() {
  const actual = [
    ["2026-09-01", 27000, 38], ["2026-09-02", 25200, 40], ["2026-09-03", 24800, 42], ["2026-09-04", 22100, 44],
    ["2026-09-07", 26800, 39], ["2026-09-08", 29600, 36], ["2026-09-09", 28120, 37], ["2026-09-10", 31670, 41.2],
  ].map(([d, v, q]) => ({ d, v, q }));
  return { year: 2026, month: 9, asOf: "2026-09-10", today: "2026-09-10", actual, holidays: { "2026-09-24": "추석", "2026-09-25": "추석" } };
}
