/* ── aT '농산물 품목별 도매정보' CSV → 시장별 캐시 흡수 ──────────────────
   data.go.kr 공개 CSV(경매일자·도매시장코드·품목·포장·물량(kg)·낙찰금액)를
   .cache/katmarket/<cropId>/<market>/<iso>.json 로 적재해 API 콜 없이 과거
   구간(2024 상반기 등)을 채운다.
   한계: CSV엔 '품종'·'등급'이 없어 중분류=품목인 것만(소분류 필요한 청양·애호박·
   상추 등 제외), 가격은 등급무관 blended 원/kg(낙찰금액합÷물량합). 실 API 등급
   데이터는 절대 덮어쓰지 않는다(source에 CSV 없는 파일은 스킵).
   사용:  node server/ingest-wholesale-csv.js "data/…품목별 도매정보_20240701.csv" */
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import { CROPS } from "./crops.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const csvPath = process.argv[2] || "data/한국농수산식품유통공사_농산물 품목별 도매정보_20240701.csv";
const abs = path.isAbsolute(csvPath) ? csvPath : path.join(ROOT, csvPath);
if (!fs.existsSync(abs)) { console.error(`CSV 없음: ${abs}`); process.exit(1); }

// CSV 품목코드(대+중, 앞0 제거) → cropId. 소분류가 필요한 품목은 제외(중분류 뭉침).
const codeToCrop = {};
const skipped = [];
for (const [id, c] of Object.entries(CROPS)) {
  if (c.small) { skipped.push(`${c.name}(${id})`); continue; }
  codeToCrop[String(Number(c.large + c.middle))] = id;
}
console.log(`[ingest] ${csvPath}`);
console.log(`[ingest] 대상 ${Object.keys(codeToCrop).length}품목 · 제외(소분류) ${skipped.length}품목: ${skipped.join(", ")}`);

// agg[cropId][market][iso] = { amt, vol, rows }
const agg = {};
let total = 0, matched = 0, malformed = 0;

const rl = readline.createInterface({ input: fs.createReadStream(abs, { encoding: "utf8" }), crlfDelay: Infinity });
let first = true;
for await (const raw of rl) {
  if (first) { first = false; continue; } // 헤더
  const line = raw.replace(/^﻿/, "").replace(/\r$/, "");
  if (!line) continue;
  total += 1;
  const p = line.split(",");
  if (p.length !== 9) { malformed += 1; continue; }
  const [date, mktCode, , itemCode, , , , volStr, amtStr] = p;
  const cropId = codeToCrop[String(Number(itemCode))];
  if (!cropId) continue;
  const vol = Number(volStr), amt = Number(amtStr);
  if (!(vol > 0) || !(amt > 0) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
  matched += 1;
  const byMkt = (agg[cropId] = agg[cropId] || {});
  const byDate = (byMkt[mktCode] = byMkt[mktCode] || {});
  const cell = (byDate[date] = byDate[date] || { amt: 0, vol: 0, rows: 0 });
  cell.amt += amt; cell.vol += vol; cell.rows += 1;
}
console.log(`[ingest] 파싱 ${total}행 · 매칭 ${matched}행 · 형식오류 ${malformed}행`);

let written = 0, keptApi = 0;
const stamp = new Date().toISOString();
for (const [cropId, byMkt] of Object.entries(agg)) {
  for (const [market, byDate] of Object.entries(byMkt)) {
    const dir = path.join(ROOT, ".cache", "katmarket", cropId, market);
    fs.mkdirSync(dir, { recursive: true });
    for (const [iso, cell] of Object.entries(byDate)) {
      const file = path.join(dir, `${iso}.json`);
      // 실 API 등급 데이터가 이미 있으면 절대 덮지 않음.
      if (fs.existsSync(file)) {
        try { if (!/CSV/.test(JSON.parse(fs.readFileSync(file, "utf8")).source || "")) { keptApi += 1; continue; } } catch { /* 재작성 */ }
      }
      const vwapPerKg = Math.round(cell.amt / cell.vol);
      const result = {
        asOf: iso, cropId, market, basis: "등급무관",
        tradeCount: cell.rows, rawCount: cell.rows,
        gradePrices: [{ grade: "전체", vwapPerKg, lowPerKg: null, highPerKg: null, volumeKg: Math.round(cell.vol), volumeShare: 100, tradeCount: cell.rows }],
        source: "aT 농산물 품목별 도매정보 CSV (등급무관·원/kg blended)", fetchedAt: stamp,
      };
      fs.writeFileSync(file, JSON.stringify(result));
      written += 1;
    }
  }
}
console.log(`[ingest] 완료 · 파일 ${written}개 작성 · API데이터 보존 스킵 ${keptApi}개 · 품목 ${Object.keys(agg).length}개`);
