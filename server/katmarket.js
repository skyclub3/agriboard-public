/* ── 시장별 경매원천정보(katOrigin) — 도매시장 32곳 각각의 등급별 경락 ───
   기존 katorigin.js 는 가락(110001) 한 곳을 하나의 집계로 합친다(앱 헤더·평년비교
   기준이라 불변). 이 모듈은 그와 분리해 '시장 하나당' 하루치 등급을 집계하고
   .cache/katmarket/<cropId>/<market>/<iso>.json 에 캐시한다(가락 캐시와 별도).
   시장별 시세 비교 화면의 소스. 일별을 받아 주/월봉은 프론트/서버에서 봉 집계한다. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHEONGYANG, cachedJson, filterTradeOutliers, itemsOf, marketKey, normalizeTrade, summarizeGradePrices } from "./wholesale.js";
import { WHOLESALE_MARKETS } from "./markets.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARKET_BASE = "https://apis.data.go.kr/B552845";
const OP = process.env.KATORIGIN_OP || "katOrigin/trades";
const DATE_COND = process.env.KATORIGIN_DATE_COND || "trd_clcln_ymd";

function originUrl(iso, marketCode, page, codes = CHEONGYANG) {
  const key = marketKey();
  if (!key) throw new Error("MARKET_KEY_MISSING");
  const target = new URL(`${MARKET_BASE}/${OP}`);
  target.searchParams.set("serviceKey", key);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", String(page));
  target.searchParams.set("numOfRows", "1000");
  target.searchParams.set(`cond[${DATE_COND}::EQ]`, iso);        // YYYY-MM-DD
  target.searchParams.set("cond[whsl_mrkt_cd::EQ]", marketCode); // 시장 하나
  target.searchParams.set("cond[gds_lclsf_cd::EQ]", codes.large);
  target.searchParams.set("cond[gds_mclsf_cd::EQ]", codes.middle);
  if (codes.small) target.searchParams.set("cond[gds_sclsf_cd::EQ]", codes.small);
  return target.toString();
}

function cacheDirFor(cropId, market) { return path.join(root, ".cache", "katmarket", cropId, market); }
function cachePath(cropId, market, iso) { return path.join(cacheDirFor(cropId, market), `${iso}.json`); }

export function readKatMarketCache(iso, cropId = "cheongyang", market = "110001") {
  try { return JSON.parse(fs.readFileSync(cachePath(cropId, market, iso), "utf8")); } catch { return null; }
}

// 시장 하나의 하루치 등급별 로드(캐시 우선). iso='YYYY-MM-DD', market=whsl_mrkt_cd.
export async function loadKatMarketDay(iso, { fresh = false, cropId = "cheongyang", codes = CHEONGYANG, market = "110001" } = {}) {
  if (!fresh) { const cached = readKatMarketCache(iso, cropId, market); if (cached?.gradePrices) return cached; }
  const trades = [];
  for (let page = 1; page <= 10; page += 1) {
    const rows = itemsOf(await cachedJson(originUrl(iso, market, page, codes))).map(normalizeTrade);
    trades.push(...rows);
    if (rows.length < 1000) break;
  }
  const quality = filterTradeOutliers(trades.filter((t) => t.auctionPrice > 0 && t.unitWeight > 0 && t.quantity > 0));
  const gradePrices = summarizeGradePrices(quality.accepted);
  const result = { asOf: iso, cropId, market, tradeCount: quality.accepted.length, rawCount: trades.length, gradePrices, source: "aT 공영도매시장 경매원천정보 (katOrigin·시장별)", fetchedAt: new Date().toISOString() };
  fs.mkdirSync(cacheDirFor(cropId, market), { recursive: true });
  fs.writeFileSync(cachePath(cropId, market, iso), JSON.stringify(result));
  return result;
}

// 시장별 캐시로 인정하는 출처 — 스크래퍼(전체 1행)와 공식 API katOrigin(등급별 여러 행).
// 둘 다 같은 경매 원천이라 전등급 물량가중가로 접으면 이어 붙일 수 있다
// (가락 겹치는 2,099일·품목 실측: 차이 중앙값 0.3%, 90%가 4.4% 이내, 2026-12-24).
// 예전엔 스크래퍼만 읽어, 매일 API로 받는 강서가 2026-10-16에 멈춰 있었다.
const isMarketSource = (source) => /agromarket|katOrigin/.test(String(source ?? ""));

// 한 시장 디렉터리의 캐시를 전등급 물량가중가로 접어 오름차순 시계열 반환.
// 내부용은 {d,v,q,t}(t=체결건수), 공개 series는 {d,v,q}로 축약(용량).
function marketRows(dir) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const name of names.sort()) {                 // 파일명 YYYY-MM-DD.json → 정렬=날짜순
    if (!name.endsWith(".json")) continue;
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { continue; }
    if (!isMarketSource(j.source)) continue;
    const day = allGradeVwap(j.gradePrices);
    if (!day) continue;
    out.push({ d: j.asOf, v: day.v, q: day.q, t: j.tradeCount || 0 });
  }
  return out;
}

// 시장비교 화면용 요약(캐시 전용). 각 시장의 '마지막 거래일' 스냅샷 + 시장별 시계열.
export function loadKatMarketSummary(cropId, { root: rootDir = root } = {}) {
  const base = path.join(rootDir, ".cache", "katmarket", cropId);
  const series = {};
  const latest = []; // { code, name, region, asOf, price, vol, tradeCount }
  for (const m of WHOLESALE_MARKETS) {
    const rows = marketRows(path.join(base, m.code));
    if (!rows.length) continue;
    series[m.code] = rows.map(({ d, v, q }) => ({ d, v, q })); // 공개 시계열은 {d,v,q}
    const last = rows[rows.length - 1];
    latest.push({ code: m.code, name: m.name, region: m.region, asOf: last.d, price: last.v, vol: last.q, tradeCount: last.t });
  }
  if (!latest.length) return { cropId, asOf: null, markets: [], series: {}, source: "aT 공영도매시장 낙찰가 (시장별)", fetchedAt: new Date().toISOString() };
  const totalVol = latest.reduce((s, m) => s + m.vol, 0);
  const avg = totalVol ? latest.reduce((s, m) => s + m.price * m.vol, 0) / totalVol : 0;
  const mx = Math.max(...latest.map((m) => m.price)), mn = Math.min(...latest.map((m) => m.price));
  const markets = latest.map((m) => {
    const chg = avg ? +(((m.price - avg) / avg) * 100).toFixed(1) : 0;
    return { ...m, chg, dir: chg >= 0 ? "up" : "down", hi: m.price === mx, lo: m.price === mn };
  });
  const asOf = markets.reduce((a, m) => (m.asOf > a ? m.asOf : a), markets[0].asOf);
  return { cropId, asOf, markets, series, source: "aT 공영도매시장 낙찰가 (시장별)", fetchedAt: new Date().toISOString() };
}

// gradePrices → 전등급 물량가중 원/kg + 총물량(kg). 유효 물량 없으면 null.
function allGradeVwap(gradePrices) {
  let amt = 0, vol = 0;
  for (const g of gradePrices || []) {
    if (!(g.vwapPerKg > 0) || !(g.volumeKg > 0)) continue;
    amt += g.vwapPerKg * g.volumeKg;
    vol += g.volumeKg;
  }
  if (!(vol > 0)) return null;
  return { v: Math.round(amt / vol), q: Math.round(vol) };
}

// katOrigin 캐시 디렉터리(가락 또는 시장별)에서 전등급 vwap 일별 시계열.
// source에 "katOrigin"이 든 파일만(스크래퍼 산출 제외). 오름차순 {d,v,q}.
// maxDays>0 이면 최신 거래일부터 거꾸로 그만큼만 읽는다. 파일명이 YYYY-MM-DD.json 이라
// 사전순 = 시간순이므로 뒤에서부터 훑으면 된다. 무거래일은 건너뛰므로 '거래 있는 N일'이 채워질
// 때까지 읽는다. (board2가 37품목×1,300일을 전량 파싱해 9초 걸리던 것을 없애기 위한 것)
// onlyDates(Set<YYYY-MM-DD>)를 주면 그 날짜만 읽는다 — 동기평년처럼 흩어진 소수 날짜만
// 필요할 때 1,300개 전량 파싱을 피하기 위한 것(maxDays와 같은 이유).
function katOriginVwapSeries(dir, { maxDays = 0, onlyDates = null } = {}) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  names = names.filter((n) => n.endsWith(".json") && (!onlyDates || onlyDates.has(n.slice(0, 10)))).sort();
  const order = maxDays > 0 ? names.slice().reverse() : names;
  const out = [];
  for (const name of order) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); } catch { continue; }
    if (!String(j.source ?? "").includes("katOrigin")) continue;
    const day = allGradeVwap(j.gradePrices);
    if (!day) continue;
    out.push({ d: j.asOf, v: day.v, q: day.q });
    if (maxDays > 0 && out.length >= maxDays) break;
  }
  return maxDays > 0 ? out.reverse() : out;
}

// iso 이전(포함)의 가장 최근 거래일 하나. 파일명이 날짜라 이름으로 후보를 좁힌 뒤
// 뒤에서부터 최대 back개만 열어본다(무거래일 건너뛰기용).
function katOriginDayAt(dir, iso, { back = 8 } = {}) {
  let names;
  try { names = fs.readdirSync(dir); } catch { return null; }
  names = names.filter((n) => n.endsWith(".json") && n.slice(0, 10) <= iso).sort();
  for (let i = names.length - 1, tried = 0; i >= 0 && tried < back; i -= 1, tried += 1) {
    let j;
    try { j = JSON.parse(fs.readFileSync(path.join(dir, names[i]), "utf8")); } catch { continue; }
    if (!String(j.source ?? "").includes("katOrigin")) continue;
    const day = allGradeVwap(j.gradePrices);
    if (day) return { d: j.asOf, v: day.v, q: day.q };
  }
  return null;
}

// 홈/목록 대표가(캐시 전용). 우선순위: 가락 katOrigin → 강서 katOrigin → 스크래퍼 가락(안전망).
// 전등급 물량가중 vwap을 원/kg 대표가로, 마지막 거래일 + 전일대비.
export function loadGarakHeadline(cropId, { root: rootDir = root, maxDays = 0 } = {}) {
  const galaDir = path.join(rootDir, ".cache", "katorigin", cropId);
  const gangseoDir = path.join(rootDir, ".cache", "katmarket", cropId, "110008");
  const gala = katOriginVwapSeries(galaDir, { maxDays });
  const gangseo = katOriginVwapSeries(gangseoDir, { maxDays });
  let rows, market, marketName, srcDir = null;
  if (gala.length && (!gangseo.length || gala[gala.length - 1].d >= gangseo[gangseo.length - 1].d)) {
    rows = gala; market = "110001"; marketName = "가락시장"; srcDir = galaDir;
  } else if (gangseo.length) {
    rows = gangseo; market = "110008"; marketName = "강서시장"; srcDir = gangseoDir;
  } else {
    // 안전망: katOrigin 미수집 품목은 현행 스크래퍼 가락 헤드라인 유지(비회귀).
    rows = marketRows(path.join(rootDir, ".cache", "katmarket", cropId, "110001"));
    if (!rows.length) return null;
    market = "110001"; marketName = "가락시장";
  }
  const last = rows[rows.length - 1];
  const prev = rows.length >= 2 ? rows[rows.length - 2] : null;
  const changePercent = prev ? +(((last.v - prev.v) / prev.v) * 100).toFixed(1) : null;
  // 전주 대비: 7일 전(같은 요일) 이전의 가장 가까운 거래일 기준.
  // 하루짜리 등락은 되돌림이 심하고(방향 지속 43.6%) 요일 효과에 오염된다
  // (월요일 중앙값 -1.7% vs 금요일 +0.7%). 7일 전은 같은 요일이라 그 효과가 상쇄된다.
  // rows에 7일 전이 없으면(maxDays로 최신 2일만 읽은 홈 경로) 그 날짜 파일 하나만 직접 집어 읽는다.
  // maxDays를 10으로 키워 훑으면 품목당 8파일씩 더 읽어 board2가 0.4초 → 2.5초가 된다.
  const weekAgo = new Date(Date.parse(last.d) - 7 * 86400000).toISOString().slice(0, 10);
  let wk = null;
  for (let i = rows.length - 1; i >= 0; i -= 1) { if (rows[i].d <= weekAgo) { wk = rows[i]; break; } }
  if (!wk && srcDir) wk = katOriginDayAt(srcDir, weekAgo);
  const changePercentWeek = wk && wk.v > 0 ? +(((last.v - wk.v) / wk.v) * 100).toFixed(1) : null;
  return {
    cropId, asOf: last.d, pricePerKg: last.v, prevPricePerKg: prev ? prev.v : null,
    prevDate: prev ? prev.d : null, // 행 인접 ≠ 날짜 인접 (loadNationalHeadline 주석 참고)
    changePercent, dir: changePercent == null ? "flat" : changePercent >= 0 ? "up" : "down",
    changePercentWeek, weekAgoPricePerKg: wk ? wk.v : null,
    dirWeek: changePercentWeek == null ? "flat" : changePercentWeek >= 0 ? "up" : "down",
    unit: "kg", series: rows.map(({ d, v, q }) => ({ d, v, q })),
    market, marketName, source: `aT ${marketName} 낙찰가`,
  };
}

// 동기평년 — 기준일과 '같은 시기'(±windowDays)의 과거 연도 낙찰가 물량가중 평균.
// 목록의 '평년' 컬럼용. **봉·헤드라인과 같은 소스(aT 낙찰가)** 여야 한다 —
// KAMIS 조사가 평년을 쓰면 지표가 달라 청양 7월 기준 2.4배 차이가 났다.
// 흩어진 ~75일만 읽으므로 전량 파싱(품목당 1,300일)이 아니다.
export function loadSeasonNormal(cropId, refIso, { root: rootDir = root, years = 5, windowDays = 7, minYears = 2 } = {}) {
  if (!refIso) return null;
  const base = Date.parse(refIso);
  const wanted = new Set();
  for (let back = 1; back <= years; back += 1) {
    for (let d = -windowDays; d <= windowDays; d += 1) {
      const dt = new Date(base + d * 86400000);
      dt.setUTCFullYear(dt.getUTCFullYear() - back);
      wanted.add(dt.toISOString().slice(0, 10));
    }
  }
  const rows = katOriginVwapSeries(path.join(rootDir, ".cache", "katorigin", cropId), { onlyDates: wanted });
  if (!rows.length) return null;
  const yearsUsed = new Set(rows.map((r) => r.d.slice(0, 4))).size;
  if (yearsUsed < minYears) return null; // 1개년짜리를 '평년'이라 부르지 않는다
  let amt = 0, vol = 0;
  for (const r of rows) { const w = r.q > 0 ? r.q : 1; amt += r.v * w; vol += w; }
  return { perKg: Math.round(amt / vol), years: yearsUsed, days: rows.length };
}

/* ── 전국 물량가중 대표가 ────────────────────────────────────────────────
   가락 반입 비중이 미미한 품목(적상추 1%·우엉 1%·생강 6%·사과 11%, 2026-07-31 실측)은
   가락가를 대표로 쓰면 시장의 1%가 전체를 대변한다. 그렇다고 반입 1위 시장으로 바꾸면
   그 시장도 14~46%뿐이라 나머지를 버리고, 산지시장(사과 안동)은 도매시장보다 값이 낮아
   대표가가 자를 바꾼 것만으로 35% 튄다. → 전 시장을 반입량으로 가중한 평균을 쓴다.
   갱신 확인: server/katmarket.js loadKatMarketSummary로 품목별 시장 비중을 다시 재면 된다. */
