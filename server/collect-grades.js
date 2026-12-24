/* ── 경매원천정보(katOrigin) 등급별 30일 수집기 ─────────────────────────
   특/상 등급별 일별 경락가(정산 후 원천)를 받아 .cache/katorigin/cheongyang/ 에 적재.
   상세화면 등급 탭 차트(1주/1개월/3개월)에 쓰인다.
   사용:  node --use-system-ca server/collect-grades.js [end=YYYY-MM-DD] [days=30] [--fresh] [--newest]
   --newest: 최신 날짜부터 과거로 수집. data.go.kr 일일 한도가 5년치보다 작아 중간에 끊기므로,
             끊겨도 '최근 구간'이 먼저 채워지게 한다(차트·대표가가 쓰는 구간이 최근이라 우선). */
import { businessDaysBack, loadEnv, marketKey } from "./wholesale.js";
import { loadKatOriginDay } from "./katorigin.js";
import { loadKatMarketDay } from "./katmarket.js";
import { CROPS, cropOf } from "./crops.js";

loadEnv();
const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const newestFirst = args.includes("--newest");
const positional = args.filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
const days = Math.min(1600, Math.max(1, Number(positional[1]) || 30));
// 3번째 인자 = 품목 id(기본 cheongyang). crops.js의 대/중/소 분류코드 사용.
const cropId = positional[2] || "cheongyang";
const crop = cropOf(cropId) || CROPS[cropId];
if (!crop) { console.error(`알 수 없는 품목: ${cropId} (crops.js 확인)`); process.exit(1); }
const codes = { large: crop.large, middle: crop.middle, small: crop.small };
// --market=<code> 지정 시 그 시장(예: 강서 110008)을 loadKatMarketDay로 수집. 기본 가락(110001).
const marketArg = args.find((a) => a.startsWith("--market="));
const market = marketArg ? marketArg.split("=")[1] : "110001";

if (!marketKey()) {
  console.error("aT 인증키가 없습니다. .env.local에 AT_REALTIME_KEY(또는 DATAGO_MARKET_KEY)를 설정하세요.");
  process.exit(1);
}

// 정산 지연 보정 — katOrigin은 '정산 후' 원천이라 그날치는 장 마감·정산이 끝난 뒤에야 채워진다.
// 당일에 요청하면 0건이 오고, **그 빈 응답이 캐시에 남으면 그 날짜는 영영 비어 있게 된다.**
// 2026-08-05가 실제로 그렇게 날아갔다: 당일 14:46에 0건으로 캐시 → 이튿날 726건이 있는데도
// '오늘만 fresh' 규칙 탓에 캐시 히트로 스킵. 매일 돌리면 전날이 매번 사라지는 구조였다.
// 그래서 최근 며칠은 캐시를 무시하고 다시 받는다. 정산 지연이 ~1일이라 3영업일이면 여유가 있다.
const RECENT_FRESH_DAYS = 3;

async function main() {
  const ascending = businessDaysBack(end, days);
  const freshFrom = ascending[Math.max(0, ascending.length - RECENT_FRESH_DAYS)];
  // --newest면 최신→과거 순. 한도로 끊겨도 최근 구간이 먼저 채워진다.
  const dates = newestFirst ? [...ascending].reverse() : ascending;
  console.log(`[grades] ${crop.name}(${cropId}) 경매원천정보(katOrigin) 등급별 수집 · 시장 ${market} · ${ascending[0]} ~ ${end} (${days}영업일)${fresh ? " · fresh" : ""}${newestFirst ? " · 최신부터" : ""}`);
  let traded = 0, empty = 0, failed = 0;
  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i];
    // 최근 구간은 정산이 늦게 붙으므로 순서와 무관하게 다시 받는다(역순 수집이면 인덱스로 판단 불가).
    const useFresh = fresh || date >= freshFrom;
    try {
      const day = market === "110001"
        ? await loadKatOriginDay(date, { fresh: useFresh, cropId, codes })
        : await loadKatMarketDay(date, { fresh: useFresh, cropId, codes, market });
      if (day.gradePrices?.length) {
        traded += 1;
        console.log(`  ${date}  ${day.gradePrices.filter((g) => g.grade !== "등급 미상").map((g) => `${g.grade} ${g.vwapPerKg.toLocaleString()}(${g.volumeShare}%)`).join(" · ")}  (체결 ${day.tradeCount})`);
      } else { empty += 1; console.log(`  ${date}  거래/등급 없음 (원천 ${day.rawCount ?? 0}건)`); }
    } catch (error) { failed += 1; console.log(`  ${date}  실패: ${error.message}`); }
  }
  console.log(`[grades] 완료 · 거래일 ${traded} · 무거래 ${empty} · 실패 ${failed}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
