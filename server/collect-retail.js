/* ── KAMIS 소매가격 일일 수집기 (KAMIS 버전) ──────────────────────────────
   dailyPriceByCategoryList(소매 01) 부류 4개(식량·채소·특용·과일)를 날짜별로 받아
   .cache/kamis-retail/<date>.json 에 원본 행 그대로 저장한다(전국 평균만, 행에 cat 추가).
   백필도 같은 조회를 과거 날짜로 반복한다(60일=240호출) — 별도 이력 API는 품종이 계절마다
   바뀌어 시계열이 섞이므로 쓰지 않는다. 주말·공휴일은 직전 조사일 값이나 '-'가 온다 →
   값 있는 행이 하나도 없으면 파일을 쓰지 않는다. 조사일은 행의 day1에서 읽는다(retail.js).
   사용:  node --use-system-ca server/collect-retail.js [end=YYYY-MM-DD] [days=3]
   (end 는 항상 새로 받고, 그 전 날짜는 파일이 있으면 건너뛴다. aT 일일 한도와 무관.) */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./wholesale.js";
import { RETAIL_CACHE_DIR, parseAsOf, retailNum } from "./retail.js";

loadEnv();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, RETAIL_CACHE_DIR);
const KAMIS_URL = "http://www.kamis.or.kr/service/price/xml.do";
const CATS = ["100", "200", "300", "400"]; // 식량작물·채소류·특용작물·과일류
const positional = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
const days = Math.min(400, Math.max(1, Number(positional[1]) || 3));
const PAUSE_MS = 300;

if (!process.env.KAMIS_CERT_KEY) { console.error("KAMIS_CERT_KEY 없음 (.env.local)"); process.exit(1); }

function kamisUrl(cat, regday) {
  const u = new URL(KAMIS_URL);
  u.searchParams.set("action", "dailyPriceByCategoryList");
  u.searchParams.set("p_cert_key", process.env.KAMIS_CERT_KEY);
  u.searchParams.set("p_cert_id", process.env.KAMIS_CERT_ID || "lim");
  u.searchParams.set("p_returntype", "json");
  u.searchParams.set("p_product_cls_code", "01"); // 소매
  u.searchParams.set("p_item_category_code", cat);
  u.searchParams.set("p_country_code", ""); // 전국 평균
  u.searchParams.set("p_regday", regday);
  u.searchParams.set("p_convert_kg_yn", "N"); // 이 액션에선 무시된다 — 환산은 retail.js
  return u.toString();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function isoDaysBack(endIso, n) {
  const out = [];
  const dt = new Date(`${endIso}T00:00:00Z`);
  for (let i = 0; i < n; i += 1) { out.push(dt.toISOString().slice(0, 10)); dt.setUTCDate(dt.getUTCDate() - 1); }
  return out;
}

async function fetchDay(regday) {
  const rows = [];
  for (const cat of CATS) {
    const res = await fetch(kamisUrl(cat, regday), { signal: AbortSignal.timeout(20000) });
    const text = await res.text();
    if (!res.ok) throw new Error(`KAMIS HTTP ${res.status}(${cat}): ${text.slice(0, 80)}`);
    let j; try { j = JSON.parse(text); } catch { throw new Error(`KAMIS 응답이 JSON이 아님(${cat}): ${text.slice(0, 80)}`); }
    // 성공은 data.error_code "000". 키 오류·한도 초과는 다른 코드가 오는데 item이 비어 "값 없음"으로 오인되면 안 된다.
    const code = j?.data?.error_code;
    if (code && code !== "000") throw new Error(`KAMIS error_code ${code}(${cat}): ${String(j?.data?.message || text).slice(0, 80)}`);
    const items = Array.isArray(j?.data?.item) ? j.data.item : [];
    for (const it of items) rows.push({ cat, ...it });
    await sleep(PAUSE_MS);
  }
  return rows;
}

async function main() {
  fs.mkdirSync(DIR, { recursive: true });
  const dates = isoDaysBack(end, days);
  console.log(`[retail] KAMIS 소매 · ${dates[dates.length - 1]} ~ ${end} (${days}일) · 부류 ${CATS.length}`);
  let saved = 0, skipped = 0, empty = 0, failed = 0;
  for (const date of dates) {
    const file = path.join(DIR, `${date}.json`);
    if (date !== end && fs.existsSync(file)) { skipped += 1; continue; }
    try {
      const rows = await fetchDay(date);
      // 그 날짜 조사분만 저장한다. 공표(오후) 전에 오늘을 요청하면 직전 조사일 값이 day1="(어제)"로 온다 —
      // 그걸 오늘 파일로 쓰면 다음 실행이 "있으니 건너뜀"으로 오늘 조사를 영영 놓친다. 주말·휴일도 같은 이유로 생략.
      const priced = rows.filter((r) => retailNum(r.dpr1) != null && parseAsOf(r.day1, date) === date).length;
      if (!priced) { empty += 1; console.log(`  ${date}  값 없음(주말·공휴일·미공표)`); failed = 0; continue; }
      fs.writeFileSync(file, JSON.stringify({ regday: date, fetchedAt: new Date().toISOString(), rows }));
      saved += 1; failed = 0;
      console.log(`  ${date}  ${rows.length}행 · 값 ${priced}행`);
    } catch (e) {
      failed += 1; console.log(`  ${date}  실패: ${e.message}`);
      if (failed >= 5) { console.log("  → 연속 실패 5회(키·한도·네트워크 의심), 중단"); break; }
    }
  }
  console.log(`[retail] 완료 · 저장 ${saved} · 건너뜀 ${skipped} · 값없음 ${empty} · 실패 ${failed}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