export const NATIONAL_BASIS = new Set(["red-lettuce", "burdock", "ginger", "apple"]);

// 시장별 최근 maxDays 거래일만 읽어 날짜별 물량가중 평균으로 접는다.
// loadKatMarketSummary는 전 기간을 훑어 품목당 1.2초 — board2에서 못 쓴다.
export function loadNationalHeadline(cropId, { root: rootDir = root, maxDays = 12 } = {}) {
  const base = path.join(rootDir, ".cache", "katmarket", cropId);
  let codes;
  try { codes = fs.readdirSync(base); } catch { return null; }
  const byDate = new Map(); // date → {amt, qty}
  for (const code of codes) {
    const dir = path.join(base, code);
    let names;
    try { names = fs.readdirSync(dir); } catch { continue; }
    names = names.filter((n) => n.endsWith(".json")).sort();
    let taken = 0;
    for (let i = names.length - 1; i >= 0 && taken < maxDays; i -= 1) {
      let j;
      try { j = JSON.parse(fs.readFileSync(path.join(dir, names[i]), "utf8")); } catch { continue; }
      if (!isMarketSource(j.source)) continue;
      const day = allGradeVwap(j.gradePrices);
      if (!day) continue;
      taken += 1;
      const e = byDate.get(j.asOf) || { amt: 0, qty: 0 };
      e.amt += day.v * day.q; e.qty += day.q;
      byDate.set(j.asOf, e);
    }
  }
  let rows = [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([d, e]) => ({ d, v: Math.round(e.amt / e.qty), q: Math.round(e.qty) }));
  // 어느 시장이 그날 보고했느냐로 구성이 흔들린다 → 물량이 유난히 적은 날은 대표가에서 뺀다.
  // 화훼 representativeFlowerDays·프론트 dropThinDays와 같은 '중앙값 상대' 규칙.
  if (rows.length >= 3) {
    const qs = rows.map((r) => r.q).sort((a, b) => a - b);
    const medQ = qs[Math.floor(qs.length / 2)];
    const kept = rows.filter((r) => r.q >= medQ * 0.3);
    if (kept.length >= 2) rows = kept;
  }
  if (rows.length < 2) return null;
  const last = rows[rows.length - 1], prev = rows[rows.length - 2];
  const changePercent = prev.v > 0 ? +(((last.v - prev.v) / prev.v) * 100).toFixed(1) : null;
  const weekAgo = new Date(Date.parse(last.d) - 7 * 86400000).toISOString().slice(0, 10);
  let wk = null;
  for (let i = rows.length - 1; i >= 0; i -= 1) { if (rows[i].d <= weekAgo) { wk = rows[i]; break; } }
  const changePercentWeek = wk && wk.v > 0 ? +(((last.v - wk.v) / wk.v) * 100).toFixed(1) : null;
  return {
    cropId, asOf: last.d, pricePerKg: last.v, prevPricePerKg: prev.v,
    // 인접한 '행'이 인접한 '날짜'라는 보장이 없다 — 중간이 비면 전일대비가 거짓말이 된다.
    // 화면이 라벨을 정할 수 있게 직전 행의 날짜를 함께 준다(mts/change-label.js).
    prevDate: prev.d,
    changePercent, dir: changePercent == null ? "flat" : changePercent >= 0 ? "up" : "down",
    changePercentWeek, weekAgoPricePerKg: wk ? wk.v : null,
    dirWeek: changePercentWeek == null ? "flat" : changePercentWeek >= 0 ? "up" : "down",
    unit: "kg", series: rows, market: "national", marketName: "전국 도매 평균",
    source: "aT 전국 도매시장 낙찰가 (반입량 가중평균)",
  };
}
