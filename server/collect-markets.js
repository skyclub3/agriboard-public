/* ── 시장별 경매원천정보(katOrigin) 수집기 ──────────────────────────────
   한 품목을 32개 공영도매시장 각각에 대해 N영업일 받아 .cache/katmarket/ 에 적재.
   시장별 시세 비교 화면 소스. 기본 3개월(66영업일). 전부 캐시 우선이라 재개 가능.
   사용:  node --use-system-ca server/collect-markets.js [end=YYYY-MM-DD] [days=66] [cropId=cheongyang] [--fresh] */
import { businessDaysBack, loadEnv, marketKey } from "./wholesale.js";
import { loadKatMarketDay } from "./katmarket.js";
import { CROPS, cropOf } from "./crops.js";
import { WHOLESALE_MARKETS } from "./markets.js";

loadEnv();
const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const positional = args.filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
const days = Math.min(1600, Math.max(1, Number(positional[1]) || 66)); // 기본 ~3개월
const cropId = positional[2] || "cheongyang";
const crop = cropOf(cropId) || CROPS[cropId];
if (!crop) { console.error(`알 수 없는 품목: ${cropId} (crops.js 확인)`); process.exit(1); }
const codes = { large: crop.large, middle: crop.middle, small: crop.small };

if (!marketKey()) {
  console.error("aT 인증키가 없습니다. .env.local에 AT_REALTIME_KEY(또는 DATAGO_MARKET_KEY)를 설정하세요.");
  process.exit(1);
}

class QuotaError extends Error {}

async function main() {
  const dates = businessDaysBack(end, days);
  console.log(`[markets] ${crop.name}(${cropId}) 시장별 경매원천 수집 · ${dates[0]} ~ ${end} (${days}영업일 · 시장 ${WHOLESALE_MARKETS.length}곳)${fresh ? " · fresh" : ""}`);
  let totalTraded = 0, totalEmpty = 0, totalFailed = 0;
  try {
    for (const { code, name } of WHOLESALE_MARKETS) {
      let traded = 0, empty = 0, failed = 0;
      for (let i = 0; i < dates.length; i += 1) {
        const date = dates[i];
        const useFresh = fresh || (i === dates.length - 1 && date === today);
        try {
          const day = await loadKatMarketDay(date, { fresh: useFresh, cropId, codes, market: code });
          if (day.gradePrices?.length) traded += 1; else empty += 1;
        } catch (error) {
          failed += 1;
          // 한도 초과는 JSON 'quota' 메시지 말고 **HTTP 429**로 오는 쪽이 실제로 잦다.
          // 429를 못 잡으면 남은 전 품목이 즉시 실패로 흘러가며(품목당 2초) 헛호출만 쌓인다.
          if (/quota/i.test(error.message) || /HTTP 429/.test(error.message)) throw new QuotaError(error.message);
        }
      }
      totalTraded += traded; totalEmpty += empty; totalFailed += failed;
      console.log(`  ${name}(${code}) → 거래일 ${traded} · 무거래 ${empty} · 실패 ${failed}`);
    }
  } catch (error) {
    if (error instanceof QuotaError) {
      console.log(`  [중단] data.go.kr 일일 한도 초과 — 여기까지 캐시됨. 자정(KST) 이후 재실행하면 이어받음.`);
    } else throw error;
  }
  console.log(`[markets] 완료 · 거래일 ${totalTraded} · 무거래 ${totalEmpty} · 실패 ${totalFailed}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
