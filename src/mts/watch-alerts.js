// 관심 화면 카드 — "관심 품목 중 지금 평년과 가장 벌어진 것".
//
// 왜 평년 대비 하나뿐인가:
// 처음엔 전주 대비 급변·평년 대비·거래량 셋을 넣으려다 스냅샷으로 재보고 접었다.
// 2026-08-06 board2 실측에서 |전주 대비| 중앙값이 14.7%라 임계값 8%는 36품목 중 26개(72%)를
// 뽑는다 — '눈에 띄는 변화'가 아니라 '거의 전부'다. 관심 5품목이면 매일 6장이 뜬다.
//  · 전주 대비 제외: 관심 목록의 각 행이 이미 숫자로 보여준다(screens.jsx). 카드가 벌어야 할
//    자리는 목록이 못 보여주는 것이다.
//  · 거래량 제외: board2에 물량이 없어 서버 수정이 필요한데, 물량은 가격 예측력이 없다고
//    이미 실측된 유일한 항목이다(재검증 시 상관 +0.015로 소멸).
// 남은 평년 대비는 목록에 없고 예측력이 검증된 유일한 지표다(indicators.js 가중치 1.5).
//
// 임계값이 아니라 '순위'로 자르는 이유도 위 실측 그대로다 — 시장이 조용하든 요동치든
// 화면 분량이 일정해야 한다. 임계값은 변동성 큰 철에 화면을 뒤덮고 조용한 철엔 아무것도 안 뜬다.
//
// (JSX·팔레트를 안 물고 순수 함수로 둔 이유는 node --test로 검증하기 위해서다.)

// 실데이터 판별 — 신선도 강등 품목은 App.jsx가 DEMO_CROPS로 되돌리는데 목업에도 dy가 있어
// (배추 12.5 등) 가드가 없으면 목업 숫자가 진짜 카드로 나간다.
const isReal = (c) => Boolean(c && (c.real || c.realPrice));

// 평년이라 부를 자격 — 과거 2개년 미만이면 '평년'이 아니다(candle-bars.js seasonalNormalMap과 같은 기준).
// 전국기준 품목(적상추·우엉·생강·사과)은 서버가 dyPercent를 아예 안 실어주므로 여기서 저절로 걸러진다.
// 평년은 가락 기준인데 그 품목들의 대표가는 전국 반입량 가중평균이라 축이 어긋나기 때문이다.
// 덕분에 프론트에 품목 목록을 하드코딩하지 않아도 되고, 서버 NATIONAL_BASIS가 바뀌면 따라온다.
const hasNormal = (c) => Number.isFinite(c?.dy) && (c?.normalYears || 0) >= 2;

export function watchAlerts(crops, watch, { max = 3 } = {}) {
  if (!Array.isArray(crops) || !watch || typeof watch.has !== "function") return [];
  return crops
    .filter((c) => watch.has(c?.id) && isReal(c) && hasNormal(c))
    .sort((a, b) => Math.abs(b.dy) - Math.abs(a.dy))
    .slice(0, Math.max(0, max))
    .map((c) => ({
      id: c.id, name: c.name, dy: c.dy, dir: c.dy >= 0 ? "up" : "down",
      normalPrice: c.normalPrice, normalYears: c.normalYears, asOf: c.asOf,
    }));
}
