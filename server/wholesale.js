/* ── 공영도매시장 실거래 수집·집계 공용 모듈 ────────────────────────────
   index.js(API 서버)와 collect.js(수집 스크립트)가 공유한다.
   · 업스트림 호출(data.go.kr B552845 katRealTime2/trades2)
   · 하루치 거래 → 시장별 요약 + 일봉 바 + 30분봉 + 최근체결
   · 과거일 요약은 디스크에 영구 캐시(경락 확정 후 값이 바뀌지 않음)     */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARKET_BASE = "https://apis.data.go.kr/B552845";
const CACHE_DIR = path.join(root, ".cache", "wholesale");
// 청양고추: 대분류 12 · 중분류 05 · 소분류 01
export const CHEONGYANG = { large: "12", middle: "05", small: "01", name: "청양" };

let envLoaded = false;
export function loadEnv() {
  if (envLoaded) return;
  envLoaded = true;
  for (const filename of [".env.local", ".env"]) {
    const file = path.join(root, filename);
    if (!fs.existsSync(file)) continue;
    for (const rawLine of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const sep = line.indexOf("=");
      if (sep < 1) continue;
      const key = line.slice(0, sep).trim();
      const value = line.slice(sep + 1).trim().replace(/^['"]|['"]$/g, "");
      if (!(key in process.env)) process.env[key] = value;
    }
  }
}

// ── HTTP ────────────────────────────────────────────────────────────────
const memCache = new Map();
const TTL = () => Number(process.env.AGRIBOARD_CACHE_TTL_SECONDS || 300) * 1000;

function requestText(url, redirects = 0) {
  return new Promise((resolve, reject) => {
    const client = url.startsWith("https:") ? https : http;
    const request = client.get(url, { headers: { Accept: "application/json", "User-Agent": "Agriboard/0.1" } }, (response) => {
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location && redirects < 3) {
        response.resume();
        requestText(new URL(response.headers.location, url).toString(), redirects + 1).then(resolve, reject);
        return;
      }
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => (response.statusCode >= 200 && response.statusCode < 300 ? resolve(body) : reject(new Error(`Upstream HTTP ${response.statusCode}`))));
    });
    request.setTimeout(15000, () => request.destroy(new Error("timeout")));
    request.on("error", reject);
  });
}

export async function cachedJson(url) {
  const hit = memCache.get(url);
  if (hit && hit.expiresAt > Date.now()) return hit.value;
  const value = JSON.parse(await requestText(url));
  memCache.set(url, { value, expiresAt: Date.now() + TTL() });
  return value;
}

export function marketKey() {
  return process.env.DATAGO_ORIGIN_KEY || process.env.AT_REALTIME_KEY || process.env.DATAGO_MARKET_KEY2 || process.env.DATAGO_MARKET_KEY;
}

// ── 파싱·정규화 ──────────────────────────────────────────────────────────
export function itemsOf(payload) {
  const body = payload?.response?.body ?? payload?.body ?? payload;
  const items = body?.items?.item ?? body?.items ?? body?.data ?? [];
  return Array.isArray(items) ? items : items ? [items] : [];
}
export function numberOf(value) {
  const parsed = Number(String(value ?? "").replaceAll(",", ""));
  return Number.isFinite(parsed) ? parsed : null;
}
export function normalizeTrade(item) {
  return {
    settledDate: item.trd_clcln_ymd ?? item.scsbd_dt ?? item.trd_ymd ?? null,
    auctionedAt: item.scsbd_dtm ?? item.scsbd_dt ?? null,
    marketCode: item.whsl_mrkt_cd ?? null, marketName: item.whsl_mrkt_nm ?? null,
    corporationName: item.corp_nm ?? null,
    gradeName: item.grd_nm ?? null, packageName: item.pkg_nm ?? null, originName: item.plor_nm ?? null,
    quantity: numberOf(item.qty), auctionPrice: numberOf(item.scsbd_prc),
    unitWeight: numberOf(item.unit_wght ?? item.unit_qty),
  };
}

// kg 단가가 전체 중앙값의 0.1~10배인 거래만 채택(이상치 제거)
export function filterTradeOutliers(trades) {
  const candidates = trades.filter((t) => t.auctionPrice > 0 && t.unitWeight > 0 && t.quantity > 0);
  const unitPrices = candidates.map((t) => t.auctionPrice / t.unitWeight).sort((a, b) => a - b);
  const median = unitPrices.length ? unitPrices[Math.floor(unitPrices.length / 2)] : 0;
  const accepted = median ? candidates.filter((t) => {
    const u = t.auctionPrice / t.unitWeight;
    return u >= median / 10 && u <= median * 10;
  }) : candidates;
  return { accepted, excludedCount: trades.length - accepted.length, medianPerKg: Math.round(median) };
}

