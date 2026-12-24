/* ── 밭값 시세 MTS — 토큰·데이터·생성기 (크림·민트 리스킨 v2) ────────────
   로딩(스플래시) 화면의 크림·민트·그린잉크 팔레트로 앱 전체를 맞춘 판.
   키·구조는 기존과 동일 — screens.jsx/ui.jsx 수정 없이 그대로 갈아끼운다.
   변경 원칙:
   · up 빨강=상승 / down 파랑=하락(증권 관례)·gold·warn은 그대로 — 의미색 불변.
   · 로딩화면 민트(#3DBE93)는 흰 글자 버튼엔 대비가 모자라(≈2.3:1) 한 단계
     누른 #1FA478을 green으로, 텍스트용 greenD는 딥그린 #1E7A5C(≈5.4:1).
   · 쿨그레이(grey900~100) → 그린 틴트 웜 잉크 + 크림 종이색. 숫자 대비 유지.
   · 다크는 크림을 옮기지 않는다 — 그린 틴트만 남긴 웜 다크.                  */
export const LIGHT = {
  green: "#1FA478", greenD: "#1E7A5C", green700: "#188C66",
  green050: "#EFF8F3", green100: "#C9EDDD",
  greenGrad: "#16624A",
  ink: "#1C2A23", ink2: "#4E5D54", ink3: "#8A968E",         // 로딩화면 잉크 계열(#173B2C·#5C6B62·#8A968E) 정렬
  page: "#F6F3EA", panel: "#FFFFFF", line: "#E7E2D6", line2: "#F2EEE3", // 크림 종이색 — 흰 패널과 분리되는 웜 배경
  up: "#F04452", down: "#3182F6", gold: "#C6871E", chip: "#F1EDE1",
  upBg: "#FBEDE9", downBg: "#EAF1FA", goldBg: "#FBF3DF",
  calLow: "#C7DBF8", calHigh: "#F6C1BC", // 가격 달력 중간 단계(낮음·높음) — up/down의 연한 톤, 잉크 글자용
  warnBg: "#FCF3E5", warnBorder: "#EFD8B4", warnText: "#8A5A16",
  overlay: "rgba(23,32,26,.42)", tip: "#1C2A23",
  deco1: "rgba(111,224,190,.22)", deco2: "rgba(240,114,92,.12)", // 스플래시 장식 원(민트·코랄) — splash-view 전용
  outer: "#EAE6D9", // 셸 밖 레터박스(html/body)
};
export const DARK = {
  green: "#2FBE8D", greenD: "#4ADBA5", green700: "#27AC7E",
  green050: "rgba(61,190,147,.14)", green100: "rgba(61,190,147,.30)",
  greenGrad: "#1E7A5C",
  ink: "#E9ECE7", ink2: "#A9B3A9", ink3: "#727D74",
  page: "#151816", panel: "#1F2420", line: "#333B34", line2: "#2A302A",
  up: "#F8727C", down: "#5B9DF9", gold: "#D9A048", chip: "#2A302A",
  upBg: "rgba(240,68,82,.16)", downBg: "rgba(49,130,246,.18)", goldBg: "rgba(198,135,30,.18)",
  calLow: "rgba(49,130,246,.38)", calHigh: "rgba(240,68,82,.38)",
  warnBg: "rgba(240,150,30,.12)", warnBorder: "rgba(240,150,30,.32)", warnText: "#E5B366",
  overlay: "rgba(0,0,0,.55)", tip: "#39423B",
  deco1: "rgba(61,190,147,.10)", deco2: "rgba(240,114,92,.07)",
  outer: "#101310",
};
export const T = { ...LIGHT };
// 테마 전환: T를 제자리 교체(인라인 스타일·차트가 렌더/이펙트 때 T를 다시 읽음) + 셸 밖 배경도 맞춤.
export function applyTheme(mode) {
  Object.assign(T, mode === "dark" ? DARK : LIGHT);
  if (typeof document !== "undefined") {
    document.documentElement.style.background = T.outer;
    document.body.style.background = T.outer;
    document.documentElement.style.colorScheme = mode === "dark" ? "dark" : "light";
  }
}
// 숫자 표기: 앱 기본 폰트(Pretendard)를 그대로 쓰되 자릿수 정렬만 고정
export const mono = { fontVariantNumeric: "tabular-nums" };
// TDS 금액 타이포 스케일 — 서체·자릿수정렬(mono)은 그대로, 크기·굵기만 TDS 토큰(t1/t4/t6/t7)에 정렬.
export const amt = {
  hero: { ...mono, fontSize: 30, fontWeight: 800, letterSpacing: "-0.02em", lineHeight: 1.1 }, // t1
  lg: { ...mono, fontSize: 20, fontWeight: 800, letterSpacing: "-0.01em" },                    // t4 (최고/최저 카드)
  md: { ...mono, fontSize: 15, fontWeight: 700 },                                              // t6 (리스트·상세 행)
  sm: { ...mono, fontSize: 13, fontWeight: 700 },                                              // t7 (밀집 표·보조)
};
export const won = (n) => Math.round(n || 0).toLocaleString("ko-KR");

