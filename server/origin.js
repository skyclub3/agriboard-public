/* ── 전국 산지공판장(originTrialHall) 등급별 경락 수집·집계 ─────────────
   공영도매(katRealTime2)에는 등급명이 없어 등급별 시세는 산지공판장에서 받는다.
   하루치 등급별 가격(특/상/보통/중/하)을 집계하고 과거일은 디스크에 캐시한다. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHEONGYANG, cachedJson, itemsOf, marketKey, numberOf } from "./wholesale.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CACHE_DIR = path.join(root, ".cache", "origin", "cheongyang");
const ORIGIN_BASE = "https://apis.data.go.kr/B552845/originTrialHall/dealings";

// 청양고추 취급 산지공판장 — 157곳 전수조사(2026-07 표본 6일)로 실거래 확인된 20곳. 물량순.
export const CHEONGYANG_ORIGIN_MARKETS = [
  ["2828200194", "무안농업협동조합"], ["6158204838", "밀양농협공판장지점"],
  ["6168223255", "제주시농협농산물공판장"], ["5058204356", "경주농협 공판장"],
  ["3048206353", "제천농협공판장"], ["4028210938", "전주농협공판장"],
  ["4018200719", "군산원예농업협동조합"], ["2268212268", "대관령원예농협공판사업소"],
  ["4078200833", "남원원협공판장"], ["6198200402", "서포농협(공판)"],
  ["4058200313", "김제원예농업협동조합공판장"], ["4118201281", "목포원예농업협동조합"],
  ["6138209929", "대곡농협월아지점"], ["5108204606", "김천농협공판장"],
  ["3088204847", "논산계룡농협농산물공판장"], ["6118204840", "거창사과원예농협"],
  ["6128201171", "통영농협 농산물공판장"], ["5118201956", "상주원예농협공판장"],
  ["6138211217", "금오농협진교지점(공판)"], ["3078200095", "공주농협공판장"],
];
export const GRADE_ORDER = ["특", "상", "보통", "중", "하", "등외", "등급 미상"];

function originUrl(ymd, marketCode) {
  // B552845 공용 키(marketKey: DATAGO_ORIGIN_KEY→AT_REALTIME_KEY→…). 도매시장 API와 동일 키로 인증됨.
  const key = marketKey();
  if (!key) throw new Error("MARKET_KEY_MISSING");
  const target = new URL(ORIGIN_BASE);
  target.searchParams.set("serviceKey", key);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", "1");
  target.searchParams.set("numOfRows", "1000");
  target.searchParams.set("cond[clcln_ymd::EQ]", ymd);
  target.searchParams.set("cond[trhl_cd::EQ]", marketCode);
  target.searchParams.set("cond[gds_lclsf_cd::EQ]", CHEONGYANG.large);
  target.searchParams.set("cond[gds_mclsf_cd::EQ]", CHEONGYANG.middle);
  target.searchParams.set("cond[gds_sclsf_cd::EQ]", CHEONGYANG.small);
  return target.toString();
}

function summarizeOriginMarket(code, fallbackName, payload) {
  const rows = itemsOf(payload);
  const unique = new Map();
  for (const row of rows) {
    const unitWeight = numberOf(row.unit_qty);
    if (!unitWeight || unitWeight <= 0) continue;
    const key = [row.spm_no, row.auctn_seq, row.auctn_seq2, row.scsbd_prc, row.qty, row.unit_qty].join("|");
    if (!unique.has(key)) unique.set(key, row);
  }
  let totalPrice = 0, totalWeight = 0;
  const gradeGroups = new Map();
  for (const row of unique.values()) {
    const rowPrice = numberOf(row.tot_prc) || 0;
    const rowWeight = numberOf(row.unit_tot_qty) || 0;
    totalPrice += rowPrice; totalWeight += rowWeight;
    if (rowWeight > 0) {
      const gradeName = row.grd_nm || "등급 미상";
      const unitPrice = rowPrice / rowWeight;
      const grade = gradeGroups.get(gradeName) || { grade: gradeName, totalPrice: 0, volumeKg: 0, tradeCount: 0, lowPerKg: Infinity, highPerKg: 0 };
      grade.totalPrice += rowPrice; grade.volumeKg += rowWeight; grade.tradeCount += 1;
      grade.lowPerKg = Math.min(grade.lowPerKg, unitPrice); grade.highPerKg = Math.max(grade.highPerKg, unitPrice);
      gradeGroups.set(gradeName, grade);
    }
  }
  if (!totalWeight) return null;
  const first = unique.values().next().value;
  return {
    marketCode: code, marketName: first?.trhl_nm || fallbackName, asOf: first?.clcln_ymd || null,
    tradeCount: unique.size, volumeKg: Math.round(totalWeight * 10) / 10, vwapPerKg: Math.round(totalPrice / totalWeight),
    gradePrices: [...gradeGroups.values()].map((g) => ({ grade: g.grade, vwapPerKg: Math.round(g.totalPrice / g.volumeKg), lowPerKg: Math.round(g.lowPerKg), highPerKg: Math.round(g.highPerKg), volumeKg: Math.round(g.volumeKg * 10) / 10, tradeCount: g.tradeCount })),
  };
}

// 여러 공판장 요약 → 전국 등급별 가중평균
function aggregateGrades(markets) {
  const gradeGroups = new Map();
  for (const market of markets) for (const row of market.gradePrices || []) {
    const grade = gradeGroups.get(row.grade) || { grade: row.grade, amount: 0, volumeKg: 0, tradeCount: 0, lowPerKg: Infinity, highPerKg: 0 };
    grade.amount += row.vwapPerKg * row.volumeKg; grade.volumeKg += row.volumeKg; grade.tradeCount += row.tradeCount;
    grade.lowPerKg = Math.min(grade.lowPerKg, row.lowPerKg); grade.highPerKg = Math.max(grade.highPerKg, row.highPerKg);
    gradeGroups.set(row.grade, grade);
  }
  const totalVol = [...gradeGroups.values()].reduce((s, g) => s + g.volumeKg, 0);
  return [...gradeGroups.values()].map((g) => ({
    grade: g.grade, vwapPerKg: Math.round(g.amount / g.volumeKg), lowPerKg: Math.round(g.lowPerKg), highPerKg: Math.round(g.highPerKg),
    volumeKg: Math.round(g.volumeKg * 10) / 10, volumeShare: totalVol ? +((g.volumeKg / totalVol) * 100).toFixed(1) : 0, tradeCount: g.tradeCount,
  })).sort((a, b) => {
    const ai = GRADE_ORDER.indexOf(a.grade), bi = GRADE_ORDER.indexOf(b.grade);
    return (ai < 0 ? GRADE_ORDER.length : ai) - (bi < 0 ? GRADE_ORDER.length : bi) || b.volumeKg - a.volumeKg;
  });
}

function cachePath(dateISO) { return path.join(CACHE_DIR, `${dateISO}.json`); }
export function readOriginCache(dateISO) { try { return JSON.parse(fs.readFileSync(cachePath(dateISO), "utf8")); } catch { return null; } }
function writeOriginCache(dateISO, value) { fs.mkdirSync(CACHE_DIR, { recursive: true }); fs.writeFileSync(cachePath(dateISO), JSON.stringify(value)); }

// 하루치 산지공판장 등급별 로드(캐시 우선). dateISO = 'YYYY-MM-DD'
export async function loadOriginDay(dateISO, { fresh = false } = {}) {
  if (!fresh) { const cached = readOriginCache(dateISO); if (cached?.gradePrices) return cached; }
  const ymd = dateISO.replaceAll("-", "");
  const results = await Promise.all(CHEONGYANG_ORIGIN_MARKETS.map(async ([code, name]) => {
    try { return summarizeOriginMarket(code, name, await cachedJson(originUrl(ymd, code))); } catch { return null; }
  }));
  const markets = results.filter(Boolean).sort((a, b) => b.vwapPerKg - a.vwapPerKg);
  const result = { asOf: ymd, marketCount: markets.length, gradePrices: aggregateGrades(markets), markets, source: "aT 전국 산지공판장 거래정보", fetchedAt: new Date().toISOString() };
  writeOriginCache(dateISO, result);
  return result;
}
