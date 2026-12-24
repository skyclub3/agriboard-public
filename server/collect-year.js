/* ── KAMIS 조사 도매가격 다년 수집 (청양고추) ────────────────────────────
   periodProductList로 최근 N년(기본 5년) 일별 도매가격(원/kg 환산)을 받아
   .cache/kamis/cheongyang-year.json 에 저장한다. 평년(최근 5개년 동기간 평균)
   대비 계산에 쓰이므로 5년 이상 권장.
   코드: 부류 200 · 품목 242(풋고추) · 품종 03(청양고추) · 등급 04(상품) · 도매 02
   사용: node --use-system-ca server/collect-year.js [endYYYY-MM-DD] [years=5]     */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cachedJson, loadEnv } from "./wholesale.js";

loadEnv();
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = "http://www.kamis.or.kr/service/price/xml.do";

function url(params) {
  const u = new URL(BASE);
  u.searchParams.set("p_cert_key", process.env.KAMIS_CERT_KEY);
  u.searchParams.set("p_cert_id", process.env.KAMIS_CERT_ID);
  u.searchParams.set("p_returntype", "json");
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

function minusDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - n);
  return dt.toISOString().slice(0, 10);
}

async function fetchRange(start, end, country) {
  const j = await cachedJson(url({
    action: "periodProductList", p_productclscode: "02",
    p_startday: start, p_endday: end,
    p_itemcategorycode: "200", p_itemcode: "242", p_kindcode: "03", p_productrankcode: "04",
    p_countrycode: country, p_convert_kg_yn: "Y",
  }));
  const rows = j?.data?.item ?? j?.data ?? j?.price ?? [];
  return Array.isArray(rows) ? rows : rows ? [rows] : [];
}

// KAMIS regday는 "MM/DD" 또는 "YYYY-MM-DD" — 범위(start~end)로 연도 복원
function toISO(regday, startISO, endISO) {
  const s = String(regday || "").trim();
  const full = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (full) return `${full[1]}-${full[2].padStart(2, "0")}-${full[3].padStart(2, "0")}`;
  const md = s.match(/(\d{1,2})[-/.](\d{1,2})/);
  if (!md) return null;
  const mm = md[1].padStart(2, "0"), dd = md[2].padStart(2, "0");
  const startY = Number(startISO.slice(0, 4)), endY = Number(endISO.slice(0, 4));
  // 같은 연도면 그대로, 걸쳐 있으면 월로 판단(시작월 이상이면 시작연도)
  const y = startY === endY ? startY : (Number(mm) >= Number(startISO.slice(5, 7)) ? startY : endY);
  return `${y}-${mm}-${dd}`;
}

async function main() {
  if (!process.env.KAMIS_CERT_KEY) { console.error("KAMIS 키 없음 (.env.local 확인)"); process.exit(1); }
  const end = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : "2026-07-13";
  const years = Math.min(10, Math.max(1, Number(process.argv[3]) || 5));
  const start = minusDays(end, years * 365);
  console.log(`[year] 청양고추 KAMIS 도매가격 · ${start} ~ ${end} (${years}년)`);

  // 분기 단위로 나눠 수집(장기 범위 제한 대비) + 전국(빈 코드) 우선, 없으면 서울(1101)
  const map = new Map();
  let country = "";
  const totalQuarters = years * 4;
  for (let q = totalQuarters; q >= 1; q -= 1) {
    const qEnd = minusDays(end, (q - 1) * 91);
    const qStart = minusDays(end, q * 91);
    let rows = await fetchRange(qStart, qEnd, country);
    if (!rows.length && country === "") { country = "1101"; rows = await fetchRange(qStart, qEnd, country); }
    for (const r of rows) {
      const iso = toISO(r.regday ?? r.regDay ?? r.day, qStart, qEnd);
      const price = Number(String(r.price ?? r.dpr1 ?? "").replaceAll(",", ""));
      if (iso && Number.isFinite(price) && price > 0) map.set(iso, price);
    }
  }

  const series = [...map.entries()].map(([date, price]) => ({ date, price })).sort((a, b) => a.date.localeCompare(b.date));
  if (!series.length) { console.log("[year] 데이터 없음 — 응답 구조를 확인하세요."); return; }

  const prices = series.map((s) => s.price);
  const out = {
    source: "KAMIS 농산물유통정보 (조사 도매가격, 원/kg 환산)",
    product: "청양고추", productcls: "02", itemcategory: "200", item: "242", kind: "03", rank: "04",
    country: country || "전국", start, end, days: series.length,
    stats: { high: Math.max(...prices), low: Math.min(...prices), avg: Math.round(prices.reduce((a, b) => a + b, 0) / prices.length) },
    fetchedAt: new Date().toISOString(), series,
  };
  const dir = path.join(root, ".cache", "kamis");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "cheongyang-year.json"), JSON.stringify(out));
  console.log(`[year] 저장 완료 · ${series.length}일 · 최저 ${out.stats.low} · 평균 ${out.stats.avg} · 최고 ${out.stats.high} 원/kg (${out.country})`);
  console.log(`  첫날 ${series[0].date} ${series[0].price} · 끝날 ${series.at(-1).date} ${series.at(-1).price}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
