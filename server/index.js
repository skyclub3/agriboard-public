/* ── Agriboard API 프록시 ────────────────────────────────────────────────
   프론트 번들에 인증키를 노출하지 않기 위한 백엔드 프록시.
   공영도매시장 실거래 집계/일별 이력은 wholesale.js 공용 모듈에 위임한다. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHEONGYANG, businessDaysBack, cachedJson, computeNormalSeries, filterTradeOutliers,
  historyStats, itemsOf, loadEnv, loadNormalBaseline, loadWholesaleDay, marketKey,
  normalFromBaseline, normalizeTrade, numberOf,
} from "./wholesale.js";
import { CROPS, cropOf, matchesKamis } from "./crops.js";
import { loadOriginDay } from "./origin.js";
import { readKatOriginCache } from "./katorigin.js";
import { WHOLESALE_MARKETS } from "./markets.js";
import { NATIONAL_BASIS, loadKatMarketSummary, loadGarakHeadline, loadNationalHeadline, loadSeasonNormal } from "./katmarket.js";
import { FLOWER_IDS, flowerHeadline, flowerName, flowerSeasonNormal, loadFlowerSeries, representativeFlowerDays } from "./flower.js";
import { buildRetail, readRetailDays } from "./retail.js";

loadEnv();
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const PORT = Number(process.env.AGRIBOARD_API_PORT || 8787);
const MARKET_BASE = "https://apis.data.go.kr/B552845";
const KAMIS_URL = "http://www.kamis.or.kr/service/price/xml.do";
const ORIGIN_BASE = "https://apis.data.go.kr/B552845/originTrialHall/dealings";
const CHEONGYANG_ORIGIN_MARKETS = [
  ["5058204356", "경주농협 공판장"], ["6168223255", "제주시농협농산물공판장"],
  ["6158204838", "밀양농협공판장지점"], ["2828200194", "무안농업협동조합"],
  ["6198200402", "서포농협(공판)"], ["6118204840", "거창사과원예농협"],
  ["4028210938", "전주농협공판장"],
];

function send(response, status, body) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  response.end(JSON.stringify(body));
}

function kamisUrl(action) {
  if (!process.env.KAMIS_CERT_KEY) throw new Error("KAMIS_KEY_MISSING");
  const target = new URL(KAMIS_URL);
  target.searchParams.set("action", action);
  target.searchParams.set("p_cert_key", process.env.KAMIS_CERT_KEY);
  target.searchParams.set("p_cert_id", process.env.KAMIS_CERT_ID || "lim"); // 미지정 시 기본 lim
  target.searchParams.set("p_returntype", "json");
  return target.toString();
}

function originUrl(date, marketCode) {
  if (!process.env.DATAGO_ORIGIN_KEY) throw new Error("ORIGIN_KEY_MISSING");
  const target = new URL(ORIGIN_BASE);
  target.searchParams.set("serviceKey", process.env.DATAGO_ORIGIN_KEY);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", "1");
  target.searchParams.set("numOfRows", "1000");
  target.searchParams.set("cond[clcln_ymd::EQ]", date);
  target.searchParams.set("cond[trhl_cd::EQ]", marketCode);
  target.searchParams.set("cond[gds_lclsf_cd::EQ]", CHEONGYANG.large);
  target.searchParams.set("cond[gds_mclsf_cd::EQ]", CHEONGYANG.middle);
  target.searchParams.set("cond[gds_sclsf_cd::EQ]", CHEONGYANG.small);
  return target.toString();
}

function summarizeOriginMarket(code, fallbackName, payload) {
  const rows = itemsOf(payload);
  const unique = new Map();
  for (const row of rows) {
    const unitWeight = numberOf(row.unit_qty);
    if (!unitWeight || unitWeight <= 0) continue;
    const key = [row.spm_no, row.auctn_seq, row.auctn_seq2, row.scsbd_prc, row.qty, row.unit_qty].join("|");
    if (!unique.has(key)) unique.set(key, row);
  }
  let totalPrice = 0;
  let totalWeight = 0;
  const packageGroups = new Map();
  const gradeGroups = new Map();
  for (const row of unique.values()) {
    const rowPrice = numberOf(row.tot_prc) || 0;
    const rowWeight = numberOf(row.unit_tot_qty) || 0;
    const rowUnits = numberOf(row.qty) || 0;
    const unitWeight = numberOf(row.unit_qty) || 0;
    totalPrice += rowPrice;
    totalWeight += rowWeight;
    const packageKey = `${unitWeight}|${row.pkg_nm || row.unit_nm || ""}`;
    const group = packageGroups.get(packageKey) || { unitWeight, packageName: row.pkg_nm || row.unit_nm || "", totalPrice: 0, totalWeight: 0, totalUnits: 0, tradeCount: 0 };
    group.totalPrice += rowPrice; group.totalWeight += rowWeight; group.totalUnits += rowUnits; group.tradeCount += 1;
    packageGroups.set(packageKey, group);
    if (rowWeight > 0) {
      const gradeName = row.grd_nm || "등급 미상";
      const unitPrice = rowPrice / rowWeight;
      const grade = gradeGroups.get(gradeName) || { grade: gradeName, totalPrice: 0, volumeKg: 0, tradeCount: 0, lowPerKg: Infinity, highPerKg: 0 };
      grade.totalPrice += rowPrice; grade.volumeKg += rowWeight; grade.tradeCount += 1;
      grade.lowPerKg = Math.min(grade.lowPerKg, unitPrice); grade.highPerKg = Math.max(grade.highPerKg, unitPrice);
      gradeGroups.set(gradeName, grade);
    }
  }
  if (!totalWeight) return null;
  const first = unique.values().next().value;
  const dominant = [...packageGroups.values()].sort((a, b) => b.totalWeight - a.totalWeight)[0];
  return {
    marketCode: code, marketName: first?.trhl_nm || fallbackName, asOf: first?.clcln_ymd || null,
    tradeCount: unique.size, volumeKg: Math.round(totalWeight * 10) / 10, vwapPerKg: Math.round(totalPrice / totalWeight),
    averagePackagePrice: dominant.totalUnits ? Math.round(dominant.totalPrice / dominant.totalUnits) : null,
    packageUnit: `${dominant.unitWeight}kg ${dominant.packageName}`.trim(), packageTradeCount: dominant.tradeCount,
    grade: first?.grd_nm || null,
    gradePrices: [...gradeGroups.values()].map((g) => ({ grade: g.grade, vwapPerKg: Math.round(g.totalPrice / g.volumeKg), lowPerKg: Math.round(g.lowPerKg), highPerKg: Math.round(g.highPerKg), volumeKg: Math.round(g.volumeKg * 10) / 10, tradeCount: g.tradeCount })),
    source: "aT 전국 산지공판장 거래정보",
  };
}

// KAMIS dailySalesList 한 행 → 헤드라인 시세(당일가·전일대비·kg환산)
function kamisHeadline(row) {
  const packagePrice = numberOf(row.dpr1);
  const previousPackagePrice = numberOf(row.dpr2);
  const unitKg = numberOf(String(row.unit).match(/[\d.]+/)?.[0]) || 1;
  const hasKg = /kg/i.test(String(row.unit));
  const direction = String(row.direction);
  const change = numberOf(row.value) || 0;
  return {
    productNumber: row.productno, unit: row.unit, grade: "상품",
    asOf: row.lastest_day ?? row.lastest_date ?? null,
    packagePrice, previousPackagePrice,
    pricePerKg: hasKg && packagePrice !== null ? Math.round(packagePrice / unitKg) : null,
    previousPricePerKg: hasKg && previousPackagePrice !== null ? Math.round(previousPackagePrice / unitKg) : null,
    changePercent: direction === "0" ? -change : direction === "1" ? change : 0,
  };
}

function upstreamUrl(servicePath, requestUrl, allowedConditions) {
  const key = marketKey();
  if (!key) throw new Error("MARKET_KEY_MISSING");
  const target = new URL(`${MARKET_BASE}/${servicePath}`);
  target.searchParams.set("serviceKey", key);
  target.searchParams.set("returnType", "json");
  target.searchParams.set("pageNo", requestUrl.searchParams.get("page") || "1");
  target.searchParams.set("numOfRows", requestUrl.searchParams.get("rows") || "100");
  for (const [publicName, upstreamName] of Object.entries(allowedConditions)) {
    const value = requestUrl.searchParams.get(publicName);
    if (value) target.searchParams.set(`cond[${upstreamName}::EQ]`, value);
  }
  return target.toString();
}

async function route(request, response) {
  const url = new URL(request.url, `http://${request.headers.host}`);
  if (request.method !== "GET") return send(response, 405, { error: "method_not_allowed" });

  if (url.pathname === "/api/health") {
    return send(response, 200, {
      ok: true,
      sources: {
        market: Boolean(marketKey()), origin: Boolean(process.env.DATAGO_ORIGIN_KEY),
        kamis: Boolean(process.env.KAMIS_CERT_KEY), kosis: Boolean(process.env.KOSIS_API_KEY),
        customs: Boolean(process.env.CUSTOMS_API_KEY),
      },
    });
  }

  try {
    if (url.pathname === "/api/kamis/cheongyang") {
      const payload = await cachedJson(kamisUrl("dailySalesList"));
      const rows = Array.isArray(payload?.price) ? payload.price : [];
      const row = rows.find((item) => item.product_cls_code === "02" && `${item.productName} ${item.item_name}`.includes("청양고추"));
      if (!row) return send(response, 404, { error: "cheongyang_not_found" });
      const packagePrice = numberOf(row.dpr1);
      const previousPackagePrice = numberOf(row.dpr2);
      const unitKg = numberOf(String(row.unit).match(/[\d.]+/)?.[0]) || 1;
      const direction = String(row.direction);
      const change = numberOf(row.value) || 0;
      return send(response, 200, {
        source: "KAMIS 농산물유통정보", sourceType: "조사 도매가격", fetchedAt: new Date().toISOString(),
        asOf: row.lastest_day ?? row.lastest_date, product: "청양고추", productNumber: row.productno,
        grade: "상품", unit: row.unit, packagePrice,
        pricePerKg: packagePrice === null ? null : Math.round(packagePrice / unitKg),
        previousPackagePrice, previousPricePerKg: previousPackagePrice === null ? null : Math.round(previousPackagePrice / unitKg),
        changePercent: direction === "0" ? -change : direction === "1" ? change : 0,
      });
    }

    // 여러 품목 당일 도매가를 한 번의 dailySalesList 호출로 매칭해 반환(목록/홈 헤드라인)
    if (url.pathname === "/api/kamis/board") {
      const payload = await cachedJson(kamisUrl("dailySalesList"));
      const rows = Array.isArray(payload?.price) ? payload.price : [];
      const wholesaleRows = rows.filter((r) => String(r.product_cls_code) === "02");
      const items = [];
      const missing = [];
      for (const [id, crop] of Object.entries(CROPS)) {
        const row = wholesaleRows.find((r) => matchesKamis(crop, `${r.productName ?? ""} ${r.item_name ?? ""} ${r.kindname ?? ""}`));
        if (!row) { missing.push(id); continue; }
        items.push({ id, name: crop.name, group: crop.group, matchedName: `${row.item_name ?? row.productName ?? ""}`.trim(), ...kamisHeadline(row) });
      }
      return send(response, 200, {
        source: "KAMIS 농산물유통정보", sourceType: "조사 도매가격", fetchedAt: new Date().toISOString(),
        asOf: items[0]?.asOf ?? null, count: items.length, missing, items,
      });
    }

    // 홈/목록 대표가 — 전 품목 가락 낙찰가(스크래핑 캐시). KAMIS board 대체. 캐시 전용.
    if (url.pathname === "/api/board2") {
      const items = [];
      for (const [id, crop] of Object.entries(CROPS)) {
        // 대표가·전일대비는 최신 2거래일이면 된다(전량 파싱 시 37품목×1,300일 = 9초).
        // 전주 대비는 loadGarakHeadline이 7일 전 파일 하나만 따로 집어 읽는다.
        // 가락 반입 비중이 미미한 품목(적상추 1%·우엉 1%·생강 6%·사과 11%)은 전국 반입량
        // 가중평균을 쓴다. 가락가로는 시장의 1%가 전체를 대변하고, 반입 1위 시장으로 바꾸면
        // 그 시장도 14~46%뿐이라 나머지를 버린다.
        const h = (NATIONAL_BASIS.has(id) && loadNationalHeadline(id, { maxDays: 20 })) || loadGarakHeadline(id, { maxDays: 2 });
        if (!h) continue;
        // 평년은 같은 시기 과거 연도만 골라 읽는다(품목당 ~75일). 단 이건 가락 기준이라,
        // 전국 평균을 쓰는 품목엔 붙이지 않는다 — 대표가와 평년이 다른 시장이면 비교가 성립 안 한다.
        const n = NATIONAL_BASIS.has(id) ? null : loadSeasonNormal(id, h.asOf);
        items.push({
          id, name: crop.name, group: crop.group, pricePerKg: h.pricePerKg,
          changePercent: h.changePercent, dir: h.dir,
          changePercentWeek: h.changePercentWeek, dirWeek: h.dirWeek,
          normalPerKg: n ? n.perKg : null, normalYears: n ? n.years : null,
          dyPercent: n && n.perKg > 0 ? +(((h.pricePerKg - n.perKg) / n.perKg) * 100).toFixed(1) : null,
          asOf: h.asOf, prevDate: h.prevDate ?? null, market: h.market, marketName: h.marketName,
        });
      }
      const asOf = items.reduce((a, it) => (it.asOf > a ? it.asOf : a), items[0]?.asOf ?? null);
      return send(response, 200, { source: "aT 가락시장 낙찰가", asOf, count: items.length, items });
    }

    // /api/flower/board — 화훼(장미·국화) 홈/목록 대표가(원/속) + 전일대비. (== 먼저: <id>보다 우선)
    if (url.pathname === "/api/flower/board") {
      const items = [];
      for (const id of FLOWER_IDS) {
        const series = loadFlowerSeries(id);
        if (!series.length) continue;
        // 잔여거래일(극소물량)을 대표가·전일 기준에서 걸러낸다 — flower.js flowerHeadline 참고.
        const h = flowerHeadline(series);
        if (!h) continue;
        const rep = series.find((d) => d.asOf === h.asOf);
        // 전주 대비(changePercentWeek)를 반드시 같이 싣는다 — 홈은 전주 대비 축이라
        // 이게 없으면 화훼가 홈에서 통째로 빠진다(screens.jsx `d7 != null` 필터).
        // 평년은 청과와 같은 규칙(±7일 창·과거 5개년·최소 2개년)으로 뽑는다. 화훼는
        // 자체 5년 캐시가 있어 가락 청과 평년과 섞이지 않는다 — 같은 시장·같은 자다.
        const n = flowerSeasonNormal(id, h.asOf);
        items.push({ id, name: rep?.pumName || flowerName(id), pricePerBunch: h.pricePerBunch, changePercent: h.changePercent, dir: h.dir,
          changePercentWeek: h.changePercentWeek, dirWeek: h.dirWeek,
          normalPerBunch: n ? n.perBunch : null, normalYears: n ? n.years : null,
          dyPercent: n && n.perBunch > 0 ? +(((h.pricePerBunch - n.perBunch) / n.perBunch) * 100).toFixed(1) : null,
          asOf: h.asOf, unit: "속", marketName: "양재 화훼공판장" });
      }
      const asOf = items.reduce((a, it) => (it.asOf > a ? it.asOf : a), items[0]?.asOf ?? null);
      return send(response, 200, { source: "aT 화훼공판장 경매 (flower.at.or.kr)", asOf, count: items.length, items });
    }

    // /api/flower/<id> — 화훼 상세: 일별 대표가 시계열(원/속) + 등급 특/상. vwapPerKg 필드에 원/속을 담아 상세 렌더 재사용.
    if (url.pathname.startsWith("/api/flower/")) {
      const id = url.pathname.slice("/api/flower/".length);
      if (!FLOWER_IDS.includes(id)) return send(response, 404, { error: "unknown_flower", id });
      // 잔여거래일(극소물량) 제외 — 대표가와 같은 기준. 안 그러면 차트에 310속짜리 가짜 급락이 찍힌다.
      const series = representativeFlowerDays(loadFlowerSeries(id));
      if (!series.length) return send(response, 404, { error: "flower_not_collected", id, hint: "collect-flower.js 로 수집" });
      const seriesOut = series.map((d) => ({ d: d.asOf, v: d.headlinePerBunch, q: d.totalBunch }));
      const grades = {};
      for (const d of series) {
        for (const g of d.gradePrices || []) (grades[g.grade] ||= []).push({ date: d.asOf, vwapPerKg: g.vwapPerBunch, volumeKg: g.volumeBunch });
      }
      const last = series[series.length - 1];
      const today = (last.gradePrices || []).map((g) => ({ grade: g.grade, vwapPerKg: g.vwapPerBunch, volumeShare: g.volumeShare }));
      return send(response, 200, { flowerId: id, asOf: last.asOf, name: last.pumName, pricePerBunch: last.headlinePerBunch, series: seriesOut, grades, today, unit: "속", marketName: "양재 화훼공판장", source: "aT 화훼공판장 경매 (flower.at.or.kr)" });
    }

    if (url.pathname === "/api/kamis/cheongyang/year") {
      try {
        const raw = fs.readFileSync(path.join(ROOT, ".cache", "kamis", "cheongyang-year.json"), "utf8");
        const data = JSON.parse(raw);
        const MIN_YEARS = 3;
        // 1순위: 30년 CSV로 만든 평년 baseline(.cache/normal/cheongyang.json).
        //        없으면 2순위: 연도별 캐시로 즉석 계산(직전 5년 동기).
        const baseline = loadNormalBaseline("cheongyang");
        let normalSeries, normal;
        if (baseline?.perKgByMMDD) {
          const r = normalFromBaseline(data.series, baseline);
          const size = baseline.dominantUnit?.size || 1;
          normalSeries = r.normalSeries;
          normal = r.latest?.normal
            ? { perKg: r.latest.normal, unitSize: size, unitName: baseline.dominantUnit?.name || "kg",
                packageNormal: r.latest.normal * size, yearsUsed: r.latest.yearsUsed, years: baseline.years, asOf: r.latest.date, source: baseline.source }
            : null;
        } else {
          const r = computeNormalSeries(data.series, { years: 5, windowDays: 7 });
          normalSeries = r.normalSeries.map((n) => (n.yearsUsed >= MIN_YEARS ? n : { date: n.date, normal: null, yearsUsed: n.yearsUsed }));
          normal = r.latest?.normal && r.latest.yearsUsed >= MIN_YEARS
            ? { perKg: r.latest.normal, unitSize: 1, unitName: "kg", packageNormal: r.latest.normal, yearsUsed: r.latest.yearsUsed, asOf: r.latest.date }
            : null;
        }
        return send(response, 200, { ...data, normalSeries, normal });
      } catch {
        return send(response, 404, { error: "year_not_collected", hint: "npm run collect:year 로 먼저 수집하세요" });
      }
    }

    // /api/wholesale/<cropId> — 당일 시장별·30분봉·최근체결(품목별 캐시)
    if (url.pathname.startsWith("/api/wholesale/")) {
      const cropId = url.pathname.slice("/api/wholesale/".length);
      const crop = cropOf(cropId);
      if (!crop) return send(response, 404, { error: "unknown_crop", cropId });
      const date = url.searchParams.get("date");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "")) return send(response, 400, { error: "date_required", format: "YYYY-MM-DD" });
      const day = await loadWholesaleDay(date, { fresh: url.searchParams.get("fresh") === "1", cacheOnly: url.searchParams.get("cacheOnly") === "1", codes: crop, cropId });
      return send(response, 200, { ...day, product: crop, qualityRule: "kg 단가가 전체 중앙값의 0.1~10배 범위인 거래만 집계" });
    }

    // /api/history/<cropId> — 최근 N영업일 일별 경락가 집계(품목별 캐시)
    if (url.pathname.startsWith("/api/history/")) {
      const cropId = url.pathname.slice("/api/history/".length);
      const crop = cropOf(cropId);
      if (!crop) return send(response, 404, { error: "unknown_crop", cropId });
      const end = url.searchParams.get("end");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end || "")) return send(response, 400, { error: "end_required", format: "YYYY-MM-DD" });
      const days = Math.min(60, Math.max(1, Number(url.searchParams.get("days") || 30)));
      const cacheOnly = url.searchParams.get("cacheOnly") === "1";
      const dates = businessDaysBack(end, days);
      const series = [];
      for (const date of dates) {
        try {
          const day = await loadWholesaleDay(date, { light: true, cacheOnly, codes: crop, cropId });
          if (day.dailyBar) series.push(day.dailyBar);
        } catch { /* 결측일(휴장·데이터 없음)은 건너뛴다 */ }
      }
      return send(response, 200, {
        source: "aT 전국 공영도매시장 실시간 경매정보 (일별 경락가 집계)",
        product: crop, end, requestedDays: days, tradedDays: series.length,
        fetchedAt: new Date().toISOString(), series, stats: historyStats(series),
      });
    }

    if (url.pathname === "/api/origin/cheongyang") {
      const date = url.searchParams.get("date");
      if (!/^\d{8}$/.test(date || "")) return send(response, 400, { error: "date_required", format: "YYYYMMDD" });
      const iso0 = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
      const fresh = url.searchParams.get("fresh") === "1";
      // 산지공판장은 날마다 거래가 없어, latest=1이면 요청일부터 최근 가용 거래일로 폴백(최대 12영업일)
      if (url.searchParams.get("latest") === "1") {
        const cands = businessDaysBack(iso0, 12).reverse(); // 최신→과거
        let day = null, usedIso = iso0;
        for (const d of cands) {
          const c = await loadOriginDay(d, { fresh: fresh && d === iso0 });
          if (!day) { day = c; usedIso = d; }
          if (c.marketCount > 0) { day = c; usedIso = d; break; }
        }
        return send(response, 200, { source: day.source, fetchedAt: day.fetchedAt, asOf: usedIso.replaceAll("-", ""), requestedDate: date, product: CHEONGYANG, marketCount: day.marketCount, gradePrices: day.gradePrices, markets: day.markets });
      }
      const day = await loadOriginDay(iso0, { fresh });
      return send(response, 200, { source: day.source, fetchedAt: day.fetchedAt, asOf: date, product: CHEONGYANG, marketCount: day.marketCount, gradePrices: day.gradePrices, markets: day.markets });
    }

    // 등급별(특/상) 30일 경락 시계열 — 경매원천정보(katOrigin, 정산 후) 일별 집계
    // /api/grades/<cropId> — 품목별 등급 일별 시계열(katOrigin, 품목별 캐시). cheongyang도 이 라우트.
    if (url.pathname.startsWith("/api/grades/")) {
      const cropId = url.pathname.slice("/api/grades/".length);
      const crop = cropOf(cropId);
      if (!crop) return send(response, 404, { error: "unknown_crop", cropId });
      const end = url.searchParams.get("end");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(end || "")) return send(response, 400, { error: "end_required", format: "YYYY-MM-DD" });
      const days = Math.min(1600, Math.max(1, Number(url.searchParams.get("days") || 30)));
      const dates = businessDaysBack(end, days);
      const grades = {};
      const today = {};
      let tradedDays = 0;
      // 캐시 전용: 수집(collect-grades)된 날만 서빙. 미수집 품목이 상세 진입해도 온디맨드 대량 조회하지 않음.
      for (const date of dates) {
        const day = readKatOriginCache(date, cropId);
        if (!day?.gradePrices?.length) continue;
        tradedDays += 1;
        for (const g of day.gradePrices) {
          if (g.grade === "등급 미상") continue;
          (grades[g.grade] ||= []).push({ date, vwapPerKg: g.vwapPerKg, lowPerKg: g.lowPerKg, highPerKg: g.highPerKg, volumeKg: g.volumeKg });
          today[g.grade] = { grade: g.grade, vwapPerKg: g.vwapPerKg, volumeKg: g.volumeKg, volumeShare: g.volumeShare, lowPerKg: g.lowPerKg, highPerKg: g.highPerKg };
        }
      }
      return send(response, 200, { source: "aT 전국 공영도매시장 경매원천정보 등급별 (일별)", product: crop, cropId, end, requestedDays: days, tradedDays, gradeNames: Object.keys(grades), grades, today: Object.values(today), fetchedAt: new Date().toISOString() });
    }

    // 시장비교 화면 — 32개 도매시장 낙찰가(공식 API·스크래퍼 캐시). 캐시 전용.
    if (url.pathname.startsWith("/api/markets/") && url.pathname !== "/api/markets/realtime") {
      const cropId = url.pathname.slice("/api/markets/".length);
      if (!cropOf(cropId)) return send(response, 404, { error: "unknown_crop", cropId });
      return send(response, 200, loadKatMarketSummary(cropId));
    }

    if (url.pathname === "/api/markets/realtime") {
      if (!url.searchParams.get("date")) return send(response, 400, { error: "date_required", format: "YYYY-MM-DD" });
      const target = upstreamUrl("katRealTime2/trades2", url, {
        date: "trd_clcln_ymd", market: "whsl_mrkt_cd", corporation: "corp_cd",
        large: "gds_lclsf_cd", middle: "gds_mclsf_cd", small: "gds_sclsf_cd",
        grade: "grd_cd", size: "sz_cd", unit: "unit_cd", origin: "plor_cd",
      });
      const payload = await cachedJson(target);
      const quality = filterTradeOutliers(itemsOf(payload).map(normalizeTrade));
      return send(response, 200, { source: "aT 전국 공영도매시장 실시간 경매정보", fetchedAt: new Date().toISOString(), count: quality.accepted.length, excludedCount: quality.excludedCount, qualityRule: "kg 단가가 전체 중앙값의 0.1~10배 범위인 거래만 제공", trades: quality.accepted });
    }

    // /api/retail/<cropId> — KAMIS 소매가격(전국 평균) 상세 '소비자가' 탭 (KAMIS 버전). 캐시 전용.
    if (url.pathname.startsWith("/api/retail/")) {
      const id = url.pathname.slice("/api/retail/".length);
      const crop = cropOf(id);
      if (!crop) return send(response, 404, { error: "unknown_crop", id });
      if (!crop.retail) return send(response, 404, { error: "no_retail", id, hint: "KAMIS 소매 조사 없는 품목" });
      const todayIso = /^\d{4}-\d{2}-\d{2}$/.test(url.searchParams.get("today") || "") ? url.searchParams.get("today") : new Date().toISOString().slice(0, 10);
      const dayFiles = readRetailDays();
      if (!dayFiles.length) return send(response, 404, { error: "retail_not_collected", id, hint: "collect-retail.js 로 수집" });
      const out = buildRetail(id, crop.retail, dayFiles, todayIso);
      if (!out) return send(response, 404, { error: "retail_not_in_season", id, hint: "최근 캐시에 이 품목(지정 품종·등급) 소매 조사가 없음 — 계절 품목이거나 코드 확인" });
      return send(response, 200, { ...out, name: crop.name });
    }

    if (url.pathname === "/api/codes/goods") {
      const payload = await cachedJson(upstreamUrl("katCode/goods", url, { large: "gds_lclsf_cd", middle: "gds_mclsf_cd", small: "gds_sclsf_cd" }));
      return send(response, 200, { source: "aT 농축수산물 표준코드", fetchedAt: new Date().toISOString(), items: itemsOf(payload) });
    }

    if (url.pathname === "/api/codes/markets") {
      // 캐노니컬 청과 도매시장 32곳(부산국제수산 제외). raw=1이면 aT 표준코드 원본(33곳).
      if (url.searchParams.get("raw") === "1") {
        const payload = await cachedJson(upstreamUrl("katCode/wholesaleMarkets", url, { market: "whsl_mrkt_cd" }));
        return send(response, 200, { source: "aT 농축수산물 표준코드", fetchedAt: new Date().toISOString(), items: itemsOf(payload) });
      }
      const items = WHOLESALE_MARKETS.map((m) => ({ whsl_mrkt_cd: m.code, whsl_mrkt_nm: m.name, region: m.region }));
      return send(response, 200, { source: "aT 공영도매시장(청과 32곳·부산국제수산 제외)", count: items.length, fetchedAt: new Date().toISOString(), items });
    }
  } catch (error) {
    if (error.message === "MARKET_KEY_MISSING") return send(response, 503, { error: "market_key_missing" });
    if (error.message === "KAMIS_KEY_MISSING") return send(response, 503, { error: "kamis_key_missing" });
    if (error.message === "ORIGIN_KEY_MISSING") return send(response, 503, { error: "origin_key_missing" });
    return send(response, 502, { error: "upstream_failed", detail: error.name === "AbortError" ? "timeout" : error.message });
  }

  return send(response, 404, { error: "not_found" });
}

// route는 정적 스냅샷 덤프(dump-static.js)에서 인프로세스로 재사용한다 → 응답 형태 100% 일치.
export { route };

// 이 파일을 직접 실행할 때만 리스너를 띄운다(import 시엔 서버 미기동).
const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  http.createServer((request, response) => {
    const allowed = (process.env.AGRIBOARD_ALLOWED_ORIGINS || "http://localhost:5175").split(",");
    const origin = request.headers.origin;
    if (origin && allowed.includes(origin)) response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    route(request, response).catch(() => send(response, 500, { error: "internal_error" }));
  }).listen(PORT, "127.0.0.1", () => {
    console.log(`Agriboard API listening on http://127.0.0.1:${PORT}`);
  });
}
