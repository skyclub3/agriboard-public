/* ── KAMIS 소매가격(전국 평균) — 품목별 행 선택·환산·시계열 (KAMIS 버전) ────────
   수집기(collect-retail.js)가 날짜별로 쌓은 .cache/kamis-retail/<date>.json(부류별 일일 소매 원본 행)을
   품목 하나의 응답으로 접는다. 순수 함수(테스트 대상) + 캐시 읽기 I/O 하나.
   · 등급은 기본 상품(04). 포도·샤인(L과 24)·감귤(M과 15)처럼 상품이 없는 품목은 ranks로 덮는다.
   · 품종은 계절마다 바뀐다(사과 홍로→후지, 배추 고랭지→가을) → kinds 우선순위에서 값 있는 첫 행,
     없으면 같은 품목의 아무 품종(계절 폴백). 화면은 kind_name을 그대로 보여 준다.
   · 개수 단위(1포기·10개)는 kg 환산하지 않는다(가정 무게 금지). 무게 단위(g·kg)만 perKgFactor.
   · 조사일은 파일명이 아니라 행의 day1("당일 (09/10)")에서 읽는다 — 주말에 요청하면 직전 조사일 값이 온다. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const RETAIL_CACHE_DIR = ".cache/kamis-retail";
export const RETAIL_SOURCE = "KAMIS 소매가격(전국 평균)";
const DEFAULT_RANKS = ["04"]; // 상품
const SERIES_DAYS = 60;

// "5,633" → 5633 · "-"/""/null → null
export function retailNum(s) {
  if (s == null) return null;
  if (typeof s === "number") return Number.isFinite(s) ? s : null;
  const t = String(s).replace(/,/g, "").trim();
  if (!t || t === "-") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

// "당일 (09/10)" + 요청일 → "2026-09-10". 월/일이 요청일보다 뒤면 전년(연말 넘김).
export function parseAsOf(day1, regday) {
  const m = String(day1 || "").match(/\((\d{1,2})\/(\d{1,2})\)/);
  if (!m) return null;
  const [ry, rm, rd] = String(regday).split("-").map(Number);
  let y = ry;
  const mm = Number(m[1]), dd = Number(m[2]);
  if (mm > rm || (mm === rm && dd > rd)) y -= 1;
  return `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

// "100g"→10, "1kg"→1, "2kg"→0.5 · 개수 단위 → null
export function perKgFactor(unit) {
  const m = String(unit || "").trim().match(/^([\d.]+)\s*(kg|g)$/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!n) return null;
  return m[2].toLowerCase() === "kg" ? 1 / n : 1000 / n;
}

// 변동률(소수 1자리). 기준이 없거나 0 이하이면 null.
export function pct(cur, base) {
  if (cur == null || base == null || !(base > 0)) return null;
  return Math.round(((cur - base) / base) * 1000) / 10;
}

function matchesItem(r, retail) {
  if (String(r.cat) !== String(retail.cat)) return false;
  if (retail.item) return String(r.item_code) === String(retail.item);
  return retail.itemName ? r.item_name === retail.itemName : false;
}

// 같은 품목 행 중 ranks 순 → kinds 순 → dpr1 있는 첫 행.
// kinds 밖 품종은 기본적으로 **고르지 않는다** — KAMIS item 코드를 두 품목이 공유한다(214 청상추/적상추,
// 246 대파/쪽파, 414 포도/샤인머스켓, 242 청양/풋고추). 아무 품종이나 고르면 쪽파 상세에 대파 값이 뜬다.
// 품종이 진짜 계절 교체되는 품목(사과 홍로→후지, 배추 고랭지→가을)만 anyKind: true 로 옵트인.
// kinds 자체가 없으면(itemName 선택 품목) 그 품목의 모든 품종이 후보.
export function pickRetailRow(rows, retail) {
  const ranks = retail.ranks?.length ? retail.ranks : DEFAULT_RANKS;
  const kinds = retail.kinds || [];
  const strict = kinds.length > 0 && !retail.anyKind;
  const cands = (rows || []).filter((r) => matchesItem(r, retail) && ranks.includes(String(r.rank_code))
    && (!strict || kinds.includes(String(r.kind_code))));
  const order = (r) => {
    const ki = kinds.indexOf(String(r.kind_code));
    return [ranks.indexOf(String(r.rank_code)), ki < 0 ? kinds.length : ki];
  };
  cands.sort((a, b) => { const [ar, ak] = order(a), [br, bk] = order(b); return ar - br || ak - bk; });
  return cands.find((r) => retailNum(r.dpr1) != null) || null;
}

// 일별 파일 → {date(조사일), price}[] 오름차순. 같은 조사일은 최신 파일이 이긴다. 마지막 조사일부터 days일 창.
export function retailSeries(dayFiles, retail, { days = SERIES_DAYS } = {}) {
  const byDate = new Map();
  const files = [...(dayFiles || [])].sort((a, b) => (a.regday < b.regday ? 1 : -1)); // 최신 먼저
  for (const f of files) {
    const r = pickRetailRow(f.rows, retail);
    if (!r) continue;
    const date = parseAsOf(r.day1, f.regday) || f.regday;
    if (!byDate.has(date)) byDate.set(date, retailNum(r.dpr1));
  }
  const pts = [...byDate.entries()].map(([date, price]) => ({ date, price })).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!pts.length) return pts;
  const last = Date.parse(pts[pts.length - 1].date);
  return pts.filter((p) => (last - Date.parse(p.date)) / 86400000 < days);
}

export function staleDaysOf(asOf, today) {
  if (!asOf || !today) return null;
  const d = Math.round((Date.parse(today) - Date.parse(asOf)) / 86400000);
  return d > 0 ? d : 0;
}

// 품목 응답. 최신 파일부터 값 있는 행을 찾는다(월요일 새벽엔 당일 행이 '-'라 전 파일로).
export function buildRetail(cropId, retail, dayFiles, today) {
  const files = [...(dayFiles || [])].sort((a, b) => (a.regday < b.regday ? 1 : -1));
  let picked = null, regday = null;
  for (const f of files) {
    const r = pickRetailRow(f.rows, retail);
    if (r) { picked = r; regday = f.regday; break; }
  }
  if (!picked) return null;
  const asOf = parseAsOf(picked.day1, regday) || regday;
  const price = retailNum(picked.dpr1);
  const factor = perKgFactor(picked.unit);
  const normal = retailNum(picked.dpr7);
  // 비교 기준값(그때 가격)도 함께 낸다 — 화면이 "+3.7%" 옆에 "그때 1,162원"을 적는다. 단위는 소매 조사 단위 그대로.
  const prevDay = retailNum(picked.dpr2), prevWeek = retailNum(picked.dpr3), prevMonth = retailNum(picked.dpr5), prevYear = retailNum(picked.dpr6);
  return {
    cropId,
    source: RETAIL_SOURCE,
    asOf,
    kindName: picked.kind_name,
    rankName: picked.rank,
    unit: picked.unit,
    price,
    perKgFactor: factor,
    pricePerKg: factor ? Math.round(price * factor) : null,
    d1: pct(price, prevDay),
    d7: pct(price, prevWeek),
    d30: pct(price, prevMonth),
    d365: pct(price, prevYear),
    prevDay, prevWeek, prevMonth, prevYear,
    normal,
    normalPct: pct(price, normal),
    series: retailSeries(files, retail),
    staleDays: staleDaysOf(asOf, today),
  };
}

// .cache/kamis-retail/*.json 최신 maxFiles개(최신 순). 파일명 YYYY-MM-DD.json = 사전순이 시간순.
export function readRetailDays(rootDir = root, maxFiles = 70) {
  const dir = path.join(rootDir, RETAIL_CACHE_DIR);
  if (!fs.existsSync(dir)) return [];
  const names = fs.readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort().reverse().slice(0, maxFiles);
  const out = [];
  for (const n of names) {
    try { out.push(JSON.parse(fs.readFileSync(path.join(dir, n), "utf8"))); } catch { /* 깨진 파일은 건너뜀 */ }
  }
  return out;
}