// 필터를 안 건 상태. 칩으로는 안 보여주고(자리를 먹어 마지막 '화훼류'가 잘렸다) 선택된
// 칩을 다시 누르면 이 상태로 돌아온다 — 그래야 거른 뒤 전부 보는 길이 남는다.
export const CAT_ALL = "전체";
export const CATS = ["과채류", "엽채류", "근채류", "과일류", "화훼류"];
// 칩에 찍는 짧은 이름. 값(=DEMO_CROPS의 group)은 '과채류'로 두고 표기만 줄인다 —
// 폰 360px에서 '류'까지 다 쓰면 다섯 칩이 한 줄에 안 들어간다(5자×12.5px=63px 초과).
// 목록 행이 이미 "과채 · 10kg"로 짧은 형을 쓰고 있어 표기도 이쪽이 일관된다.
export const CAT_LABEL = { 과채류: "과채", 엽채류: "엽채", 근채류: "근채", 과일류: "과일", 화훼류: "화훼" };
// 필터 칩 카테고리 구분용 악센트 점. 상승 빨강(#F04452)·하락 파랑(#3182F6)·브랜드 초록과 겹치지 않게 선정.
export const CAT_DOT = { 과채류: "#F2994A", 엽채류: "#20B573", 근채류: "#B5844B", 과일류: "#EB5E8B", 화훼류: "#9B6DD6" };
const cropPhoto = (file) => `${import.meta.env.BASE_URL}crops/${file}`;

