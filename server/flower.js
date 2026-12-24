/* ── 화훼공판장 경매(flower.at.or.kr) — 장미·국화 일일 대표가·등급 ──────────
   청과(aT B552845)와 완전 별도 시스템. 양재 등 화훼공판장 경매를 일일·품종·등급별로
   제공한다. 여기선 한 품목(장미/국화)의 하루치를 물량가중 원/속 대표가 + 등급 특/상으로
   집계하고 과거일은 캐시한다. 단위는 원/속(청과의 원/상자와 다름).                */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./wholesale.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "https://flower.at.or.kr/api/returnData.api";
// flowerId → pumName(API 품목명). 절화(flowerGubn=1)만.
const FLOWERS = { rose: "장미", chrys: "국화", gerbera: "거베라" };
export const FLOWER_IDS = Object.keys(FLOWERS);
export function flowerName(flowerId) { return FLOWERS[flowerId] || null; }

export function flowerKey() { loadEnv(); return process.env.FLOWER_API_KEY || ""; }

// 화훼 등급 접기: 특1~3→특, 상1~3→상, 그 외(보/무등급 등 소량)→제외.
function gradeFamily(lvNm) {
  const s = String(lvNm || "").trim();
  if (s.startsWith("특")) return "특";
  if (s.startsWith("상")) return "상";
  return null;
}

// API 행 목록(하루치) → 물량가중 원/속 대표가 + 등급 특/상 집계. 순수함수(테스트 대상).
export function aggregateFlowerDay(items, { asOf, flowerId, pumName } = {}) {
  let totQty = 0, totAmt = 0;
  const fam = new Map(); // 등급 → {amt, qty}
  for (const it of items || []) {
    const q = Number(it.totQty) || 0, a = Number(it.totAmt) || 0;
    if (q <= 0 || a <= 0) continue;
    totQty += q; totAmt += a;
    const g = gradeFamily(it.lvNm);
    if (!g) continue;
    const cur = fam.get(g) || { amt: 0, qty: 0 };
    cur.amt += a; cur.qty += q; fam.set(g, cur);
  }
  const gradePrices = ["특", "상"].filter((g) => fam.has(g)).map((g) => {
    const { amt, qty } = fam.get(g);
    return { grade: g, vwapPerBunch: Math.round(amt / qty), volumeBunch: Math.round(qty), volumeShare: totQty ? +((qty / totQty) * 100).toFixed(1) : 0 };
  });
  return {
    asOf, flowerId, pumName,
    headlinePerBunch: totQty ? Math.round(totAmt / totQty) : null,
    gradePrices, totalBunch: Math.round(totQty), rowCount: (items || []).length,
    source: "aT 화훼공판장 경매 (flower.at.or.kr)",
  };
}

async function fetchFlowerPage(iso, pumName, page) {
  const key = flowerKey();
  if (!key) throw new Error("FLOWER_API_KEY_MISSING");
  const u = new URL(BASE);
  u.searchParams.set("kind", "f001");
  u.searchParams.set("serviceKey", key);
  u.searchParams.set("dataType", "json");
  u.searchParams.set("baseDate", iso);        // YYYY-MM-DD
  u.searchParams.set("flowerGubn", "1");      // 절화
  u.searchParams.set("pumName", pumName);
  u.searchParams.set("countPerPage", "1000");
  u.searchParams.set("currentPage", String(page));
  const r = await fetch(u, { signal: AbortSignal.timeout(20000) });
  const text = await r.text();
  // 호출 한도에 걸리면 200 OK로 'Error Page' HTML을 준다(JSON 아님). 그대로 JSON.parse하면
  // 날짜마다 "Unexpected token '<'"가 되어 원인이 안 보인다 → 한도로 구분해 올린다.
  if (!text.trimStart().startsWith("{")) throw new Error("FLOWER_API_BLOCKED");
  const j = JSON.parse(text);
  return j.response?.items || [];
}