export function summarizeWholesaleMarkets(trades) {
  const quality = filterTradeOutliers(trades.filter((t) => t.marketCode));
  const groups = new Map();
  for (const t of quality.accepted) {
    const g = groups.get(t.marketCode) || { marketCode: t.marketCode, marketName: t.marketName, asOf: t.settledDate, totalPrice: 0, volumeKg: 0, tradeCount: 0, packages: new Map() };
    const weight = t.quantity * t.unitWeight;
    const amount = t.quantity * t.auctionPrice;
    g.totalPrice += amount; g.volumeKg += weight; g.tradeCount += 1;
    const unit = `${t.unitWeight}kg ${t.packageName || ""}`.trim();
    const pg = g.packages.get(unit) || { packageUnit: unit, weight: 0, amount: 0, quantity: 0 };
    pg.weight += weight; pg.amount += amount; pg.quantity += t.quantity;
    g.packages.set(unit, pg);
    groups.set(t.marketCode, g);
  }
  const markets = [...groups.values()].map((g) => {
    const dominant = [...g.packages.values()].sort((a, b) => b.weight - a.weight)[0];
    return {
      marketCode: g.marketCode, marketName: g.marketName, asOf: g.asOf,
      tradeCount: g.tradeCount, volumeKg: Math.round(g.volumeKg * 10) / 10,
      vwapPerKg: Math.round(g.totalPrice / g.volumeKg),
      averagePackagePrice: dominant?.quantity ? Math.round(dominant.amount / dominant.quantity) : null,
      packageUnit: dominant?.packageUnit || null,
    };
  }).sort((a, b) => b.vwapPerKg - a.vwapPerKg);
  return { markets, accepted: quality.accepted, excludedCount: quality.excludedCount, medianPerKg: quality.medianPerKg };
}

// 등급별 거래량 가중평균가(VWAP)·가격범위·거래량·체결건수
export function summarizeGradePrices(trades) {
  const groups = new Map();
  for (const trade of trades) {
    const grade = String(trade.gradeName || "등급 미상").trim();
    const weight = trade.quantity * trade.unitWeight;
    const amount = trade.quantity * trade.auctionPrice;
    const unitPrice = trade.auctionPrice / trade.unitWeight;
    if (!weight || !Number.isFinite(unitPrice)) continue;
    const group = groups.get(grade) || { grade, amount: 0, volumeKg: 0, tradeCount: 0, lowPerKg: Infinity, highPerKg: 0 };
    group.amount += amount;
    group.volumeKg += weight;
    group.tradeCount += 1;
    group.lowPerKg = Math.min(group.lowPerKg, unitPrice);
    group.highPerKg = Math.max(group.highPerKg, unitPrice);
    groups.set(grade, group);
  }
  const totalVolume = [...groups.values()].reduce((sum, group) => sum + group.volumeKg, 0);
  const order = ["특", "상", "보통", "중", "하", "등외", "등급 미상"];
  return [...groups.values()]
    .map((group) => ({
      grade: group.grade,
      vwapPerKg: Math.round(group.amount / group.volumeKg),
      lowPerKg: Math.round(group.lowPerKg),
      highPerKg: Math.round(group.highPerKg),
      volumeKg: Math.round(group.volumeKg * 10) / 10,
      volumeShare: totalVolume ? +((group.volumeKg / totalVolume) * 100).toFixed(1) : 0,
      tradeCount: group.tradeCount,
    }))
    .sort((a, b) => {
      const ai = order.indexOf(a.grade), bi = order.indexOf(b.grade);
      return (ai < 0 ? order.length : ai) - (bi < 0 ? order.length : bi) || b.volumeKg - a.volumeKg;
    });
}

// 하루치 accepted 거래 → 일봉 바. 개별 체결(등급·소포장 혼재)의 극단 단가를
// 그대로 쓰면 wick이 과도하므로, 30분 버킷 VWAP으로 시·고·저·종을 잡는다.
export function summarizeDailyBar(accepted, date) {
  const rows = accepted
    .map((t) => ({ p: t.auctionPrice / t.unitWeight, w: t.quantity * t.unitWeight, amt: t.quantity * t.auctionPrice, at: String(t.auctionedAt || "") }))
    .filter((x) => Number.isFinite(x.p) && x.w > 0);
  if (!rows.length) return null;
  const totalW = rows.reduce((s, x) => s + x.w, 0);
  const totalAmt = rows.reduce((s, x) => s + x.amt, 0);
  const vwap = Math.round(totalAmt / totalW);
  const buckets = new Map();
  for (const x of rows) {
    const ts = Date.parse(x.at.replace(" ", "T") + "+09:00");
    const key = Number.isFinite(ts) ? Math.floor(ts / 1800000) : 0;
    const b = buckets.get(key) || { amt: 0, w: 0 };
    b.amt += x.amt; b.w += x.w;
    buckets.set(key, b);
  }
  const ordered = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([, b]) => b.amt / b.w);
  return {
    date, vwap,
    open: Math.round(ordered[0]), close: Math.round(ordered.at(-1)),
    high: Math.round(Math.max(...ordered)), low: Math.round(Math.min(...ordered)),
    volumeKg: Math.round(totalW * 10) / 10, tradeCount: rows.length,
  };
}