// 대표 예시 품목 (group=주요 품목 분류, cat=세부, 전날%, 평년%)
export const DEMO_CROPS = [
  { id: "baechu", name: "배추", group: "엽채류", cat: "엽경채", unit: "10kg망", price: 5800, d1: -3.2, dy: 12.5, photo: cropPhoto("baechu.webp") },
  { id: "mu", name: "무", group: "근채류", cat: "근채", unit: "20kg", price: 9200, d1: 2.1, dy: -6.4, photo: cropPhoto("radish.webp") },
  { id: "daepa", name: "대파", group: "엽채류", cat: "엽경채", unit: "1kg", price: 2400, d1: 5.8, dy: 22.0, photo: cropPhoto("daepa.webp") },
  { id: "yangpa", name: "양파", group: "근채류", cat: "조미채소", unit: "1kg", price: 1350, d1: -1.1, dy: -8.2, photo: cropPhoto("onion.webp") },
  { id: "manul", name: "깐마늘", group: "근채류", cat: "조미채소", unit: "1kg", price: 8900, d1: 0.4, dy: 15.6, photo: cropPhoto("garlic.webp") },
  { id: "gochu", name: "건고추", group: "과채류", cat: "조미채소", unit: "1kg", price: 14600, d1: 5.8, dy: 9.3, photo: cropPhoto("dried-chili.webp") },
  { id: "tomato", name: "토마토", group: "과채류", cat: "과채", unit: "10kg", price: 24000, d1: -4.5, dy: 3.1, photo: cropPhoto("tomato.webp") },
  { id: "cherry-tomato", name: "방울토마토", group: "과채류", cat: "과채", unit: "1kg", price: 5600, d1: 2.8, dy: 7.7, photo: cropPhoto("cherry-tomato.webp") },
  { id: "oi", name: "백오이", group: "과채류", cat: "과채", unit: "10개", price: 38000, d1: 8.2, dy: 18.7, photo: cropPhoto("cucumber.webp") },
  { id: "hobak", name: "애호박", group: "과채류", cat: "과채", unit: "20개", price: 18500, d1: -2.0, dy: -3.4, photo: cropPhoto("zucchini.webp") },
  { id: "ttalgi", name: "딸기", group: "과채류", cat: "과채", unit: "2kg", price: 32000, d1: 1.6, dy: -5.0, photo: cropPhoto("strawberry.webp") },
  { id: "paprika", name: "파프리카", group: "과채류", cat: "과채", unit: "5kg", price: 4780, d1: -3.2, dy: -14.5, photo: cropPhoto("paprika.webp") },
  { id: "eggplant", name: "가지", group: "과채류", cat: "과채", unit: "10kg", price: 3830, d1: -2.0, dy: 3.0, photo: cropPhoto("eggplant.webp") },
  { id: "korean-melon", name: "참외", group: "과채류", cat: "과채", unit: "10kg", price: 5400, d1: -1.8, dy: 4.7, photo: cropPhoto("korean-melon.webp") },
  { id: "watermelon", name: "수박", group: "과채류", cat: "과채", unit: "1개", price: 2780, d1: 1.5, dy: 10.8, photo: cropPhoto("watermelon.webp") },
  { id: "perilla", name: "깻잎", group: "엽채류", cat: "엽경채", unit: "2kg", price: 18000, d1: 3.4, dy: 6.1, photo: cropPhoto("perilla.webp") },
  { id: "spinach", name: "시금치", group: "엽채류", cat: "엽경채", unit: "4kg", price: 15000, d1: 6.5, dy: 9.8, photo: cropPhoto("spinach.webp") },
  { id: "cabbage", name: "양배추", group: "엽채류", cat: "엽경채", unit: "8kg망", price: 9800, d1: -3.5, dy: -12.0, photo: cropPhoto("cabbage.webp") },
  { id: "buchu", name: "부추", group: "엽채류", cat: "엽경채", unit: "4kg", price: 12000, d1: 4.2, dy: -7.0, photo: cropPhoto("chives.webp") },
  { id: "yeolmu", name: "열무", group: "엽채류", cat: "엽경채", unit: "4kg", price: 8500, d1: 5.5, dy: 14.2, photo: cropPhoto("young-radish.webp") },
  { id: "jjokpa", name: "쪽파", group: "엽채류", cat: "엽경채", unit: "1kg", price: 4200, d1: -2.8, dy: 8.0, photo: cropPhoto("scallion.webp") },
  { id: "red-lettuce", name: "적상추", group: "엽채류", cat: "엽경채", unit: "4kg", price: 16000, d1: 7.2, dy: 11.5, photo: cropPhoto("red-lettuce.webp") },
  { id: "green-lettuce", name: "청상추", group: "엽채류", cat: "엽경채", unit: "4kg", price: 15500, d1: 6.8, dy: 10.2, photo: cropPhoto("green-lettuce.webp") },
  { id: "bokchoy", name: "청경채", group: "엽채류", cat: "엽경채", unit: "4kg", price: 11000, d1: 2.6, dy: 5.0, photo: cropPhoto("bok-choy.webp") },
  { id: "potato", name: "감자", group: "근채류", cat: "근채", unit: "20kg", price: 32000, d1: -1.2, dy: 8.5, photo: cropPhoto("potato.webp") },
  { id: "sweet-potato", name: "고구마", group: "근채류", cat: "근채", unit: "10kg", price: 28000, d1: 0.8, dy: -3.2, photo: cropPhoto("sweet-potato.webp") },
  { id: "lotus-root", name: "연근", group: "근채류", cat: "근채", unit: "5kg", price: 22000, d1: 1.0, dy: 3.5, photo: cropPhoto("lotus-root.webp") },
  { id: "burdock", name: "우엉", group: "근채류", cat: "근채", unit: "5kg", price: 19000, d1: -0.8, dy: 2.1, photo: cropPhoto("burdock.webp") },
  { id: "ginger", name: "생강", group: "근채류", cat: "조미채소", unit: "10kg", price: 45000, d1: -0.5, dy: 12.0, photo: cropPhoto("ginger.webp") },
  // 과일 (예시)
  { id: "apple", name: "사과", group: "과일류", cat: "과일", unit: "10kg", price: 38000, d1: 2.4, dy: -3.5, photo: cropPhoto("apple.webp") },
  { id: "pear", name: "배", group: "과일류", cat: "과일", unit: "15kg", price: 42000, d1: -1.8, dy: 6.2, photo: cropPhoto("pear.webp") },
  { id: "grape", name: "포도", group: "과일류", cat: "과일", unit: "5kg", price: 34000, d1: 5.1, dy: 12.8, photo: cropPhoto("grape.webp") },
  { id: "shine-muscat", name: "샤인머스켓", group: "과일류", cat: "과일", unit: "2kg", price: 21000, d1: 2.2, dy: -4.5, photo: cropPhoto("shine-muscat.webp") },
  { id: "gyul", name: "감귤", group: "과일류", cat: "과일", unit: "10kg", price: 22000, d1: -2.6, dy: 4.1, photo: cropPhoto("tangerine.webp") },
  { id: "persimmon", name: "감", group: "과일류", cat: "과일", unit: "10kg", price: 35000, d1: 1.5, dy: 4.0, photo: cropPhoto("persimmon.webp") },
  { id: "peach", name: "복숭아", group: "과일류", cat: "과일", unit: "4.5kg", price: 26000, d1: -2.5, dy: 5.5, photo: cropPhoto("peach.webp") },
  { id: "plum", name: "자두", group: "과일류", cat: "과일", unit: "4kg", price: 24000, d1: 3.1, dy: -6.5, photo: cropPhoto("plum.webp") },
  { id: "kiwi", name: "참다래", group: "과일류", cat: "과일", unit: "3.5kg", price: 28000, d1: 1.4, dy: -2.0, photo: cropPhoto("kiwi.webp") },
  // 화훼 (예시)
  { id: "rose", name: "장미", group: "화훼류", cat: "화훼", unit: "속", price: 6200, d1: 3.3, dy: -4.0, photo: cropPhoto("rose.webp") },
  { id: "chrys", name: "국화", group: "화훼류", cat: "화훼", unit: "속", price: 4800, d1: -5.4, dy: 8.5, photo: cropPhoto("chrysanthemum.webp") },
  { id: "gerbera", name: "거베라", group: "화훼류", cat: "화훼", unit: "속", price: 1900, d1: 0, dy: 0, photo: cropPhoto("gerbera.webp") },
].map((c) => ({
  ...c,
  dir: c.d1 >= 0 ? "up" : "down",
  // 데모 전주 대비(d7) — 훑어보는 화면(목록·관심)의 축이라 없으면 목업 행이 전부 "—"로 빈다.
  // 실측 등가비(|전날|3%↔|전주|5%, 5%↔8% ≈ ×1.6)로 d1에서 늘린 예시 값. 홈 요약·급등락은
  // real 필터가 그대로 걸러 이 값이 시장 요약에 새지 않는다.
  d7: Math.round(c.d1 * 1.6 * 10) / 10,
}));

