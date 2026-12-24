/* ── 가격전망 선행지표 엔진 (규칙 기반 · 예측 아님) ──────────────────────
   순수 함수라 단위 테스트 가능. 계측·판단을 컴포넌트 밖으로 분리.
   입력: gradeBars(등급 다년 일봉 [{date:"YYYY-MM-DD", vwapPerKg, volumeKg}]),
        dyShown(이 등급 평년 대비 %), asOf(기준일 "YYYY-MM-DD"), cropId(가중치 프로필).
   출력: { phase, comment, trend, trend5, pos, volTrend, dy, volPct, volLevel,
          season, baseRate, volVsNormal, confidence, yearRange } | null  */

// 가중치 실측 보정 (2026-07-31). 품목별로 나눌 수 있게 프로필 구조는 두되, **지금은 기본 하나뿐**이다.
//
// ⚠ 지표 검증의 함정: 목표(이후 수익)의 기준선이 지표와 같은 창을 쓰면 안 된다.
//   `fwd=(다음5일-ma5)/ma5` 로 재면 `dy=(ma5-평년)/평년` 과 ma5를 공유해, ma5가 튀는 것만으로
//   dy↑·fwd↓ 가 되어 없는 예측력이 생긴다. 청양 '들어오는 양'이 이 방식으론 -0.246~-0.378로
//   강해 보였지만, 기준선·목표를 둘 다 미래로 옮기니(다음5일 → 그 다음5일) **+0.015/-0.000 으로 소멸**했다.
//   최근 흐름도 +0.11 → -0.02 로 사라졌다. 반면 **평년 대비는 -0.27 로 그대로 남았다.**
//
// 누수를 없앤 뒤 26품목 시간분할 검증(train <2025-01-01 → test 이후):
//   아래 가중치가 품목별 맞춤 없이 **24/26 품목에서 기본보다 개선**. 청양도 전용 프로필(+8.4)보다
//   이 공통값(+9.5)이 나아, 품목별로 나눌 근거가 없어졌다.
// dyHigh: 평년 대비가 이보다 높으면 되돌림이 더 셌다.
export const OUTLOOK_PROFILES = {
  default: { trend: 0.25, volTrend: 0.25, dy: 1.5, dyBand: 20, dyHigh: 45, baseRate: 0.5 },
};