// ── 업스트림 URL ─────────────────────────────────────────────────────────
// codes: { large, middle, small? } — small 을 생략하면 중분류 전체 품종을 집계
function tradesUrl(dateISO, page, codes = CHEONGYANG) {
  const key = marketKey();
  if (!key) throw new Error("MARKET_KEY_MISSING");
  const target = new URL(`${MARKET_BASE}/katRealTime2/trades2`);
  target.searchParams.set("serviceKey", key);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", String(page));
  target.searchParams.set("numOfRows", "1000");
  target.searchParams.set("cond[trd_clcln_ymd::EQ]", dateISO);
  target.searchParams.set("cond[gds_lclsf_cd::EQ]", codes.large);
  target.searchParams.set("cond[gds_mclsf_cd::EQ]", codes.middle);
  if (codes.small) target.searchParams.set("cond[gds_sclsf_cd::EQ]", codes.small);
  return target.toString();
}

// ── 디스크 캐시(품목별 하위 폴더) ─────────────────────────────────────────
function dayCachePath(dateISO, cropId = "cheongyang") { return path.join(CACHE_DIR, cropId, `${dateISO}.json`); }
export function readDayCache(dateISO, cropId) {
  try { return JSON.parse(fs.readFileSync(dayCachePath(dateISO, cropId), "utf8")); } catch { return null; }
}
export function writeDayCache(dateISO, value, cropId = "cheongyang") {
  fs.mkdirSync(path.join(CACHE_DIR, cropId), { recursive: true });
  fs.writeFileSync(dayCachePath(dateISO, cropId), JSON.stringify(value));
}

// ── 하루치 로드(캐시 우선) ───────────────────────────────────────────────
export async function loadWholesaleDay(dateISO, { fresh = false, light = false, codes = CHEONGYANG, cropId = "cheongyang", cacheOnly = false } = {}) {
  if (!fresh) {
    const cached = readDayCache(dateISO, cropId);
    if (cached?.gradePrices) return cached;
  }
  // 캐시전용(정적 덤프): 미스여도 라이브 조회하지 않고 빈 결과 반환(quota·시간 절약)
  if (cacheOnly) {
    return { asOf: dateISO, marketCount: 0, markets: [], dailyBar: null, gradePrices: [], recentTrades: [], tradeCount: 0, excludedCount: 0, source: "aT 전국 공영도매시장 실시간 경매정보", fetchedAt: new Date().toISOString() };
  }
  const trades = [];
  for (let page = 1; page <= 10; page += 1) {
    const rows = itemsOf(await cachedJson(tradesUrl(dateISO, page, codes))).map(normalizeTrade);
    trades.push(...rows);
    if (rows.length < 1000) break;
  }
  const summary = summarizeWholesaleMarkets(trades);
  const dailyBar = summarizeDailyBar(summary.accepted, dateISO);
  const recentTrades = light ? [] : summary.accepted
    .slice().sort((a, b) => String(b.auctionedAt).localeCompare(String(a.auctionedAt))).slice(0, 60)
    .map((t) => ({ auctionedAt: t.auctionedAt, marketName: t.marketName, corporationName: t.corporationName, gradeName: t.gradeName, packagePrice: t.auctionPrice, pricePerKg: Math.round(t.auctionPrice / t.unitWeight), quantity: t.quantity, volumeKg: Math.round(t.quantity * t.unitWeight * 10) / 10, unitWeight: t.unitWeight, packageName: t.packageName, originName: t.originName }));
  const result = {
    asOf: dateISO, marketCount: summary.markets.length, markets: summary.markets,
    dailyBar, gradePrices: summarizeGradePrices(summary.accepted), recentTrades,
    tradeCount: trades.length - summary.excludedCount, excludedCount: summary.excludedCount,
    source: "aT 전국 공영도매시장 실시간 경매정보", fetchedAt: new Date().toISOString(),
  };
  writeDayCache(dateISO, result, cropId);
  return result;
}

// ── 한국시간 기준 어제(YYYY-MM-DD) ───────────────────────────────────────
// 수집 스크립트의 기본 today는 UTC라 09시(KST) 이후엔 한국 '오늘'이 된다. 스크래퍼는 cache-first라
// 오늘을 긁으면 장중 부분 자료가 그대로 굳으므로, 예약작업은 이 값을 종료일로 쓴다.
export function kstYesterday(now = new Date()) {
  return new Date(now.getTime() + (9 - 24) * 3600000).toISOString().slice(0, 10);
}