function rng(seed) { let s = seed % 2147483647; if (s <= 0) s += 2147483646; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

// 리스트·관심 미니 추세 스파크: 실 aT 경락 최근 흐름만 사용.
// KAMIS 다년 series·합성 곡선은 신뢰불가라 제외 — 실데이터 없으면 null(호출부가 '—'/숨김 처리).
export function sparkOf(crop, n = 8) {
  const bars = crop.dailyBars;
  if (bars?.length >= 2) return bars.slice(-Math.min(n * 3, bars.length)).map((b) => b.vwap ?? b.close);
  const rs = crop.realSeries?.cur;
  if (rs?.length >= 2) return rs.slice(-Math.min(n * 2, rs.length));
  return null;
}

// 시계열 + 평년(점선). 실데이터 crop이면 KAMIS 1년 시계열을 기간별로 슬라이스.
export function series(crop, pIdx) {
  if (crop.yearSeries?.length) {
    const full = crop.yearSeries;
    // 1주/1개월/3개월은 최근 N개, 1년은 최근 365일, 전체는 전 구간
    let slice;
    if (pIdx >= 4) slice = full;
    else if (pIdx === 3) {
      const cut = new Date(full.at(-1).date); cut.setFullYear(cut.getFullYear() - 1);
      const cutISO = cut.toISOString().slice(0, 10);
      slice = full.filter((p) => p.date >= cutISO);
    } else {
      const span = [7, 22, 66][pIdx] ?? 22;
      slice = full.slice(-Math.min(span, full.length));
    }
    const startIdx = full.length - slice.length;
    const cur = slice.map((p) => p.price);
    const labels = slice.map((p) => {
      const [y, m, d] = p.date.split("-");
      return pIdx <= 1 ? `${+m}/${+d}` : `${y.slice(2)}.${m}`;
    });
    // 평년 점선(직전 5년 동기 평균) — normalSeries는 yearSeries와 같은 순서·길이
    let py = null;
    if (crop.normalSeries?.length === full.length) {
      const arr = crop.normalSeries.slice(startIdx).map((n) => (n && n.normal != null ? n.normal : null));
      if (arr.some((v) => v != null)) py = arr;
    }
    return { cur, py, labels };
  }
  if (crop.realSeries) return crop.realSeries;
  const N = [7, 20, 24, 13, 24][pIdx];
  const r = rng(Math.round(crop.price) + pIdx * 97 + crop.name.length);
  const end = crop.price, start = end * (0.8 + r() * 0.12);
  const cur = [];
  for (let i = 0; i < N; i += 1) { const t = i / (N - 1); const base = start + (end - start) * t; cur.push(base * (1 + (r() - 0.5) * 0.05)); }
  cur[N - 1] = end;
  const pyBase = end / (1 + crop.dy / 100);
  const py = cur.map((_, i) => pyBase * (0.97 + (i / (N - 1)) * 0.05 + (r() - 0.5) * 0.015));
  const labels = [];
  const today = new Date(2026, 5, 23);
  for (let i = 0; i < N; i += 1) {
    if (pIdx <= 1) { const d = new Date(today); d.setDate(d.getDate() - (N - 1 - i) * (pIdx === 0 ? 1 : 2)); labels.push(`${d.getMonth() + 1}/${d.getDate()}`); }
    else { const d = new Date(today); d.setMonth(d.getMonth() - (N - 1 - i)); labels.push(`${String(d.getFullYear()).slice(2)}.${String(d.getMonth() + 1).padStart(2, "0")}`); }
  }
  return { cur, py, labels };
}

const MKT_DEF = [["가락", "서울", 1.0], ["강서", "서울", 0.986], ["구리", "경기", 0.983], ["오정", "대전", 0.972], ["북부", "대구", 0.966], ["엄궁", "부산", 0.948], ["각화", "광주", 0.938]];
export function markets(crop) {
  if (crop.realMarkets) return crop.realMarkets;
  const r = rng(Math.round(crop.price) + 7);
  const rows = MKT_DEF.map(([n, prov, f], i) => {
    const price = Math.round((crop.price * f) / 10) * 10;
    const chg = +((crop.d1 + (r() - 0.5) * 4)).toFixed(1);
    const vol = Math.round((900 - i * 110) * (0.8 + r() * 0.5));
    return { n, prov, price, chg, dir: chg >= 0 ? "up" : "down", vol };
  });
  const mx = Math.max(...rows.map((x) => x.price)), mn = Math.min(...rows.map((x) => x.price));
  rows.forEach((x) => { x.hi = x.price === mx; x.lo = x.price === mn; });
  return rows;
}

