// 봉 만들기 — "한 칸의 값 = 그 기간 거래량가중 평균 낙찰가(vwap)".
//
// 왜 시가/종가를 안 쓰나: 경매장엔 동시호가 청산가가 없다. 증권의 종가는 하루를 대표할
// 자격이 있지만, 여기 '종가'는 그날 3,000여 건 중 마지막 한 건이다. 로트 처리 순서는
// 가격이 아니라 출하자·품위 순서라 첫/마지막 낙찰가는 사실상 난수에 가깝다.
// 실제로 가락 청양 최근 30일 중 12일(41%)이 '평균가 방향'과 '종가 방향'이 반대였다
// (예: 2026-07-27→28 평균 2,409→2,206 하락인데 마지막 로트는 2,710→3,165 상승).
// 헤더 전일대비·시장비교·가격전망이 전부 vwap 기준이므로 차트도 vwap으로 통일한다.
//
// 그래서 봉의 구조는:
//   몸통 = 직전 칸 평균 → 이번 칸 평균   (색은 candle-color.js가 이 방향으로 칠한다)
//   꼬리 = 그 기간 실제 최고/최저 낙찰가 ("350원짜리도 나갔다"는 농민에게 진짜 정보)

// 날짜(YYYY-MM-DD) → 버킷 키. 주는 epoch주 정수(요일·타임존 무관), 나머지는 연/월 문자열.
export function bucketKey(date, unit) {
  if (unit === "day") return date; // 일봉도 특례 없이 aggregateBars를 그대로 탄다
  if (unit === "week") return Math.floor(Date.parse(date) / 604800000);
  const y = date.slice(0, 4), mi = Number(date.slice(5, 7)) - 1;
  if (unit === "month") return `${y}-${date.slice(5, 7)}`;
  if (unit === "quarter") return `${y}-Q${Math.floor(mi / 3)}`;
  if (unit === "half") return `${y}-H${Math.floor(mi / 6)}`;
  return y;
}

// {time, close, high, low, vol}[] → 몸통을 앞 봉에 이어 붙인다(open = 직전 봉 close).
// 첫 봉은 기준이 없어 open=close(보합 회색). 직전 평균이 그날 낙찰 범위 밖일 수 있으므로
// 꼬리를 넓혀 몸통을 감싼다(안 하면 몸통이 꼬리를 뚫고 나와 봉이 깨져 보인다).
export function linkBodies(bars) {
  if (!Array.isArray(bars)) return [];
  return bars.map((b, i) => {
    const open = i > 0 && bars[i - 1].close != null ? bars[i - 1].close : b.close;
    // 고/저가 아예 없는 소스도 있다(화훼 일봉 = {date, vwap, volumeKg}). 그땐 꼬리 없이 몸통만.
    const high = Math.max(Number.isFinite(b.high) ? b.high : b.close, open, b.close);
    const low = Math.min(Number.isFinite(b.low) ? b.low : b.close, open, b.close);
    return { ...b, open, high, low };
  });
}

