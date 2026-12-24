/* ── 전국 공영도매시장 캐노니컬 목록 (청과부류 32곳) ─────────────────────
   aT 표준코드(katCode/wholesaleMarkets)는 33곳을 반환하지만, 수산 전문
   '부산국제수산(210005)'을 제외해 청과 도매시장 32곳으로 확정한다.
   시장별 시세 비교의 기준 유니버스. code=whsl_mrkt_cd, name=aT 표기, region=권역. */

// 제외 시장(수산 전문). 필요 시 여기서만 조정.
export const EXCLUDED_MARKET_CODES = new Set(["210005"]); // 부산국제수산

export const WHOLESALE_MARKETS = [
  { code: "110001", name: "서울가락",   region: "서울" },
  { code: "110008", name: "서울강서",   region: "서울" },
  { code: "210001", name: "부산엄궁",   region: "부산" },
  { code: "210009", name: "부산반여",   region: "부산" },
  { code: "220001", name: "대구북부",   region: "대구" },
  { code: "230001", name: "인천남촌",   region: "인천" },
  { code: "230003", name: "인천삼산",   region: "인천" },
  { code: "240001", name: "광주각화",   region: "광주" },
  { code: "240004", name: "광주서부",   region: "광주" },
  { code: "250001", name: "대전오정",   region: "대전" },
  { code: "250003", name: "대전노은",   region: "대전" },
  { code: "310101", name: "수원",       region: "경기" },
  { code: "310401", name: "안양",       region: "경기" },
  { code: "310901", name: "안산",       region: "경기" },
  { code: "311201", name: "구리",       region: "경기" },
  { code: "320101", name: "춘천",       region: "강원" },
  { code: "320201", name: "원주",       region: "강원" },
  { code: "320301", name: "강릉",       region: "강원" },
  { code: "330101", name: "청주",       region: "충북" },
  { code: "330201", name: "충주",       region: "충북" },
  { code: "340101", name: "천안",       region: "충남" },
  { code: "350101", name: "전주",       region: "전북" },
  { code: "350301", name: "익산",       region: "전북" },
  { code: "350402", name: "정읍",       region: "전북" },
  { code: "360301", name: "순천",       region: "전남" },
  { code: "370101", name: "포항",       region: "경북" },
  { code: "370401", name: "안동",       region: "경북" },
  { code: "371501", name: "구미",       region: "경북" },
  { code: "380101", name: "창원팔용",   region: "경남" },
  { code: "380201", name: "울산",       region: "울산" },
  { code: "380303", name: "창원내서",   region: "경남" },
  { code: "380401", name: "진주",       region: "경남" },
];

// 수집·조회용 코드 배열(가락 우선 정렬 유지).
export const WHOLESALE_MARKET_CODES = WHOLESALE_MARKETS.map((m) => m.code);

export function marketName(code) {
  return WHOLESALE_MARKETS.find((m) => m.code === code)?.name || code;
}
