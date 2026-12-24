/* ── API 인증키 점검 (npm run check:keys) ───────────────────────────────
   .env.local에 넣은 키로 각 API를 1건씩만 불러 정상 여부를 알려 준다.
   키 값은 화면에 절대 찍지 않는다(업스트림 원문도 찍지 않는다 — 키가 섞여 올 수 있다). */
import { pathToFileURL } from "node:url";
import { businessDaysBack, loadEnv, marketKey } from "./wholesale.js";
import { flowerKey } from "./flower.js";

const AT = "https://apis.data.go.kr/B552845";

// HTTP 상태·본문 → 판정. 순수함수(테스트 대상).
// kind: "at"(data.go.kr) | "kamis" | "flower"
export function judge(kind, status, text) {
  const body = String(text || "").trim();
  if (status === 429 || /quota|LIMITED_NUMBER_OF_SERVICE_REQUESTS/i.test(body)) {
    return { ok: true, message: "키는 인식됐지만 오늘 호출 한도를 넘었습니다. 내일 다시 시도해 주세요." };
  }
  if (status === 401 || status === 403 || /SERVICE.?KEY|NOT_REGISTERED|SERVICE_ACCESS_DENIED|unauthorized|forbidden/i.test(body)) {
    return { ok: false, message: "키가 거부됐습니다. 키 값과 활용신청 승인 여부를 확인해 주세요." };
  }
  if (status < 200 || status >= 300) return { ok: false, message: `서버 오류입니다(HTTP ${status}). 잠시 뒤 다시 시도해 주세요.` };
  let json;
  try { json = JSON.parse(body); } catch {
    return { ok: false, message: "JSON이 아닌 응답입니다. 키가 잘못됐거나 호출이 차단된 상태일 수 있습니다." };
  }
  if (kind === "kamis") {
    // 조회 결과가 없으면 data가 객체가 아니라 ["001"] 배열로 온다. 000=정상, 001=자료 없음(키는 정상).
    const code = String(Array.isArray(json?.data) ? json.data[0] : json?.data?.error_code ?? "");
    // KAMIS는 틀린 키에도 같은 자료를 준다(2026-12-24 실측). '정상'이라고 하면 거짓이 된다.
    if (code === "000" || code === "001") return { ok: true, unverified: true, message: "연결됩니다. 다만 KAMIS는 키가 틀려도 자료를 주므로 키가 맞는지는 확인할 수 없습니다." };
    return { ok: false, message: `KAMIS 오류 코드 ${code || "없음"}입니다. 인증키와 아이디(KAMIS_CERT_ID)를 확인해 주세요.` };
  }
  const code = json?.response?.header?.resultCode ?? json?.header?.resultCode ?? json?.response?.resultCd;
  if (code !== undefined && Number(code) !== 0) return { ok: false, message: `API 오류 코드 ${code}입니다. 키와 활용신청을 확인해 주세요.` };
  if (!json?.response && !json?.body) return { ok: false, message: "예상과 다른 응답입니다. 키를 확인해 주세요." };
  return { ok: true, message: "정상입니다." };
}

function urlWith(base, params) {
  const url = new URL(base);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url;
}

function checks(date) {
  const at = marketKey();
  const common = { serviceKey: at || "", returnType: "json", pageNo: "1", numOfRows: "1" };
  const goods = { "cond[gds_lclsf_cd::EQ]": "12", "cond[gds_mclsf_cd::EQ]": "05", "cond[gds_sclsf_cd::EQ]": "01" };
  return [
    { label: "aT 경매원천(홈·목록·등급)", env: "AT_REALTIME_KEY", kind: "at", key: at,
      url: urlWith(`${AT}/katOrigin/trades`, { ...common, ...goods, "cond[trd_clcln_ymd::EQ]": date, "cond[whsl_mrkt_cd::EQ]": "110001" }) },
    { label: "aT 실시간 경매(청양 상세)", env: "AT_REALTIME_KEY", kind: "at", key: at,
      url: urlWith(`${AT}/katRealTime2/trades2`, { ...common, ...goods, "cond[trd_clcln_ymd::EQ]": date }) },
    { label: "산지공판장(청양)", env: "AT_REALTIME_KEY", kind: "at", key: at,
      url: urlWith(`${AT}/originTrialHall/dealings`, { ...common, ...goods, "cond[clcln_ymd::EQ]": date, "cond[trhl_cd::EQ]": "2828200194" }) },
    { label: "KAMIS(소비자가)", env: "KAMIS_CERT_KEY", kind: "kamis", key: process.env.KAMIS_CERT_KEY,
      url: urlWith("https://www.kamis.or.kr/service/price/xml.do", {
        action: "dailyPriceByCategoryList", p_cert_key: process.env.KAMIS_CERT_KEY || "", p_cert_id: process.env.KAMIS_CERT_ID || "lim",
        p_returntype: "json", p_product_cls_code: "01", p_item_category_code: "200", p_country_code: "", p_regday: date }) },
    { label: "화훼 경매(장미·국화·거베라)", env: "FLOWER_API_KEY", kind: "flower", key: flowerKey(),
      url: urlWith("https://flower.at.or.kr/api/returnData.api", {
        kind: "f001", serviceKey: flowerKey(), dataType: "json", baseDate: date, flowerGubn: "1", pumName: "장미", countPerPage: "1", currentPage: "1" }) },
  ];
}

async function main() {
  loadEnv();
  const today = new Date().toISOString().slice(0, 10);
  const date = businessDaysBack(today, 4)[0]; // 정산이 끝난 며칠 전 영업일
  let failed = 0;
  for (const { label, env, kind, key, url } of checks(date)) {
    if (!key) { console.log(`[없음] ${label} — .env.local의 ${env}가 비어 있습니다.`); continue; }
    let result;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
      result = judge(kind, response.status, await response.text());
    } catch (error) {
      result = { ok: false, message: `연결하지 못했습니다(${error.cause?.code || error.name}).` };
    }
    if (!result.ok) failed += 1;
    console.log(`[${!result.ok ? "실패" : result.unverified ? "연결" : "정상"}] ${label} — ${result.message}`);
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => { console.error(error.name); process.exitCode = 1; });
}