function cacheDir(flowerId) { return path.join(root, ".cache", "flower", flowerId); }
function cachePath(flowerId, iso) { return path.join(cacheDir(flowerId), `${iso}.json`); }
export function readFlowerCache(iso, flowerId = "rose") {
  try { return JSON.parse(fs.readFileSync(cachePath(flowerId, iso), "utf8")); } catch { return null; }
}

// 캐시 디렉터리에서 거래 있는 일자별 집계를 날짜 오름차순으로. 캐시 전용(엔드포인트용).
export function loadFlowerSeries(flowerId, { root: rootDir = root } = {}) {
  const dir = path.join(rootDir, ".cache", "flower", flowerId);
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  const out = [];
  for (const name of names.sort()) {
    if (!name.endsWith(".json")) continue;
    try { const j = JSON.parse(fs.readFileSync(path.join(dir, name), "utf8")); if (j.headlinePerBunch != null) out.push(j); } catch { /* skip */ }
  }
  return out;
}

/* ── 동기평년(같은 시기 과거연도) ────────────────────────────────────────
   청과의 katmarket.js loadSeasonNormal과 **같은 규칙**이다: 기준일의 ±7일 창을
   과거 5개년에서 긁어 물량가중 평균. 규칙이 다르면 같은 화면에서 청과 행과 화훼 행의
   '평년'이 서로 다른 뜻이 된다.

   왜 창을 ±7일로 두나: 화훼 경매는 월·수·금이라 작년 같은 날짜가 경매일이 아닐 수 있다.
   창이 없으면 연도가 통째로 빠진다.
   왜 2개년 미만은 버리나: 한 해 값을 '평년'이라 부를 수는 없다(candle-bars.js
   seasonalNormalMap과 같은 기준). 거베라는 2024년 수집 구멍이 있어 이 가드에 걸릴 수 있다.
   극소물량 잔여거래일은 여기서도 뺀다 — 200속짜리가 평년을 끌어내린다.                */
export function flowerSeasonNormal(flowerId, refIso, { root: rootDir = root, years = 5, windowDays = 7, minYears = 2 } = {}) {
  if (!refIso) return null;
  const base = Date.parse(refIso);
  if (!Number.isFinite(base)) return null;
  const wanted = new Set();
  for (let back = 1; back <= years; back += 1) {
    for (let d = -windowDays; d <= windowDays; d += 1) {
      const dt = new Date(base + d * 86400000);
      dt.setUTCFullYear(dt.getUTCFullYear() - back);
      wanted.add(dt.toISOString().slice(0, 10));
    }
  }
  const all = representativeFlowerDays(loadFlowerSeries(flowerId, { root: rootDir }));
  const rows = all.filter((d) => wanted.has(d.asOf));
  if (!rows.length) return null;
  const yearsUsed = new Set(rows.map((r) => r.asOf.slice(0, 4))).size;
  if (yearsUsed < minYears) return null; // 1개년짜리를 '평년'이라 부르지 않는다
  let amt = 0, vol = 0;
  for (const r of rows) { const w = r.totalBunch > 0 ? r.totalBunch : 1; amt += r.headlinePerBunch * w; vol += w; }
  return { perBunch: Math.round(amt / vol), years: yearsUsed, days: rows.length };
}

/* ── 대표가 + 전일대비 ────────────────────────────────────────────────────
   화훼공판장은 정규 경매일 사이에 '잔여거래일'이 섞인다(장미 평소 16,000~20,000속인데
   2026-07-28은 310속뿐). 그 날의 대표가는 시장을 대표하지 못하는데도 직전 값이라는 이유로
   전일 기준이 되면 등락률이 +173%처럼 폭등한 것으로 보인다.
   → 물량이 중앙값의 10% 미만인 날은 비대표로 보고 대표가·전일 기준 양쪽에서 제외한다.
     절대 임계값이 아니라 '중앙값 상대'라, 물량이 원래 고르게 적은 시장은 잘려나가지 않는다. */
const THIN_VOLUME_RATIO = 0.1;

