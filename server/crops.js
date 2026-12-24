/* ── 품목 레지스트리 ────────────────────────────────────────────────────
   각 품목의 aT 표준코드(대/중/소분류)와 KAMIS 일일가격 매칭 이름을 모은다.
   · aT 코드: 전국 산지공판장/공영도매시장 API 공용(청양고추 12/05/01로 검증).
     small 을 생략하면 해당 중분류의 모든 품종을 집계한다.
   · kamis: KAMIS dailySalesList(일일 도매가격)에서 이름으로 골라낼 후보들.
     exclude 는 오매칭 방지(예: '토마토'가 '방울토마토'를 잡지 않도록).
   · retail: KAMIS 소매(dailyPriceByCategoryList) 부류·품목·품종·등급 코드(KAMIS 버전).
     없는 품목(청경채·연근·우엉·참다래)은 상세 '소비자가' 탭이 안 뜬다. 등급 기본 상품(04), 품종은 계절 폴백. */

export const CROPS = {
  // ── 과채류 ──────────────────────────────────────────────────────────
  cheongyang:      { name: "청양고추",   group: "과채류", large: "12", middle: "05", small: "01", kamis: ["청양고추"], retail: { cat: "200", item: "242", kinds: ["03"] } },
  tomato:          { name: "토마토",     group: "과채류", large: "08", middle: "03", kamis: ["토마토"], kamisExclude: ["방울", "대추"], retail: { cat: "200", item: "225", kinds: ["00"] } },
  "cherry-tomato": { name: "방울토마토", group: "과채류", large: "08", middle: "06", kamis: ["방울토마토"], retail: { anyKind: true, cat: "200", item: "422", kinds: ["01", "02"] } },
  oi:              { name: "백오이",     group: "과채류", large: "09", middle: "01", kamis: ["오이", "백다다기", "다다기"], retail: { anyKind: true, cat: "200", item: "223", kinds: ["02", "01", "03"] } },
  hobak:           { name: "애호박",     group: "과채류", large: "09", middle: "02", small: "01", kamis: ["애호박"], retail: { cat: "200", item: "224", kinds: ["01"] } },
  ttalgi:          { name: "딸기",       group: "과채류", large: "08", middle: "04", kamis: ["딸기"], kamisExclude: ["산딸기"], retail: { cat: "200", itemName: "딸기" } },
  paprika:         { name: "파프리카",   group: "과채류", large: "13", middle: "26", kamis: ["파프리카"], retail: { cat: "200", item: "256", kinds: ["00"] } },
  eggplant:        { name: "가지",       group: "과채류", large: "09", middle: "03", kamis: ["가지"], retail: { cat: "200", item: "251", kinds: ["00"] } },
  "korean-melon":  { name: "참외",       group: "과채류", large: "08", middle: "02", kamis: ["참외"], retail: { cat: "200", item: "222", kinds: ["00"] } },
  watermelon:      { name: "수박",       group: "과채류", large: "08", middle: "01", kamis: ["수박"], retail: { cat: "200", item: "221", kinds: ["00"] } },

  // ── 엽채류 ──────────────────────────────────────────────────────────
  baechu:          { name: "배추",       group: "엽채류", large: "10", middle: "01", kamis: ["배추"], kamisExclude: ["얼갈이", "쌈"], retail: { anyKind: true, cat: "200", item: "211", kinds: ["02"] } },
  daepa:           { name: "대파",       group: "엽채류", large: "12", middle: "02", kamis: ["대파"], retail: { cat: "200", item: "246", kinds: ["00"] } },
  spinach:         { name: "시금치",     group: "엽채류", large: "10", middle: "08", kamis: ["시금치"], retail: { cat: "200", item: "213", kinds: ["00"] } },
  cabbage:         { name: "양배추",     group: "엽채류", large: "10", middle: "04", kamis: ["양배추"], retail: { cat: "200", item: "212", kinds: ["00"] } },
  "green-lettuce": { name: "청상추",     group: "엽채류", large: "10", middle: "05", small: "01", kamis: ["청상추", "상추"], kamisExclude: ["적상추"], retail: { cat: "200", item: "214", kinds: ["02"] } },
  "red-lettuce":   { name: "적상추",     group: "엽채류", large: "10", middle: "05", small: "02", kamis: ["적상추"], retail: { cat: "200", item: "214", kinds: ["01"] } },
  perilla:         { name: "깻잎",       group: "엽채류", large: "10", middle: "11", kamis: ["깻잎"], retail: { cat: "200", item: "253", kinds: ["00"] } },
  buchu:           { name: "부추",       group: "엽채류", large: "10", middle: "10", kamis: ["부추"], retail: { cat: "200", item: "254", kinds: ["00"] } },
  yeolmu:          { name: "열무",       group: "엽채류", large: "10", middle: "06", kamis: ["열무"], retail: { cat: "200", item: "233", kinds: ["00"] } },
  jjokpa:          { name: "쪽파",       group: "엽채류", large: "12", middle: "03", kamis: ["쪽파"], retail: { cat: "200", item: "246", kinds: ["02"] } },
  bokchoy:         { name: "청경채",     group: "엽채류", large: "10", middle: "31", kamis: ["청경채"] },

  // ── 근채류 ──────────────────────────────────────────────────────────
  yangpa:          { name: "양파",       group: "근채류", large: "12", middle: "01", kamis: ["양파"], kamisExclude: ["깐양파"], retail: { cat: "200", item: "245", kinds: ["00"] } },
  manul:           { name: "깐마늘",     group: "근채류", large: "12", middle: "09", kamis: ["깐마늘", "마늘"], retail: { cat: "200", item: "258", kinds: ["01"] } },
  potato:          { name: "감자",       group: "근채류", large: "05", middle: "01", kamis: ["감자"], retail: { cat: "100", item: "152", kinds: ["01"] } },
  "sweet-potato":  { name: "고구마",     group: "근채류", large: "05", middle: "02", kamis: ["고구마"], retail: { cat: "100", item: "151", kinds: ["00"] } },
  ginger:          { name: "생강",       group: "근채류", large: "12", middle: "10", kamis: ["생강"], retail: { cat: "200", item: "247", kinds: ["00"] } },
  "lotus-root":    { name: "연근",       group: "근채류", large: "11", middle: "05", kamis: ["연근"] },
  burdock:         { name: "우엉",       group: "근채류", large: "11", middle: "04", kamis: ["우엉"] },

  // ── 과일류 ──────────────────────────────────────────────────────────
  apple:           { name: "사과",       group: "과일류", large: "06", middle: "01", kamis: ["사과"], retail: { anyKind: true, cat: "400", item: "411", kinds: ["07", "05", "06"] } },
  pear:            { name: "배",         group: "과일류", large: "06", middle: "02", kamis: ["배"], kamisExclude: ["배추", "양배추"], retail: { anyKind: true, cat: "400", item: "412", kinds: ["01", "04"] } },
  grape:           { name: "포도",       group: "과일류", large: "06", middle: "03", kamis: ["포도", "캠벨"], kamisExclude: ["샤인"], retail: { cat: "400", item: "414", kinds: ["01"], ranks: ["24", "25"] } },
  "shine-muscat":  { name: "샤인머스켓", group: "과일류", large: "06", middle: "03", small: "36", kamis: ["샤인"], retail: { cat: "400", item: "414", kinds: ["12"], ranks: ["24", "25"] } },
  gyul:            { name: "감귤",       group: "과일류", large: "06", middle: "14", kamis: ["감귤"], retail: { anyKind: true, cat: "400", item: "415", kinds: ["02"], ranks: ["15", "16"] } },
  peach:           { name: "복숭아",     group: "과일류", large: "06", middle: "04", kamis: ["복숭아"], retail: { anyKind: true, cat: "400", item: "413", kinds: ["01"] } },
  plum:            { name: "자두",       group: "과일류", large: "06", middle: "08", kamis: ["자두"], retail: { cat: "400", itemName: "자두" } },
  kiwi:            { name: "참다래",     group: "과일류", large: "06", middle: "11", kamis: ["참다래", "키위"] },
  persimmon:       { name: "감",         group: "과일류", large: "06", middle: "05", kamis: ["단감", "감"], kamisExclude: ["감자", "감귤", "곶감", "홍시"], retail: { cat: "400", itemName: "단감" } },
};

export function cropOf(id) {
  return CROPS[id] || null;
}

// KAMIS 일일가격 한 행이 이 품목에 해당하는지(이름 포함 + 제외어 없음)
export function matchesKamis(crop, text) {
  const names = crop.kamis || [];
  if (!names.some((n) => text.includes(n))) return false;
  if ((crop.kamisExclude || []).some((n) => text.includes(n))) return false;
  return true;
}
