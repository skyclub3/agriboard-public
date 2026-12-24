/* ── 전국 공영도매시장 경매원천정보(katOrigin) — 등급별 경락 ────────────
   katRealTime2(실시간)는 정산 전이라 등급이 비지만, 경매원천정보(정산 후)는
   등급(특/상/…)이 채워진다. 하루치 등급별 가격을 집계하고 과거일은 캐시한다.
   오퍼레이션 경로는 스펙 확정 시 KATORIGIN_OP 환경변수로 조정 가능.        */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CHEONGYANG, cachedJson, filterTradeOutliers, itemsOf, marketKey, normalizeTrade, summarizeGradePrices } from "./wholesale.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MARKET_BASE = "https://apis.data.go.kr/B552845";
// katOrigin/trades — 날짜필드 trd_clcln_ymd는 YYYY-MM-DD, whsl_mrkt_cd 필터 필수.
const OP = process.env.KATORIGIN_OP || "katOrigin/trades";
const DATE_COND = process.env.KATORIGIN_DATE_COND || "trd_clcln_ymd";
// 도매시장 코드(필수). 기본 가락(110001) — 헤더도 가락이라 등급 소스가 일치. 콤마로 다시장 지정 가능.
const MARKETS = (process.env.KATORIGIN_MARKETS || "110001").split(",").map((s) => s.trim()).filter(Boolean);

function originUrl(iso, marketCode, page, codes = CHEONGYANG) {
  const key = marketKey();
  if (!key) throw new Error("MARKET_KEY_MISSING");
  const target = new URL(`${MARKET_BASE}/${OP}`);
  target.searchParams.set("serviceKey", key);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", String(page));
  target.searchParams.set("numOfRows", "1000");
  target.searchParams.set(`cond[${DATE_COND}::EQ]`, iso);        // YYYY-MM-DD
  target.searchParams.set("cond[whsl_mrkt_cd::EQ]", marketCode); // 필수
  target.searchParams.set("cond[gds_lclsf_cd::EQ]", codes.large);
  target.searchParams.set("cond[gds_mclsf_cd::EQ]", codes.middle);
  if (codes.small) target.searchParams.set("cond[gds_sclsf_cd::EQ]", codes.small);
  return target.toString();
}

// 품목별 캐시 디렉터리. 기본 cheongyang(하위호환).
function cacheDirFor(cropId) { return path.join(root, ".cache", "katorigin", cropId); }
function cachePath(cropId, iso) { return path.join(cacheDirFor(cropId), `${iso}.json`); }
export function readKatOriginCache(iso, cropId = "cheongyang") { try { return JSON.parse(fs.readFileSync(cachePath(cropId, iso), "utf8")); } catch { return null; } }

// 하루치 경매원천 등급별 로드(캐시 우선). iso = 'YYYY-MM-DD'. crop 지정 시 그 품목 코드/캐시 사용.
export async function loadKatOriginDay(iso, { fresh = false, cropId = "cheongyang", codes = CHEONGYANG } = {}) {
  if (!fresh) { const cached = readKatOriginCache(iso, cropId); if (cached?.gradePrices) return cached; }
  const trades = [];
  for (const mkt of MARKETS) {
    for (let page = 1; page <= 10; page += 1) {
      const rows = itemsOf(await cachedJson(originUrl(iso, mkt, page, codes))).map(normalizeTrade);
      trades.push(...rows);
      if (rows.length < 1000) break;
    }
  }
  const quality = filterTradeOutliers(trades.filter((t) => t.auctionPrice > 0 && t.unitWeight > 0 && t.quantity > 0));
  const gradePrices = summarizeGradePrices(quality.accepted);
  const result = { asOf: iso, cropId, tradeCount: quality.accepted.length, rawCount: trades.length, markets: MARKETS, gradePrices, source: "aT 공영도매시장 경매원천정보 (katOrigin·가락)", fetchedAt: new Date().toISOString() };
  fs.mkdirSync(cacheDirFor(cropId), { recursive: true });
  fs.writeFileSync(cachePath(cropId, iso), JSON.stringify(result));
  return result;
}
