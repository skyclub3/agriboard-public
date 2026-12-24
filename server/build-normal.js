/* ── 평년(平年) baseline 생성기 ──────────────────────────────────────────
   KAMIS 일별 도소매가격 CSV(1996~, CP949)에서 특정 품목의 최근 N개년 동기간
   '도매 상품' 가격을 뽑아 평년 baseline(달·일별 대표가)을 만든다.
   평년 = 최근 5개년 같은 월·일(±window) 도매 상품 가격 평균.

   Windows에 unzip CLI가 없을 수 있으므로 압축을 푼 CSV 폴더를 입력으로 받는다.
   사용:  node server/build-normal.js <csv폴더> [cropId=cheongyang] [normalYears=5] [endYear=2025]
   출력:  .cache/normal/<cropId>.json                                          */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cropOf, matchesKamis } from "./crops.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// CSV 컬럼(0-based)
const C = { date: 0, itemName: 9, kindName: 11, salesCls: 12, gradeName: 15, price: 16, wUnitSize: 19, wUnitName: 20 };

function parseArgs() {
  const [dir, cropId = "cheongyang", years, endY] = process.argv.slice(2);
  return { dir, cropId, normalYears: Math.min(10, Math.max(1, Number(years) || 5)), endYear: Number(endY) || 2025 };
}

