/* ── 30일 실거래 수집기 ──────────────────────────────────────────────────
   지난 N영업일의 공영도매시장 경락 실거래를 받아 품목별 .cache에 적재한다.
   과거일은 캐시가 있으면 재사용, 최신일과 --fresh 지정일은 다시 받는다.

   사용:  node --use-system-ca server/collect.js [crop=cheongyang] [end=YYYY-MM-DD] [days=30] [--fresh]
   또는:  npm run collect -- cheongyang 2026-07-10 30
          npm run collect -- --all 2026-07-10 30   (전체 품목)                 */
import { businessDaysBack, loadEnv, loadWholesaleDay, marketKey, readDayCache } from "./wholesale.js";
import { CROPS, cropOf } from "./crops.js";

loadEnv();

const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const all = args.includes("--all");
const positional = args.filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
// 첫 위치인자가 품목 id면 crop, 아니면 기본 cheongyang
const cropArg = positional[0] && cropOf(positional[0]) ? positional.shift() : "cheongyang";
const cropIds = all ? Object.keys(CROPS) : [cropArg];
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
const days = Math.min(60, Math.max(1, Number(positional.find((a, i) => i > 0 && /^\d+$/.test(a)) || positional[1] || 30)));

if (!marketKey()) {
  console.error("aT 인증키가 없습니다. .env.local에 AT_REALTIME_KEY(또는 DATAGO_MARKET_KEY)를 설정하세요.");
  process.exit(1);
}

async function collectCrop(cropId) {
  const crop = cropOf(cropId);
  const dates = businessDaysBack(end, days);
  console.log(`[collect] ${crop.name}(${cropId}) 공영도매시장 실거래 수집 · ${dates[0]} ~ ${end} (${days}영업일)${fresh ? " · fresh" : ""}`);

  let traded = 0;
  let empty = 0;
  let failed = 0;
  const series = [];

  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i];
    const isLatest = i === dates.length - 1;
    const useFresh = fresh || (isLatest && date === today);
    const cachedBefore = !useFresh && Boolean(readDayCache(date, cropId));
    try {
      const day = await loadWholesaleDay(date, { fresh: useFresh, codes: crop, cropId });
      if (day.dailyBar) {
        traded += 1;
        series.push(day.dailyBar);
        const b = day.dailyBar;
        console.log(`  ${date}  vwap ${b.vwap.toLocaleString()}원/kg  거래량 ${b.volumeKg.toLocaleString()}kg  체결 ${b.tradeCount}건  시장 ${day.marketCount}개${cachedBefore ? "  (cache)" : ""}`);
      } else {
        empty += 1;
        console.log(`  ${date}  거래 없음`);
      }
    } catch (error) {
      failed += 1;
      console.log(`  ${date}  실패: ${error.message}`);
    }
  }

  if (series.length) {
    const vwaps = series.map((b) => b.vwap);
    const avg = Math.round(vwaps.reduce((s, v) => s + v, 0) / vwaps.length);
    console.log(`[collect] 완료 · 거래일 ${traded} · 무거래 ${empty} · 실패 ${failed} · 평균 ${avg.toLocaleString()}원/kg · 최고 ${Math.max(...series.map((b) => b.high)).toLocaleString()} · 최저 ${Math.min(...series.map((b) => b.low)).toLocaleString()}`);
  } else {
    console.log(`[collect] 수집된 거래일이 없습니다. 실패 ${failed}건.`);
  }
}

async function main() {
  for (const cropId of cropIds) {
    await collectCrop(cropId);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