// 일별 포인트({date, vw|c: 그날 평균가, h, l, v})를 봉 단위로 묶는다.
// scale: 봉값 배수(원/kg → 도매 포장단위), normalScale: 평년선 배수.
export function aggregateBars(points, unit, scale, normalMap, normalScale) {
  const groups = new Map();
  for (const p of points) { const k = bucketKey(p.date, unit); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const raw = [], normalLine = [];
  for (const g of groups.values()) {
    const time = g[g.length - 1].date; // x축 위치는 그 칸의 마지막 거래일
    let high = -Infinity, low = Infinity, vol = 0, amt = 0, w = 0, sum = 0, n = 0, nSum = 0, nCnt = 0;
    for (const p of g) {
      const v = p.vw ?? p.c;
      if (p.h > high) high = p.h;
      if (p.l < low) low = p.l;
      vol += p.v || 0;
      if (p.v > 0) { amt += v * p.v; w += p.v; }
      sum += v; n += 1;
      if (normalMap) { const nv = normalMap.get(p.date); if (nv != null) { nSum += nv; nCnt += 1; } }
    }
    // 거래량 가중 평균이 원칙. 거래량이 안 실린 소스(스크래퍼 폴백 등)는 단순평균으로.
    const close = w > 0 ? amt / w : sum / n;
    raw.push({ time, high: high * scale, low: low * scale, close: Math.round(close) * scale, vol: vol || undefined });
    if (nCnt) normalLine.push({ time, value: Math.round((nSum / nCnt) * normalScale) });
  }
  return { bars: linkBodies(raw), normalLine: normalLine.length >= 2 ? normalLine : null };
}

// ── 거래량 히스토그램 ─────────────────────────────────────────────────
// "이 봉을 믿어도 되나"를 답하는 막대다. 가격 예측이 아니다 —
// 물량의 가격 예측력은 이 프로젝트에서 이미 없는 것으로 실측됐다(indicators.js 참고).
// 얕은 날은 가격이 튄다(배추 840kg 하루가 vwap을 중앙값 15배로). dropThinDays가
// 중앙값 10% 미만은 이미 뺐고, 이 막대는 그 위 구간에 남은 물량 차이를 보여준다.
//
// 색은 여기서 정하지 않고 dir만 넘긴다 — 팔레트(T)는 라이트/다크로 갈리므로
// 렌더 시점에 해석해야 하고, 이 파일은 node --test로 검증하려고 순수하게 둔다.
export function volumeSeries(bars, dirs) {
  const none = { show: false, data: [] };
  if (!Array.isArray(bars) || !bars.length) return none;
  // 물량이 안 실려 오는 소스(시장평균 폴백 등)에 막대 두세 개만 뜨면 대표성을 오히려
  // 오독시킨다 → 절반 미만이면 통째로 끈다. 임계값은 dropThinDays의 판정을 그대로 쓴다.
  const valid = bars.filter((b) => b.vol > 0).length;
  if (valid < bars.length / 2) return none;
  const d = Array.isArray(dirs) ? dirs : [];
  // 물량 없는 봉은 value를 빼 빈칸(whitespace)으로 둔다. 0으로 채우면
  // '거래 없음'이 아니라 '0kg에 거래됨'으로 읽힌다.
  return { show: true, data: bars.map((b, i) => (b.vol > 0 ? { time: b.time, value: b.vol, dir: d[i] || "flat" } : { time: b.time })) };
}

// ── 기간 탭 = 보는 범위 ────────────────────────────────────────────────
// 탭은 '한 칸의 크기'가 아니라 '얼마나 볼까'다. 한 칸 크기는 pickUnit이 자동으로 고른다.
// (예전 모델은 탭이 칸 크기여서 "1년" 탭이 5년 전체를 6칸으로 보여줬다.)
export const RANGES = [
  { label: "5일", days: 7 },
  { label: "1개월", days: 31 },
  { label: "6개월", days: 183 },
  { label: "1년", days: 366 },
  { label: "5년", days: 1827 },
];
// 폰 화면 360px ÷ lightweight-charts minBarSpacing 3px ≈ 120칸.
export const MAX_BARS = 120;

// 마지막 거래일에서 days일만큼 거슬러 남긴다. 오늘 기준이 아니다 —
// 수집이 며칠 밀려도 짧은 탭이 비지 않게. points는 날짜 오름차순 전제.
export function sliceRange(points, days) {
  if (!Array.isArray(points) || !points.length) return [];
  const last = points[points.length - 1].date;
  const from = new Date(Date.parse(last) - (days - 1) * 86400000).toISOString().slice(0, 10);
  return points.filter((p) => p.date >= from);
}

// 일봉 → 주봉 → 월봉 순으로 올려보며 칸이 maxBars 이하가 되는 첫 단위.
// 5년 백필이 안 된 품목이 긴 탭을 눌러도 자동으로 내려앉아 빈 화면이 안 나온다.
export function pickUnit(points, maxBars = MAX_BARS) {
  if (!Array.isArray(points) || points.length <= maxBars) return "day";
  for (const u of ["week", "month"]) {
    if (new Set(points.map((p) => bucketKey(p.date, u))).size <= maxBars) return u;
  }
  return "month";
}

// 범위 탭 → 차트에 넣을 봉 전체 + 처음 보여줄 칸 수.
//
// 핵심: **데이터를 자르지 않는다.** 범위는 '보이는 창'일 뿐이다.
// 잘라 넣으면 두 가지가 깨진다 —
//   1) 이동평균이 창 앞부분에서 끊긴다(1개월=18칸이면 20일선은 아예 못 그린다)
//   2) 줌아웃해도 나올 과거가 없어 차트가 비어 보인다
// 그래서 한 칸 크기만 '보이는 창'의 밀도로 정하고, 집계는 전 기간에 대해 한다.
export function buildRangeBars(points, pIdx, scale = 1, normalMap = null, normalScale = 1) {
  const empty = { bars: [], unit: "day", visible: 0, normalLine: null };
  const sliced = sliceRange(points, RANGES[pIdx].days);
  if (sliced.length < 2) return empty;
  const unit = pickUnit(sliced);
  const { bars, normalLine } = aggregateBars(points, unit, scale, normalMap, normalScale);
  if (bars.length < 2) return empty;
  const from = sliced[0].date;
  const visible = Math.min(bars.length, Math.max(2, bars.filter((b) => b.time >= from).length));
  return { bars, unit, visible, normalLine };
}

// ── 평년(동기평년) ────────────────────────────────────────────────────
// "지금이 예년보다 비싼가/싼가"를 답하는 선. **봉과 같은 소스(aT 낙찰가)로 만들어야 한다.**
// 예전엔 KAMIS 조사가 평년을 겹쳐 그렸는데, 조사가와 경락가는 지표가 달라 수준이 안 맞는다
// (청양 등급 상 7월: aT 동기평년 3,149원 vs KAMIS 평년 7,404원 = 2.4배). 그 상태로 겹치면
// 평년선이 늘 봉 위에 떠 "항상 폭락 중"으로 읽힌다.
const dayOfYear = (date) => {
  const [y, m, d] = date.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
};

// 일별 포인트({date, vw}) → Map(date → 그 시기 과거 연도 평균) + 참고한 과거 연도 수.
// windowDays: 거래일이 해마다 어긋나므로 ±N일 창으로 이웃 날짜까지 모은다.
// minYears: 과거 연도가 이만큼 없으면 '평년'이라 부르지 않는다(빈 값).
export function seasonalNormalMap(points, { windowDays = 7, minYears = 2 } = {}) {
  const normalMap = new Map();
  if (!Array.isArray(points) || points.length < 2) return { normalMap, years: 0 };
  const byYear = new Map(); // year → (dayOfYear → [값...])
  for (const p of points) {
    const y = Number(p.date.slice(0, 4)), doy = dayOfYear(p.date);
    if (!byYear.has(y)) byYear.set(y, new Map());
    const m = byYear.get(y);
    if (!m.has(doy)) m.set(doy, []);
    m.get(doy).push(p.vw ?? p.c);
  }
  let years = 0;
  for (const p of points) {
    const y = Number(p.date.slice(0, 4)), doy = dayOfYear(p.date);
    let sum = 0, n = 0, yUsed = 0;
    for (const [yy, m] of byYear) {
      if (yy >= y) continue; // 과거 연도만 — 그 시점에 몰랐을 값을 섞지 않는다
      let hit = false;
      for (let d = doy - windowDays; d <= doy + windowDays; d += 1) {
        const arr = m.get(((d - 1 + 365) % 365) + 1); // 연말↔연초 감김
        if (arr) { for (const v of arr) { sum += v; n += 1; } hit = true; }
      }
      if (hit) yUsed += 1;
    }
    if (yUsed >= minYears && n) { normalMap.set(p.date, sum / n); years = Math.max(years, yUsed); }
  }
  return { normalMap, years };
}

// 극소물량 날 제외 — 그날 하루가 시장을 대표하지 못하는데 봉·평년·지표에 그대로 들어가면
// 가짜 급등 봉이 생긴다. 배추 2026-02-24가 840kg 거래로 vwap 12,351원(중앙값의 15배,
// 차트에선 123,510원/상자)을 찍은 게 그 예. 화훼 representativeFlowerDays와 같은 규칙이다.
// 절대 임계값이 아니라 '물량 중앙값 대비 비율'이라, 물량이 원래 고르게 적은 품목은 안 잘린다.
export function dropThinDays(points, { ratio = 0.1 } = {}) {
  if (!Array.isArray(points) || points.length < 3) return Array.isArray(points) ? points : [];
  const vols = points.map((p) => p.v || 0).filter((v) => v > 0);
  if (vols.length < points.length / 2) return points; // 물량 정보가 부실한 소스는 건드리지 않는다
  const sorted = [...vols].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  if (!(median > 0)) return points;
  const kept = points.filter((p) => (p.v || 0) >= median * ratio);
  return kept.length >= 2 ? kept : points; // 다 걸러지면 차트를 비우느니 원본을 쓴다
}
