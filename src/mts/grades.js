/* ── 등급 축 결정 ────────────────────────────────────────────────────────
   품목마다 실제로 거래되는 등급이 다르다. '특/상' 고정은 청양(특74·상24)엔 맞지만
   전 품목엔 틀리다 — 최근 1년 거래량 비중 실측:
     배추 특96·상2 / 시금치 특99 / 대파·양배추 특100 → '상' 버튼은 눌러도 자료가 없다
     적상추 무등급91·특9                              → 특/상만 보면 91%를 버린다
     우엉 상42·보통14                                 → 주력이 '상/보통'이다
   그래서 축을 데이터에서 정한다. 판단 기준은 시계열 길이가 아니라 **거래량 비중**이다
   (길이만 보면 0%대 등급도 '있다'고 판정돼 빈 곡선이 뜬다).                        */

// 원본이 등급명을 안 준 행. 등급으로 고를 대상은 아니지만 물량은 실재한다.
const UNKNOWN = new Set([".", "무등급", ""]);
export const isUnknownGrade = (g) => UNKNOWN.has(String(g ?? "").trim());
export const gradeLabel = (g) => (isUnknownGrade(g) ? "등급 미상" : g);

// {등급: [{date, volumeKg}]} → 최근 windowDays 거래량 비중(%). asOf 없으면 데이터 마지막 날 기준.
export function gradeShares(gradeSeries, { windowDays = 366, asOf = null } = {}) {
  const out = {};
  if (!gradeSeries) return out;
  let last = asOf;
  if (!last) for (const arr of Object.values(gradeSeries)) { const d = arr?.[arr.length - 1]?.date; if (d && (!last || d > last)) last = d; }
  if (!last) return out;
  const from = new Date(Date.parse(last) - (windowDays - 1) * 86400000).toISOString().slice(0, 10);
  let total = 0;
  for (const [g, arr] of Object.entries(gradeSeries)) {
    let v = 0;
    for (const b of arr || []) if (b.date >= from) v += b.volumeKg || 0;
    if (v > 0) { out[g] = v; total += v; }
  }
  for (const g of Object.keys(out)) out[g] = (out[g] / total) * 100;
  return out;
}

/* 축에 올릴 등급 목록.
   - 이름 있는 등급: 비중 minShare 이상
   - 등급 미상: 그것이 곧 시장일 때만(dominantShare 이상). 적상추처럼 무등급이 91%면 그걸 쓴다.
   - 비중 순 최대 max개. 남는 게 1개 이하면 single=true → 토글을 띄우지 않는다. */
export function gradeAxis(gradeSeries, { minShare = 10, dominantShare = 50, max = 3, ...opt } = {}) {
  const shares = gradeShares(gradeSeries, opt);
  const names = Object.keys(shares);
  if (!names.length) return { grades: [], shares, single: true };
  const ranked = names.sort((a, b) => shares[b] - shares[a]);
  const keep = ranked.filter((g) => (isUnknownGrade(g) ? shares[g] >= dominantShare : shares[g] >= minShare)).slice(0, max);
  // 문턱을 아무도 못 넘으면 가장 큰 등급 하나로. 등급 UI는 접히지만 차트는 그려진다.
  const grades = keep.length ? keep : [ranked[0]];
  return { grades, shares, single: grades.length <= 1 };
}