// ── 영업일(주말 제외) 역순 목록 ──────────────────────────────────────────
export function businessDaysBack(endISO, count) {
  const out = [];
  const [y, m, d] = endISO.split("-").map(Number);
  const day = new Date(Date.UTC(y, m - 1, d));
  while (out.length < count) {
    const wd = day.getUTCDay();
    if (wd !== 0 && wd !== 6) out.unshift(day.toISOString().slice(0, 10));
    day.setUTCDate(day.getUTCDate() - 1);
  }
  return out;
}

// ── 평년(최근 N개년 동기간 평균) 오버레이 ────────────────────────────────
// series: [{date:'YYYY-MM-DD', price}] (여러 해). 각 날짜에 대해 직전 years년의
// 같은 월·일 ±windowDays 최근접 값을 평균해 평년값을 만든다. 직전 연도 데이터가
// 없으면 null. latest 는 평년값이 있는 가장 최근 날짜의 {현재가, 평년값, 사용연수}.
export function computeNormalSeries(series, { years = 5, windowDays = 7 } = {}) {
  const parsed = (series || [])
    .map((s) => { const [y, m, d] = String(s.date).split("-").map(Number); return { date: s.date, y, m, d, price: Number(s.price) }; })
    .filter((s) => Number.isFinite(s.price) && Number.isFinite(s.y));
  const byYear = new Map();
  for (const p of parsed) { if (!byYear.has(p.y)) byYear.set(p.y, []); byYear.get(p.y).push(p); }
  const dayMs = 86400000;
  function nearestInYear(Y, m, d) {
    const arr = byYear.get(Y);
    if (!arr) return null;
    const target = Date.UTC(Y, m - 1, d);
    let best = null, bestDiff = Infinity;
    for (const p of arr) {
      const diff = Math.abs(Date.UTC(p.y, p.m - 1, p.d) - target) / dayMs;
      if (diff <= windowDays && diff < bestDiff) { bestDiff = diff; best = p.price; }
    }
    return best;
  }
  const normalSeries = parsed.map((p) => {
    const vals = [];
    for (let k = 1; k <= years; k += 1) { const v = nearestInYear(p.y - k, p.m, p.d); if (v != null) vals.push(v); }
    return { date: p.date, normal: vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null, yearsUsed: vals.length };
  });
  let latest = null;
  for (let i = normalSeries.length - 1; i >= 0; i -= 1) {
    if (normalSeries[i].normal != null) { latest = { ...normalSeries[i], price: parsed[i].price }; break; }
  }
  return { normalSeries, latest };
}

// 사전 생성된 평년 baseline(.cache/normal/<crop>.json) 로드
export function loadNormalBaseline(cropId) {
  try { return JSON.parse(fs.readFileSync(path.join(root, ".cache", "normal", `${cropId}.json`), "utf8")); }
  catch { return null; }
}

// yearSeries(원/kg) 각 날짜에 baseline의 평년(원/kg, MM-DD 조회)을 매핑
export function normalFromBaseline(series, baseline) {
  const map = baseline?.perKgByMMDD || {};
  const normalSeries = (series || []).map((p) => {
    const hit = map[String(p.date).slice(5)]; // "MM-DD"
    return { date: p.date, normal: hit ? hit.perKg : null, yearsUsed: hit ? hit.yearsUsed : 0 };
  });
  let latest = null;
  for (let i = normalSeries.length - 1; i >= 0; i -= 1) {
    if (normalSeries[i].normal != null) { latest = { ...normalSeries[i], price: Number(series[i].price) }; break; }
  }
  return { normalSeries, latest };
}

// ── 30일 시계열 통계 ─────────────────────────────────────────────────────
export function historyStats(series) {
  if (!series.length) return null;
  // 최고·최저·평균은 일별 대표가(VWAP) 기준 — 일중 버킷 극단이 아니라 하루 단위로 본다.
  const vwaps = series.map((b) => b.vwap);
  const last = series.at(-1);
  const high = Math.max(...vwaps);
  const low = Math.min(...vwaps);
  const avg = Math.round(vwaps.reduce((s, v) => s + v, 0) / vwaps.length);
  const weekAgo = series.length >= 6 ? series[series.length - 6].vwap : series[0].vwap;
  return {
    days: series.length, high, low, avg,
    latestVwap: last.vwap, latestVolumeKg: last.volumeKg,
    weekChange: weekAgo ? ((last.vwap - weekAgo) / weekAgo) * 100 : 0,
    normalChange: avg ? ((last.vwap - avg) / avg) * 100 : 0,
  };
}
