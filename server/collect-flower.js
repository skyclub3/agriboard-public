/* ── 화훼(장미·국화) 일별 대표가·등급 수집기 ──────────────────────────────
   flower.at.or.kr 화훼공판장 경매를 최근 N영업일 증분 수집(캐시 우선).
   사용:  node --use-system-ca server/collect-flower.js [end=YYYY-MM-DD] [days=5] [flowerId] [--fresh] */
import { businessDaysBack, loadEnv } from "./wholesale.js";
import { loadFlowerDay, flowerKey, flowerName, FLOWER_IDS } from "./flower.js";

loadEnv();
const args = process.argv.slice(2);
const fresh = args.includes("--fresh");
const positional = args.filter((a) => !a.startsWith("--"));
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(positional[0] || "") ? positional[0] : today;
// 상한 1600영업일(≈5년) — 등급 수집기(collect-grades.js)와 같은 축. 화훼 API는 aT 일일한도와 무관.
const days = Math.min(1600, Math.max(1, Number(positional[1]) || 5));
const ids = positional[2] && FLOWER_IDS.includes(positional[2]) ? [positional[2]] : FLOWER_IDS;

if (!flowerKey()) { console.error("FLOWER_API_KEY 없음 (.env.local)"); process.exit(1); }

// 정산 지연 보정 — 그날치를 당일에 받으면 0건이고, 그 빈 응답이 캐시에 남으면 영영 비어 있게 된다.
// (collect-grades.js RECENT_FRESH_DAYS 주석 참고. 화훼는 장중에도 값이 붙지만, 매일수집이
//  새벽에 돌면 그날 새벽엔 아직 0건이라 같은 함정에 걸린다 — 실제로 2026-08-06이 그랬다.)
const RECENT_FRESH_DAYS = 3;

async function main() {
  const dates = businessDaysBack(end, days);
  const freshFrom = dates[Math.max(0, dates.length - RECENT_FRESH_DAYS)];
  for (const id of ids) {
    console.log(`[flower] ${flowerName(id)}(${id}) · ${dates[0]} ~ ${end} (${days}영업일)${fresh ? " · fresh" : ""}`);
    let traded = 0, empty = 0, failed = 0, blocked = 0;
    for (let i = 0; i < dates.length; i += 1) {
      const date = dates[i];
      const useFresh = fresh || date >= freshFrom;
      try {
        const day = await loadFlowerDay(date, { fresh: useFresh, flowerId: id });
        if (day.headlinePerBunch != null) {
          traded += 1;
          console.log(`  ${date}  ${day.headlinePerBunch.toLocaleString()}원/속 · ${day.gradePrices.map((g) => `${g.grade} ${g.vwapPerBunch.toLocaleString()}(${g.volumeShare}%)`).join(" · ")} (총 ${day.totalBunch}속)`);
        } else { empty += 1; console.log(`  ${date}  거래 없음`); }
      } catch (e) {
        failed += 1; console.log(`  ${date}  실패: ${e.message}`);
        // 한도에 걸리면 남은 날짜도 전부 같은 에러다 — 헛호출로 한도를 더 깎지 않게 그 품목을 끊는다.
        blocked = e.message === "FLOWER_API_BLOCKED" ? blocked + 1 : 0;
        if (blocked >= 5) { console.log(`  → 연속 ${blocked}회 차단(호출 한도 추정). ${id} 중단 · 남은 ${dates.length - i - 1}일은 나중에 재시도.`); break; }
      }
    }
    console.log(`[flower] ${id} 완료 · 거래일 ${traded} · 무거래 ${empty} · 실패 ${failed}`);
    if (blocked >= 5) { console.log("[flower] 호출 한도로 중단 — 캐시는 유지되니 같은 명령을 다시 돌리면 이어서 받는다."); break; }
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