// 대표 거래일만 남긴다(순서 보존). 대표가·전일대비·상세 차트가 모두 이걸 기준으로 삼아
// 같은 날을 같게 판단하도록 한 곳에 둔다.
export function representativeFlowerDays(series) {
  const days = (series || []).filter((d) => d?.headlinePerBunch != null);
  if (!days.length) return [];
  const volumes = days.map((d) => Number(d.totalBunch)).filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b);
  if (!volumes.length) return days;
  const mid = volumes.length >> 1;
  const median = volumes.length % 2 ? volumes[mid] : (volumes[mid - 1] + volumes[mid]) / 2;
  const floor = median * THIN_VOLUME_RATIO;
  // 물량을 알 수 없는 날(구 캐시)은 판단 불가라 남긴다 — 근거 없이 데이터를 버리지 않는다.
  const solid = days.filter((d) => { const v = Number(d.totalBunch); return !Number.isFinite(v) || v >= floor; });
  return solid.length ? solid : days;
}

export function flowerHeadline(series) {
  const use = representativeFlowerDays(series);
  if (!use.length) return null;
  const last = use[use.length - 1];
  const prev = use.length >= 2 ? use[use.length - 2] : null;
  const changePercent = prev?.headlinePerBunch
    ? +(((last.headlinePerBunch - prev.headlinePerBunch) / prev.headlinePerBunch) * 100).toFixed(1)
    : null;
  // 전주 대비 — 홈·목록·관심이 쓰는 축. 청과(katmarket.js loadGarakHeadline)와 **같은 규칙**으로
  // 뽑는다: 7일 전(같은 요일) 이전의 가장 가까운 거래일. 규칙이 어긋나면 같은 화면의 청과 행과
  // 화훼 행이 서로 다른 기간을 비교하게 된다.
  // 이게 없어서 화훼가 홈에서 통째로 빠졌었다 — 홈 필터가 `d7 != null`을 요구한다.
  const weekAgo = new Date(Date.parse(last.asOf) - 7 * 86400000).toISOString().slice(0, 10);
  let wk = null;
  for (let i = use.length - 1; i >= 0; i -= 1) { if (use[i].asOf <= weekAgo) { wk = use[i]; break; } }
  const changePercentWeek = wk?.headlinePerBunch > 0
    ? +(((last.headlinePerBunch - wk.headlinePerBunch) / wk.headlinePerBunch) * 100).toFixed(1)
    : null;
  return {
    asOf: last.asOf,
    pricePerBunch: last.headlinePerBunch,
    changePercent,
    dir: changePercent == null ? "flat" : changePercent >= 0 ? "up" : "down",
    changePercentWeek, weekAgoPricePerBunch: wk ? wk.headlinePerBunch : null,
    dirWeek: changePercentWeek == null ? "flat" : changePercentWeek >= 0 ? "up" : "down",
  };
}

// 하루치 로드(캐시 우선). iso='YYYY-MM-DD', flowerId=rose|chrys. 총건수 필드가 없어
// 페이지가 countPerPage 미만일 때까지 반복(안전 캡 20페이지).
export async function loadFlowerDay(iso, { fresh = false, flowerId = "rose" } = {}) {
  if (!fresh) { const c = readFlowerCache(iso, flowerId); if (c?.gradePrices) return c; }
  const pumName = flowerName(flowerId);
  if (!pumName) throw new Error(`unknown flowerId: ${flowerId}`);
  const items = [];
  for (let page = 1; page <= 20; page += 1) {
    const rows = await fetchFlowerPage(iso, pumName, page);
    items.push(...rows);
    if (rows.length < 1000) break;
  }
  const result = { ...aggregateFlowerDay(items, { asOf: iso, flowerId, pumName }), fetchedAt: new Date().toISOString() };
  fs.mkdirSync(cacheDir(flowerId), { recursive: true });
  fs.writeFileSync(cachePath(flowerId, iso), JSON.stringify(result));
  return result;
}
