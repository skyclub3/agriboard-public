/* ── 산지공판장(originTrialHall) 거래정보 수집기 ─────────────────────────
   청양고추 취급 공판장 20곳(CHEONGYANG_ORIGIN_MARKETS)의 일별 등급·물량을
   받아 .cache/origin/cheongyang/ 에 적재. 공판장별 시세 비교·이력에 쓰인다.
   산지공판장은 날마다 거래가 없어(희소·소량) 무거래일이 많다.
   사용:  node --use-system-ca server/collect-origin.js [end=YYYY-MM-DD] [days=30] [--fresh] */
import { businessDaysBack, loadEnv, marketKey } from "./wholesale.js";
import { CHEONGYANG_ORIGIN_MARKETS, loadOriginDay } from "./origin.js";

loadEnv();
const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const positional = args.filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
const days = Math.min(1600, Math.max(1, Number(positional[1]) || 30));

if (!marketKey()) {
  console.error("aT 인증키가 없습니다. .env.local에 AT_REALTIME_KEY(또는 DATAGO_MARKET_KEY)를 설정하세요.");
  process.exit(1);
}

// 정산 지연 보정 — 그날치를 당일에 받으면 0건이고, 그 빈 응답이 캐시에 남으면 영영 비어 있게 된다.
// (collect-grades.js RECENT_FRESH_DAYS 주석 참고 — 2026-08-05가 실제로 그렇게 날아갔다.)
const RECENT_FRESH_DAYS = 3;

async function main() {
  const dates = businessDaysBack(end, days);
  const freshFrom = dates[Math.max(0, dates.length - RECENT_FRESH_DAYS)];
  console.log(`[origin] 청양고추 산지공판장 수집 · ${dates[0]} ~ ${end} (${days}영업일 · 공판장 ${CHEONGYANG_ORIGIN_MARKETS.length}곳)${fresh ? " · fresh" : ""}`);
  let traded = 0, empty = 0, failed = 0;
  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i];
    const useFresh = fresh || date >= freshFrom;
    try {
      const day = await loadOriginDay(date, { fresh: useFresh });
      if (day.marketCount > 0) {
        traded += 1;
        const vol = Math.round(day.markets.reduce((s, m) => s + m.volumeKg, 0));
        const top = day.markets.slice(0, 3).map((m) => `${m.marketName} ${m.vwapPerKg.toLocaleString()}`).join(" · ");
        console.log(`  ${date}  공판장 ${day.marketCount} · ${vol.toLocaleString()}kg · ${top}`);
      } else { empty += 1; console.log(`  ${date}  거래 없음`); }
    } catch (error) { failed += 1; console.log(`  ${date}  실패: ${error.message}`); }
  }
  console.log(`[origin] 완료 · 거래일 ${traded} · 무거래 ${empty} · 실패 ${failed}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
