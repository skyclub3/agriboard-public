// 캔들 색 규칙 — "전 봉 종가 대비"(상승 red · 하락 blue · 보합 회색).
//
// 왜 표준(같은 봉의 시가 대비 = 증권 HTS 양봉/음봉)을 안 쓰나:
// 이 차트의 봉은 주식 호가창이 아니라 경매 데이터를 접은 것이라 '시가'가 기준가로서 의미가 없다.
//  - 주/월봉: 시가 = 그 버킷 첫 거래일의 vwap(그 주 월요일 값일 뿐)
//  - 일봉: 시가 = 그날 첫 낙찰 로트(순서가 사실상 임의)
//  - 등급 실봉·시장평균 폴백: 하루 vwap 하나뿐이라 시가 = 종가 → 전부 상승색
// 실제 가락 청양 '상' 등급 5년치로 재보면 주봉의 15.8%(41/260), 월봉의 11.9%가
// 전 봉 대비 방향과 색이 반대였다. 헤더의 '전일대비'와 눈으로 읽는 방향을 맞춘다.
//
// (JSX·팔레트를 안 물고 순수 함수로 둔 이유는 node --test로 검증하기 위해서다.)

// 봉 하나의 방향. prev 없으면(첫 봉) 시가 대비로 폴백, 그것도 없으면 보합.
export function candleDir(bar, prev) {
  if (!bar || bar.close == null) return "flat";
  const ref = prev && prev.close != null ? prev.close : bar.open;
  if (ref == null) return "flat";
  if (bar.close > ref) return "up";
  if (bar.close < ref) return "down";
  return "flat";
}

// 봉 배열 → 방향 배열(순서 유지).
export function candleDirs(bars) {
  if (!Array.isArray(bars)) return [];
  return bars.map((b, i) => candleDir(b, i > 0 ? bars[i - 1] : null));
}