async function main() {
  const { dir, cropId, normalYears, endYear } = parseArgs();
  if (!dir || !fs.existsSync(dir)) { console.error(`CSV 폴더를 찾을 수 없습니다: ${dir}`); process.exit(1); }
  const crop = cropOf(cropId);
  if (!crop) { console.error(`알 수 없는 품목: ${cropId}`); process.exit(1); }

  const files = fs.readdirSync(dir).filter((f) => f.toLowerCase().endsWith(".csv"))
    .filter((f) => { const y = Number((f.match(/(\d{4})/) || [])[1]); return y && y <= endYear && y >= endYear - normalYears; })
    .sort();
  if (!files.length) { console.error(`${dir}에 대상 연도 CSV가 없습니다.`); process.exit(1); }
  console.log(`[normal] ${crop.name}(${cropId}) 평년 baseline · 대상 ${files.length}개 파일 · 최근 ${normalYears}년(≤${endYear})`);

  // 일자별 원/kg 국내 대표값(도매 상품 시장 평균)
  const dailyKg = new Map();   // dateISO -> {sum,count}
  const unitTally = new Map(); // "size|name" -> count (대표 도매 단위 파악용)
  const decoder = new TextDecoder("euc-kr");

  for (const file of files) {
    let rows = 0, hits = 0;
    // euc-kr 바이트 스트림 → 수동 디코드(청크 경계의 멀티바이트 보존: stream:true + carry)
    await new Promise((resolve, reject) => {
      const stream = fs.createReadStream(path.join(dir, file));
      let carry = "";
      stream.on("data", (chunk) => {
        const text = carry + decoder.decode(chunk, { stream: true });
        const lines = text.split("\n");
        carry = lines.pop();
        for (const line of lines) { rows += 1; if (handleLine(line.replace(/\r$/, ""))) hits += 1; }
      });
      stream.on("end", () => { if (carry) { rows += 1; if (handleLine(carry.replace(/\r$/, ""))) hits += 1; } resolve(); });
      stream.on("error", reject);
    });
    console.log(`  ${file}: ${rows.toLocaleString()}행 · ${crop.name} 도매상품 ${hits.toLocaleString()}건`);
  }

  function handleLine(line) {
    if (!line || line.startsWith("가격등록일자")) return false;
    const f = line.split(",");
    if (f.length < 21) return false;
    if (f[C.salesCls] !== "2") return false;            // 도매만
    if (f[C.gradeName] !== "상품") return false;         // 상품 등급만(대표)
    const text = `${f[C.itemName] || ""} ${f[C.kindName] || ""}`;
    if (!matchesKamis(crop, text)) return false;
    const size = Number(f[C.wUnitSize]);
    const name = (f[C.wUnitName] || "").trim();
    const price = Number(f[C.price]);
    if (!/kg/i.test(name) || !(size > 0) || !(price > 0)) return false;
    const ymd = f[C.date];
    if (!/^\d{8}$/.test(ymd)) return false;
    const iso = `${ymd.slice(0, 4)}-${ymd.slice(4, 6)}-${ymd.slice(6, 8)}`;
    const perKg = price / size;
    const d = dailyKg.get(iso) || { sum: 0, count: 0 };
    d.sum += perKg; d.count += 1; dailyKg.set(iso, d);
    const uk = `${size}|${name}`;
    unitTally.set(uk, (unitTally.get(uk) || 0) + 1);
    return true;
  }

  if (!dailyKg.size) { console.error("[normal] 매칭 데이터가 없습니다. 품목 이름/폴더를 확인하세요."); process.exit(1); }

  // 대표 도매 단위(가장 흔한 size|name)
  const [domUnit] = [...unitTally.entries()].sort((a, b) => b[1] - a[1])[0][0].split("|");
  const dominantSize = Number(domUnit) || 1;
  const dominantName = [...unitTally.entries()].sort((a, b) => b[1] - a[1])[0][0].split("|")[1] || "kg";

  // 일별 대표 원/kg
  const daily = [...dailyKg.entries()].map(([date, v]) => ({ date, perKg: v.sum / v.count })).sort((a, b) => a.date.localeCompare(b.date));
  const years = [...new Set(daily.map((d) => d.date.slice(0, 4)))].map(Number).filter((y) => y <= endYear).sort();
  const useYears = years.slice(-normalYears);

  // 평년: 각 월·일(±window)로 useYears 값 평균
  const WINDOW = 7;
  const byYearMD = new Map(); // year -> [{md(0~1231 근사), t(epoch), perKg}]
  for (const d of daily) {
    const y = Number(d.date.slice(0, 4));
    if (!useYears.includes(y)) continue;
    const [yy, mm, dd] = d.date.split("-").map(Number);
    if (!byYearMD.has(y)) byYearMD.set(y, []);
    byYearMD.get(y).push({ t: Date.UTC(yy, mm - 1, dd), mm, dd, perKg: d.perKg });
  }
  function nearest(year, mm, dd) {
    const arr = byYearMD.get(year); if (!arr) return null;
    const target = Date.UTC(year, mm - 1, dd);
    let best = null, bestDiff = Infinity;
    for (const p of arr) { const diff = Math.abs(p.t - target) / 86400000; if (diff <= WINDOW && diff < bestDiff) { bestDiff = diff; best = p.perKg; } }
    return best;
  }
  const perKgByMMDD = {};
  for (let mm = 1; mm <= 12; mm += 1) {
    for (let dd = 1; dd <= 31; dd += 1) {
      const vals = [];
      for (const y of useYears) { const v = nearest(y, mm, dd); if (v != null) vals.push(v); }
      if (vals.length >= Math.min(3, useYears.length)) {
        const md = `${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
        perKgByMMDD[md] = { perKg: Math.round(vals.reduce((a, b) => a + b, 0) / vals.length), yearsUsed: vals.length };
      }
    }
  }

  const out = {
    cropId, crop: crop.name, unit: "원/kg",
    dominantUnit: { size: dominantSize, name: dominantName },   // 예: {size:10, name:"kg"} → 표시는 원/10kg
    source: "KAMIS 일별 도소매가격(도매 상품) 최근 " + useYears.length + "개년 동기 평균",
    years: useYears, window: WINDOW,
    coverageDays: daily.length, dateRange: { start: daily[0].date, end: daily.at(-1).date },
    builtAt: new Date().toISOString(),
    perKgByMMDD,
  };
  const outDir = path.join(root, ".cache", "normal");
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, `${cropId}.json`), JSON.stringify(out));
  const sample = perKgByMMDD["07-13"] || Object.values(perKgByMMDD)[Math.floor(Object.keys(perKgByMMDD).length / 2)];
  console.log(`[normal] 저장 · 평년 ${Object.keys(perKgByMMDD).length}일 · 사용연도 ${useYears.join(",")} · 대표단위 ${dominantSize}${dominantName}`);
  console.log(`  예) 07-13 평년 ${sample ? sample.perKg + "원/kg = " + (sample.perKg * dominantSize).toLocaleString() + "원/" + dominantSize + dominantName + " (" + sample.yearsUsed + "년)" : "없음"}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