export function computeOutlook(gradeBars, dyShown, asOf, cropId) {
  if (!gradeBars || gradeBars.length < 5) return null;
  const closes = gradeBars.map((b) => b.vwapPerKg), vols = gradeBars.map((b) => b.volumeKg || 0);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const cur = closes[closes.length - 1];
  const ma5 = mean(closes.slice(-5)), ma20 = mean(closes.slice(-Math.min(20, closes.length)));
  const trend = ma20 ? +(((ma5 - ma20) / ma20) * 100).toFixed(1) : 0;         // 단기선 vs 기준선(추세 방향)
  const win = closes.slice(-Math.min(20, closes.length)), lo = Math.min(...win), hi = Math.max(...win);
  const pos = hi > lo ? Math.round(((cur - lo) / (hi - lo)) * 100) : 50;        // 최근 20일 레인지 위치(0저점~100고점)
  const volRecent = mean(vols.slice(-5)), volPrev = vols.length >= 12 ? mean(vols.slice(-Math.min(20, vols.length), -5)) : volRecent;
  const volTrend = volPrev ? +(((volRecent - volPrev) / volPrev) * 100).toFixed(1) : 0; // 반입 추세(+면 공급↑→하방 압력)
  const dy = dyShown ?? 0;
  // 최근 5일 평균 vs 직전 5일 평균 — trend(vs 20일)보다 짧은 창. 하루값 대신 5일 평균끼리 비교(단일일은 노이즈).
  const prev5 = closes.length >= 10 ? mean(closes.slice(-10, -5)) : null;
  const trend5 = prev5 ? +(((ma5 - prev5) / prev5) * 100).toFixed(1) : null;

  // ── 변동성(리스크): 최근 일별수익률 표준편차 → 하루 흔한 등락폭. 방향이 아닌 '불확실성' ──
  const rets = [];
  for (let i = 1; i < closes.length; i++) { const p = closes[i - 1]; if (p) rets.push((closes[i] - p) / p); }
  const r20 = rets.slice(-20);
  let volPct = null, volLevel = null;
  if (r20.length >= 5) {
    const rm = mean(r20), sd = Math.sqrt(mean(r20.map((x) => (x - rm) ** 2)));
    volPct = +(sd * 100).toFixed(1);
    volLevel = volPct >= 7 ? "높음" : volPct >= 3.5 ? "보통" : "낮음";
  }

  // 날짜→연중 일차(윤년 무관 고정연 기준). 계절성/승률/예년동기 반입에서 공용.
  const ref = asOf || gradeBars[gradeBars.length - 1]?.date;
  const doy = (d) => { const [, m, day] = d.split("-").map(Number); return Math.round((Date.UTC(2001, m - 1, day) - Date.UTC(2001, 0, 1)) / 86400000); };
  const curY = ref ? ref.slice(0, 4) : null;
  const priorYears = [...new Set(gradeBars.map((b) => b.date.slice(0, 4)))].filter((y) => y !== curY);

  // ── 계절성: 다년 월별 평균곡선 → 연중 위치(저점0~고점100) + 다음달 방향 ──
  let season = null;
  if (ref) {
    const byMon = {};
    gradeBars.forEach((b) => { const m = +b.date.slice(5, 7); (byMon[m] ||= { s: 0, n: 0 }); byMon[m].s += b.vwapPerKg; byMon[m].n++; });
    const monAvg = (m) => (byMon[m]?.n ? byMon[m].s / byMon[m].n : null);
    const present = Object.keys(byMon).map(Number), curMon = +ref.slice(5, 7);
    if (present.length >= 4 && monAvg(curMon) != null) {
      const avail = present.map(monAvg), mLo = Math.min(...avail), mHi = Math.max(...avail);
      const seasonPos = mHi > mLo ? Math.round(((monAvg(curMon) - mLo) / (mHi - mLo)) * 100) : 50;
      const nxt = monAvg(curMon === 12 ? 1 : curMon + 1), prv = monAvg(curMon === 1 ? 12 : curMon - 1);
      let dir = "flat", dpct = 0;
      if (nxt != null) { dpct = +(((nxt - monAvg(curMon)) / monAvg(curMon)) * 100).toFixed(0); dir = dpct > 3 ? "up" : dpct < -3 ? "down" : "flat"; }
      else if (prv != null) { dpct = +(((monAvg(curMon) - prv) / prv) * 100).toFixed(0); dir = dpct > 3 ? "up" : dpct < -3 ? "down" : "flat"; }
      season = { pos: seasonPos, dir, dpct };
    }
  }

  // ── 연중 가격 위치: 최근 365일 실거래 최저~최고 사이에서 지금(5일 평균)이 어디쯤인가 ──
  // lo/hi는 입력과 같은 원/kg. 화면은 상자 단위(×domaeKg)로 환산해 헤더와 맞춘다(2026-09-18 — 1,545 vs 헤더 27,730원으로 어긋나 보였다).
  // 극소물량 날(물량 중앙값 10% 미만)은 범위에서 뺀다 — candle-bars dropThinDays와 같은 규칙.
  let yearRange = null;
  if (ref) {
    const refMs = Date.parse(ref);
    const win365 = gradeBars.filter((b) => { const d = refMs - Date.parse(b.date); return d >= 0 && d <= 365 * 86400000; });
    const posVols = win365.map((b) => b.volumeKg || 0).filter((v) => v > 0).sort((a, b) => a - b);
    const medVol = posVols.length ? posVols[Math.floor(posVols.length / 2)] : 0;
    const kept = medVol ? win365.filter((b) => !b.volumeKg || b.volumeKg >= medVol * 0.1) : win365;
    const span = kept.length >= 2 ? (Date.parse(kept[kept.length - 1].date) - Date.parse(kept[0].date)) / 86400000 + 1 : 0;
    if (kept.length >= 30 && span >= 180) {
      const ps = kept.map((b) => b.vwapPerKg), lo = Math.min(...ps), hi = Math.max(...ps);
      const p = hi > lo ? Math.min(100, Math.max(0, Math.round(((ma5 - lo) / (hi - lo)) * 100))) : 50;
      yearRange = { lo: Math.round(lo), hi: Math.round(hi), pos: p };
    }
  }

  // ── 계절 승률(base rate): 과거 각 연도, 이맘때 → 2주 뒤 상승 빈도. 예측이 아니라 과거 빈도 ──
  let baseRate = null;
  if (ref) {
    const refDoy = doy(ref);
    const near = (yb, target) => { let best = null, bd = 6; for (const b of yb) { const dd = Math.abs(doy(b.date) - target); if (dd < bd) { bd = dd; best = b; } } return best; };
    let winN = 0, total = 0; const moves = [];
    for (const y of priorYears) {
      const yb = gradeBars.filter((b) => b.date.slice(0, 4) === y);
      const a = near(yb, refDoy), c = near(yb, refDoy + 14);
      if (a && c && a.date !== c.date && a.vwapPerKg) { const ch = (c.vwapPerKg - a.vwapPerKg) / a.vwapPerKg; moves.push(ch); if (ch > 0.02) winN++; total++; }
    }
    if (total >= 3) { moves.sort((x, y) => x - y); baseRate = { winN, total, med: +(moves[Math.floor(moves.length / 2)] * 100).toFixed(0) }; }
  }

  // ── 반입 절대수준 vs 예년 동기(같은 달력 창 ±7일 평균) ──
  let volVsNormal = null;
  if (ref) {
    const refDoy = doy(ref);
    const normVols = [];
    for (const y of priorYears) {
      const g = gradeBars.filter((b) => b.date.slice(0, 4) === y && Math.abs(doy(b.date) - refDoy) <= 7).map((b) => b.volumeKg || 0).filter((v) => v > 0);
      if (g.length) normVols.push(mean(g));
    }
    if (normVols.length >= 2 && volRecent > 0) { const nv = mean(normVols); volVsNormal = nv ? +(((volRecent - nv) / nv) * 100).toFixed(0) : null; }
  }

  // ── 데이터 신뢰도: 최근 20일(달력) 중 거래일 수. 얇으면 신호는 노이즈 ──
  let confidence = null;
  if (ref) {
    const refMs = Date.UTC(+ref.slice(0, 4), +ref.slice(5, 7) - 1, +ref.slice(8, 10));
    const tradingDays = gradeBars.filter((b) => { const ms = Date.UTC(+b.date.slice(0, 4), +b.date.slice(5, 7) - 1, +b.date.slice(8, 10)); return refMs - ms >= 0 && refMs - ms <= 20 * 86400000; }).length;
    // 20 달력일의 영업일은 ~14일이고 실측 중앙값도 14일 → 14면 '매 영업일 거래'다.
    // 예전 기준(10일 이상 높음)은 후해서 12/20도 '높음'으로 떴다.
    // spanDays: 최근 20거래일이 실제로 걸친 달력일. 적상추는 106일이라 '최근 20일 추세'라 부를 수 없다.
    const win = gradeBars.slice(-20);
    const spanDays = win.length >= 2 ? Math.round((Date.parse(win[win.length - 1].date) - Date.parse(win[0].date)) / 86400000) + 1 : null;
    // 등급은 '최근 밀도'(tradingDays)로만 정한다. spanDays로 깎으면 계절 공백 뒤 다시
    // 매일 거래되는 품목까지 낮음이 된다. spanDays는 화면이 기간을 밝힐 수 있게 넘기기만 한다.
    confidence = { tradingDays, spanDays, level: tradingDays >= 14 ? "높음" : tradingDays >= 10 ? "보통" : "낮음" };
  }

  // 규칙 점수: 추세↑(+)·반입↑(-, 공급압력)·평년 크게 저평가(+반등여지)/고평가(-조정위험)·계절 승률(과거 빈도) 소폭 반영.
  // 가중치는 품목 프로필에서 — 지표 강도가 작물마다 다르다(OUTLOOK_PROFILES 주석 참고).
  const w = OUTLOOK_PROFILES[cropId] || OUTLOOK_PROFILES.default;
  let s = 0;
  if (trend > 1) s += w.trend; else if (trend < -1) s -= w.trend;
  if (volTrend > 12) s -= w.volTrend; else if (volTrend < -12) s += w.volTrend;
  if (dy < -w.dyBand) s += w.dy; else if (dy > w.dyBand) s -= w.dy;
  if (w.dyHigh != null && dy > w.dyHigh) s -= w.dy * 0.75; // 고평가 극단은 되돌림이 더 셌다
  if (baseRate && baseRate.total >= 4) { const wr = baseRate.winN / baseRate.total; if (wr >= 0.7) s += w.baseRate; else if (wr <= 0.3) s -= w.baseRate; }
  // 라벨은 '관찰'로 쓴다. 상방/하방 우위 같은 증권 용어는 예측처럼 읽혀 오인을 부른다.
  const phase = s >= 1 ? { label: "오르는 흐름", dir: "up" } : s <= -1 ? { label: "내리는 흐름", dir: "down" } : { label: "엇갈리는 흐름", dir: "flat" };
  /* 코멘트 = 판정에 실제로 점수를 준 요인만. 화면의 근거로 판정을 재현할 수 있어야 한다.
     예전엔 dy·trend·volTrend 세 문장을 늘 찍어서, 0점인 항목이 근거처럼 맨 앞에 나오고
     (평년 대비 -17.9%는 데드밴드 안이라 0점) 정작 판정을 뒤집은 계절 승률은 빠져 있었다.
     그래서 "좋은 말 셋인데 왜 엇갈리지?"가 됐다. 엇갈릴 땐 양쪽을 갈라서 보여준다. */
  const reasons = [];
  if (trend > 1) reasons.push({ t: "요즘 오르는 중", s: w.trend });
  else if (trend < -1) reasons.push({ t: "요즘 내리는 중", s: -w.trend });
  if (volTrend > 12) reasons.push({ t: "반입량이 늘었습니다", s: -w.volTrend });
  else if (volTrend < -12) reasons.push({ t: "반입량이 줄었습니다", s: w.volTrend });
  if (dy < -w.dyBand) reasons.push({ t: `예년보다 ${-dy}% 낮습니다`, s: w.dy });
  else if (dy > w.dyBand) reasons.push({ t: `예년보다 ${dy}% 높습니다`, s: -(w.dy + (w.dyHigh != null && dy > w.dyHigh ? w.dy * 0.75 : 0)) });
  if (baseRate && baseRate.total >= 4) {
    const wr = baseRate.winN / baseRate.total;
    if (wr >= 0.7) reasons.push({ t: `예년 이맘때 ${baseRate.total}년 중 ${baseRate.winN}년 올랐습니다`, s: w.baseRate });
    else if (wr <= 0.3) reasons.push({ t: `예년 이맘때 ${baseRate.total}년 중 ${baseRate.winN}년만 올랐습니다`, s: -w.baseRate });
  }
  const strong = (list) => list.slice().sort((a, b) => Math.abs(b.s) - Math.abs(a.s)).map((r) => r.t).join(" · ");
  const ups = reasons.filter((r) => r.s > 0), downs = reasons.filter((r) => r.s < 0);
  const comment = !reasons.length ? "뚜렷한 신호가 없습니다"
    : ups.length && downs.length ? `오를 이유 ${strong(ups)} / 내릴 이유 ${strong(downs)}`
      : strong(reasons);
  return { cur, trend, trend5, pos, volTrend, dy, phase, comment, reasons, volPct, volLevel, season, baseRate, volVsNormal, confidence, yearRange };
}
