/* ── 청양고추 실데이터 훅 ────────────────────────────────────────────────
   KAMIS 조사가격 + 30일 경락 이력 + 당일 공영도매시장 실거래를 받아
   MTS crop 형태({price,d1,dy,dir,realSeries,realMarkets})로 변환한다.     */
import { useEffect, useState } from "react";
import { apiGet } from "./api.js";
import { flowerDetailPatch } from "./flower-detail.js";

// 화훼 품목(원/속, flower.at.or.kr 경로). server/flower.js의 FLOWERS와 같은 키를 쓴다.
const FLOWER_CROP_IDS = new Set(["rose", "chrys", "gerbera"]);

// 데모 빌드에서만 "오늘"을 스냅샷 기준일로 고정(VITE_DEMO_TODAY=YYYY-MM-DD).
// 미설정 시 실시간 날짜 그대로 — 프로덕션·실배포 동작 무영향.
// 목적: 신선도 7일 강등이 데모일에 걸려 전 품목이 "예시"로 떨어지는 것을 막는다.
export function demoToday() {
  return import.meta.env.VITE_DEMO_TODAY || new Date().toISOString().slice(0, 10);
}

// 직전 영업일(주말 제외)
function prevBusinessDay(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  do { dt.setUTCDate(dt.getUTCDate() - 1); } while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6);
  return dt.toISOString().slice(0, 10);
}
// 가락도매시장 행 찾기
function findGarak(markets) { return (markets || []).find((m) => (m.marketName || "").includes("가락")); }
// 도매 포장단위(예: "10kg 상자")에서 kg 수 추출
function unitKgOf(unit) { const m = String(unit || "").match(/([\d.]+)\s*kg/i); return m ? Number(m[1]) : 10; }
// 마지막 거래일이 오늘 기준 며칠 전인지 + 오래됨 여부(달력 7일 초과=강등).
const STALE_DAYS = 7;
function staleness(asOf, todayIso) {
  if (!asOf) return { days: null, stale: false };
  const days = Math.round((Date.parse(todayIso) - Date.parse(asOf)) / 86400000);
  return { days: days > 0 ? days : 0, stale: days > STALE_DAYS };
}

export function useCheongyang() {
  const [crop, setCrop] = useState(null);
  const [state, setState] = useState("loading");

  useEffect(() => {
    let active = true;
    let kamis = null;
    apiGet("/api/kamis/cheongyang")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("kamis"))))
      .then((k) => {
        if (!active) return null;
        kamis = k;
        // 시세판/목록 헤드라인은 도매 상자단위(원/포장) 우선 — 다른 품목과 단위 일치(product-direction §6).
        // 원/kg(pricePerKg)은 상세 계산·보조표시용으로 보관.
        const base = {
          id: "cheongyang", name: "청양고추", group: "과채류", cat: "과채",
          unit: k.packagePrice != null ? k.unit : "kg", real: true,
          photo: `${import.meta.env.BASE_URL}cheongyang-pepper.webp`,
          price: k.packagePrice ?? k.pricePerKg, pricePerKg: k.pricePerKg, packagePrice: k.packagePrice, packageUnit: k.unit,
          d1: k.changePercent ?? 0, dy: null, dir: (k.changePercent ?? 0) >= 0 ? "up" : "down",
        };
        setCrop(base);
        setState("ready");
        // 등급별(특/상/보통/중/하) 30일 시계열 — 무거우므로 비차단으로 별도 로드
        apiGet(`/api/grades/cheongyang?end=${k.asOf}&days=1300`).then((r) => (r.ok ? r.json() : null))
          .then((gd) => { if (active && gd?.grades && Object.keys(gd.grades).length) setCrop((prev) => ({ ...(prev || {}), gradeSeries: gd.grades, gradeToday: gd.today })); })
          .catch(() => {});
        // 산지공판장 공판장별 비교 — latest=1로 최근 가용 거래일 스냅샷(날마다 거래가 없어 폴백)
        apiGet(`/api/origin/cheongyang?date=${k.asOf.replaceAll("-", "")}&latest=1`).then((r) => (r.ok ? r.json() : null))
          .then((od) => {
            if (!active || !od?.markets?.length) return;
            const ms = od.markets, totalVol = ms.reduce((s, m) => s + m.volumeKg, 0);
            const avg = totalVol ? ms.reduce((s, m) => s + m.vwapPerKg * m.volumeKg, 0) / totalVol : 0;
            const mx = Math.max(...ms.map((m) => m.vwapPerKg)), mn = Math.min(...ms.map((m) => m.vwapPerKg));
            setCrop((prev) => ({ ...(prev || {}), originAsOf: od.asOf, originMarkets: ms.map((m) => { const chg = avg ? +(((m.vwapPerKg - avg) / avg) * 100).toFixed(1) : 0; return { code: m.marketCode, n: m.marketName, prov: "", price: m.vwapPerKg, chg, dir: chg >= 0 ? "up" : "down", vol: Math.round(m.volumeKg), tradeCount: m.tradeCount, hi: m.vwapPerKg === mx, lo: m.vwapPerKg === mn }; }) }));
          })
          .catch(() => {});
        return Promise.all([
          apiGet("/api/kamis/cheongyang/year").then((r) => (r.ok ? r.json() : null)).catch(() => null),
          apiGet(`/api/wholesale/cheongyang?date=${k.asOf}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          apiGet(`/api/origin/cheongyang?date=${k.asOf.replaceAll("-", "")}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          apiGet(`/api/history/cheongyang?end=${k.asOf}&days=30`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          apiGet(`/api/wholesale/cheongyang?date=${prevBusinessDay(k.asOf)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null),
        ]);
      })
      .then((res) => {
        if (!active || !res) return;
        let [year, wholesale, origin, history, prevWholesale] = res;
        // 장중 부분 자료 방어(2026-09-11): 낮에 열면 오늘치 실시간 경매가 몇 로트뿐이라(가락 1,084kg·vwap 51,300원/kg)
        // 헤더가 51,300원/10kg, 시장비교 가락 행이 513,000원으로 튀었다. 오늘 가락 반입이 전 거래일의 10% 미만이면
        // 아직 경매가 덜 끝난 것으로 보고 전 거래일 자료를 그대로 쓴다(배추 840kg 극소물량 규칙과 같은 10%).
        {
          const gT = findGarak(wholesale?.markets), gP = findGarak(prevWholesale?.markets);
          if (gT && gP && gP.volumeKg > 0 && gT.volumeKg < gP.volumeKg * 0.1) { wholesale = prevWholesale; prevWholesale = null; }
        }
        const patch = {};
        if (year?.series?.length >= 7) {
          patch.yearSeries = year.series; // 원/kg
          // 평년(최근 5개년 동기 평균, 30년 CSV 기반) — 원/kg
          if (year.normal?.perKg != null) {
            const normPerKg = year.normal.perKg;
            const garakPerKg = findGarak(wholesale?.markets)?.vwapPerKg;
            const dyBase = garakPerKg > 0 ? garakPerKg : (kamis?.pricePerKg > 0 ? kamis.pricePerKg : null);
            if (dyBase != null) patch.dy = +(((dyBase - normPerKg) / normPerKg) * 100).toFixed(1);
            patch.normalPrice = normPerKg;
            patch.normalYears = year.normal.yearsUsed;
            if (year.normalSeries?.length === year.series.length) patch.normalSeries = year.normalSeries;
          }
        }
        // 일봉 이력(날짜별 vwap·고/저) — 차트용
        if (history?.series?.length) patch.dailyBars = history.series;
        // 가락도매시장 당일 경락(도매 포장단위) + 전일 대비(가락 기준)
        const gToday = findGarak(wholesale?.markets);
        if (gToday) {
          const unitKg = unitKgOf(gToday.packageUnit);
          // 상자가는 vwap × 상자kg. 서버 averagePackagePrice는 지배 포장군만 반영해 불안정(시장비교 화면과 같은 규칙).
          const pkg = Math.round(gToday.vwapPerKg * unitKg);
          const gPrev = findGarak(prevWholesale?.markets);
          let changePct = null, changeWon = null, dir = "flat";
          if (gPrev?.vwapPerKg) {
            changePct = +(((gToday.vwapPerKg - gPrev.vwapPerKg) / gPrev.vwapPerKg) * 100).toFixed(1);
            const prevPkg = Math.round(gPrev.vwapPerKg * unitKgOf(gPrev.packageUnit));
            changeWon = pkg - prevPkg;
          } else {
            changePct = kamis?.changePercent ?? 0; // 전일 가락 미거래 시 KAMIS 등락률로 대체
            changeWon = Math.round(pkg * changePct / 100);
          }
          dir = changePct >= 0 ? "up" : "down";
          const gUnit = gToday.packageUnit || `${unitKg}kg`;
          patch.garak = { pricePerKg: gToday.vwapPerKg, packagePrice: pkg, packageUnit: gUnit, changePct, changeWon, dir, asOf: wholesale.asOf };
          // 리스트/헤더 대표가 = 가락시장 경락(전등급). KAMIS 조사가 대신 aT 가락 경락 사용(CLAUDE.md '헤더=aT 가락 경락').
          patch.price = pkg; patch.packagePrice = pkg; patch.pricePerKg = gToday.vwapPerKg;
          patch.packageUnit = gUnit; patch.unit = gUnit; patch.d1 = changePct; patch.dir = dir; patch.priceSource = "가락시장 경락";
        }
        if (wholesale?.markets?.length) {
          const ms = wholesale.markets;
          const totalVolume = ms.reduce((sum, m) => sum + m.volumeKg, 0);
          const avg = wholesale.dailyBar?.vwap || Math.round(ms.reduce((sum, m) => sum + m.vwapPerKg * m.volumeKg, 0) / totalVolume);
          const mx = Math.max(...ms.map((m) => m.vwapPerKg)), mn = Math.min(...ms.map((m) => m.vwapPerKg));
          patch.realMarkets = ms.map((m) => {
            const chg = +(((m.vwapPerKg - avg) / avg) * 100).toFixed(1);
            return { code: m.marketCode, n: m.marketName, prov: "", price: m.vwapPerKg, chg, dir: chg >= 0 ? "up" : "down", vol: Math.round(m.volumeKg), tradeCount: m.tradeCount, packagePrice: m.averagePackagePrice, packageUnit: m.packageUnit, asOf: m.asOf, hi: m.vwapPerKg === mx, lo: m.vwapPerKg === mn };
          });
          const gradePrices = origin?.gradePrices?.length ? origin.gradePrices : (wholesale.gradePrices || []).filter((g) => g.grade !== "등급 미상");
          patch.realGrades = gradePrices.map((g) => ({ name: g.grade, price: g.vwapPerKg, low: g.lowPerKg, high: g.highPerKg, vol: Math.round(g.volumeKg), share: g.volumeShare, tradeCount: g.tradeCount }));
          patch.realWholesale = { asOf: wholesale.asOf, marketCount: wholesale.marketCount, tradeCount: wholesale.tradeCount, excludedCount: wholesale.excludedCount, totalVolume: Math.round(totalVolume), source: wholesale.source, fetchedAt: wholesale.fetchedAt, gradeSource: origin?.gradePrices?.length ? origin.source : null, gradeMarketCount: origin?.marketCount || 0 };
        }
        if (Object.keys(patch).length) setCrop((prev) => ({ ...(prev || {}), ...patch }));
      })
      // 침묵 실패 금지 — 배너만 띄우고 원인을 버리면 디버깅이 불가능하다(실제로 그래서 헤맸다).
      .catch((e) => { console.error("[agriboard] useCheongyang 실패:", e); if (active) setState("error"); });
    return () => { active = false; };
  }, []);

  return { crop, state };
}

/* ── 다품목 헤드라인(aT 가락시장 낙찰가) ─────────────────────────────────
   한 번의 board2 호출로 여러 품목의 당일가·전일대비를 받아 id→시세 맵으로.
   마지막 거래일이 7일 초과로 오래되면 realPrice=false로 예시 강등.          */
export function useBoard() {
  const [board, setBoard] = useState({});
  const [error, setError] = useState(false); // 실패를 침묵시키지 않는다 — 홈 배너로 노출
  // 진입 화면이 이걸 기다린다. 성공·실패 어느 쪽이든 '끝났으면' 준비된 것으로 본다 —
  // 실패했는데 진입 화면에 갇히면 안 된다(splash.js 참고).
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const today = demoToday();
    apiGet("/api/board2")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("board2"))))
      .then((data) => {
        if (!active) return;
        if (!data?.items) { console.error("[agriboard] board2 응답에 items 없음:", data); setError(true); return; }
        const map = {};
        for (const it of data.items) {
          if (it.pricePerKg == null) continue;
          const { days, stale } = staleness(it.asOf, today);
          map[it.id] = {
            pricePerKg: it.pricePerKg,
            d1: it.changePercent ?? 0, dir: it.changePercent == null ? "flat" : it.changePercent >= 0 ? "up" : "down",
            // 목록은 전주 대비를 쓴다 — 하루 등락은 되돌림(방향 지속 43.6%)에 요일 효과까지 섞인다.
            d7: it.changePercentWeek, dirWeek: it.dirWeek,
            // 평년도 봉·대표가와 같은 aT 낙찰가 기준(예전 KAMIS 조사가 평년은 지표가 달라 2.4배 어긋났다)
            dy: it.dyPercent, normalPrice: it.normalPerKg, normalYears: it.normalYears,
            // prevDate = 전일대비가 실제로 며칠 전과의 비교인지. 행이 인접해도 날짜가 인접하다는
            // 보장이 없다 — 생강이 8일 전과 비교돼 "어제보다 +162.5%"로 나왔다(change-label.js).
            realPrice: !stale, asOf: it.asOf, prevDate: it.prevDate ?? null, staleDays: days,
            market: it.market, marketName: it.marketName, priceSource: `${it.marketName || "가락시장"} 낙찰가`,
          };
        }
        setBoard(map);
      })
      .catch((e) => { console.error("[agriboard] useBoard(board2) 실패:", e); if (active) setError(true); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  return { board, error, loading };
}

/* ── 화훼(장미·국화) 대표가 — flower.at.or.kr 화훼공판장 ────────────────────
   원/속. 청과 board2와 별개 소스라 별도 훅. 신선도 7일 강등 재사용.            */
export function useFlowers() {
  const [board, setBoard] = useState({});
  // 진입 화면 체크리스트가 이걸 읽는다 — 성공·실패 무관하게 '끝났나'만 본다.
  // (빈 board로 판별하면 실패·무거래일 때 영원히 안 끝난 것처럼 보인다.)
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    const today = demoToday();
    apiGet("/api/flower/board")
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("flower"))))
      .then((data) => {
        if (!active || !data?.items) return;
        const map = {};
        for (const it of data.items) {
          if (it.pricePerBunch == null) continue;
          const { days, stale } = staleness(it.asOf, today);
          map[it.id] = {
            pricePerBunch: it.pricePerBunch,
            d1: it.changePercent ?? 0, dir: it.changePercent == null ? "flat" : it.changePercent >= 0 ? "up" : "down",
            // 홈·목록·관심은 전주 대비 축이다 — 이걸 안 실으면 화훼가 홈 필터(d7 != null)에서 탈락한다.
            d7: it.changePercentWeek, dirWeek: it.dirWeek,
            // 평년은 화훼 자체 5년 캐시로 만든다(server flowerSeasonNormal) — 청과 가락 평년과 안 섞인다.
            dy: it.dyPercent, normalPrice: it.normalPerBunch, normalYears: it.normalYears,
            realPrice: !stale, asOf: it.asOf, staleDays: days,
            unit: "속", marketName: it.marketName, priceSource: `${it.marketName} 경매`,
          };
        }
        setBoard(map);
      })
      .catch(() => {})
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  return { board, loading };
}

/* ── 품목별 상세 실데이터(aT 공영도매시장) ───────────────────────────────
   상세/시장비교 화면에 들어온 품목의 30일 경락 시계열 + 당일 시장별·등급별
   실거래를 받아 청양고추와 동일한 shape(realSeries/realMarkets/realGrades)으로.
   청양고추는 useCheongyang이 더 풍부하게 처리하므로 여기선 건너뛴다.           */
export function useCropLive(cropId) {
  const [patch, setPatch] = useState(null);
  const [loading, setLoading] = useState(false); // 실데이터 도착 전 목업이 잠깐 보이는 걸 화면에서 알리기 위함

  useEffect(() => {
    if (!cropId || cropId === "cheongyang") { setPatch(null); setLoading(false); return undefined; }
    let active = true;
    setPatch(null);
    setLoading(true);

    // 화훼: aT 대신 flower.at.or.kr 상세 — gradeSeries/gradeToday를 청과와 동일 shape으로.
    // 목록은 server의 FLOWER_IDS와 맞춰야 한다(품목 추가 시 여기도 함께).
    if (FLOWER_CROP_IDS.has(cropId)) {
      apiGet(`/api/flower/${cropId}`).then((r) => (r.ok ? r.json() : null))
        .then((fd) => {
          if (!active) return;
          const p = flowerDetailPatch(fd); // 매핑 규칙은 flower-detail.js에 테스트로 고정
          if (p) setPatch(p);
          setLoading(false);
        })
        .catch(() => { if (active) setLoading(false); });
      return () => { active = false; };
    }

    const iso = demoToday();

    // 5년치 등급 시계열(katOrigin, 품목별 백필) — 캔들 집계(주/월/분기/…)·가격전망에 사용. 비차단·병합.
    apiGet(`/api/grades/${cropId}?end=${iso}&days=1300`).then((r) => (r.ok ? r.json() : null))
      .then((gd) => { if (active && gd?.grades && Object.keys(gd.grades).length) setPatch((prev) => ({ ...(prev || {}), gradeSeries: gd.grades, gradeToday: gd.today, real: true })); })
      .catch(() => {});

    // 시장비교 — 32개 도매시장 낙찰가(스크래핑 캐시). 비차단·병합. 응답 있으면 wholesale보다 우선.
    apiGet(`/api/markets/${cropId}`).then((r) => (r.ok ? r.json() : null))
      .then((mk) => {
        if (!active || !mk?.markets?.length) return;
        setPatch((prev) => ({
          ...(prev || {}),
          realMarkets: mk.markets.map((m) => ({ code: m.code, n: m.name, prov: m.region, price: m.price, chg: m.chg, dir: m.dir, vol: m.vol, tradeCount: m.tradeCount, asOf: m.asOf, hi: m.hi, lo: m.lo })),
          marketSeries: mk.series,
          marketsAsOf: mk.asOf,
          real: true,
        }));
      })
      .catch(() => {});

    apiGet(`/api/history/${cropId}?end=${iso}&days=30`)
      .then((r) => (r.ok ? r.json() : null))
      .then(async (history) => {
        if (!active) return;
        const p = {};
        if (history?.series?.length) {
          const s = history.series;
          p.realSeries = {
            cur: s.map((b) => b.vwap), py: null,
            labels: s.map((b) => { const [, m, d] = b.date.split("-"); return `${+m}/${+d}`; }),
          };
          const last = s.at(-1), prev = s.at(-2);
          p.price = last.vwap; p.unit = "kg";
          if (prev?.vwap) { p.d1 = +(((last.vwap - prev.vwap) / prev.vwap) * 100).toFixed(1); p.dir = p.d1 >= 0 ? "up" : "down"; }
          p.realStats = history.stats;
          p.dailyBars = s; // 일봉 OHLC (HTS 차트용)
        }
        // 시장별·등급별은 마지막 거래일 기준으로
        const asOf = history?.series?.at(-1)?.date || iso;
        const wholesale = await apiGet(`/api/wholesale/${cropId}?date=${asOf}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
        if (!active) return;
        if (wholesale?.markets?.length) {
          const ms = wholesale.markets;
          const totalVolume = ms.reduce((sum, m) => sum + m.volumeKg, 0);
          const avg = wholesale.dailyBar?.vwap || Math.round(ms.reduce((sum, m) => sum + m.vwapPerKg * m.volumeKg, 0) / totalVolume);
          const mx = Math.max(...ms.map((m) => m.vwapPerKg)), mn = Math.min(...ms.map((m) => m.vwapPerKg));
          p.realMarkets = ms.map((m) => {
            const chg = +(((m.vwapPerKg - avg) / avg) * 100).toFixed(1);
            return { code: m.marketCode, n: m.marketName, prov: "", price: m.vwapPerKg, chg, dir: chg >= 0 ? "up" : "down", vol: Math.round(m.volumeKg), tradeCount: m.tradeCount, packagePrice: m.averagePackagePrice, packageUnit: m.packageUnit, asOf: m.asOf, hi: m.vwapPerKg === mx, lo: m.vwapPerKg === mn };
          });
          p.realGrades = (wholesale.gradePrices || []).filter((g) => g.grade !== "등급 미상")
            .map((g) => ({ name: g.grade, price: g.vwapPerKg, low: g.lowPerKg, high: g.highPerKg, vol: Math.round(g.volumeKg), share: g.volumeShare, tradeCount: g.tradeCount }));
          p.realWholesale = { asOf: wholesale.asOf, marketCount: wholesale.marketCount, tradeCount: wholesale.tradeCount, excludedCount: wholesale.excludedCount, totalVolume: Math.round(totalVolume), source: wholesale.source, fetchedAt: wholesale.fetchedAt };
          if (p.price == null && wholesale.dailyBar) { p.price = wholesale.dailyBar.vwap; p.unit = "kg"; }
        }
        if (active && Object.keys(p).length) setPatch((prev) => ({ ...(prev || {}), ...p, realMarkets: prev?.realMarkets ?? p.realMarkets, marketSeries: prev?.marketSeries ?? p.marketSeries, real: true }));
        if (active) setLoading(false);
      })
      .catch(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [cropId]);

  return { patch, loading };
}


// KAMIS 소매가격(전국 평균) — 상세 '소비자가' 탭(KAMIS 버전). 기존 3개 fetch·스플래시 조건과 독립.
// 값이 없으면(404·미수집·소매 조사 없는 품목) null → 탭 자체를 숨긴다. 청양·화훼에서도 같이 돈다.
export function useRetail(cropId) {
  const [data, setData] = useState(null);
  useEffect(() => {
    if (!cropId) { setData(null); return undefined; }
    let active = true;
    setData(null);
    apiGet(`/api/retail/${cropId}`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (active) setData(d && d.price != null ? d : null); })
      .catch(() => { if (active) setData(null); });
    return () => { active = false; };
  }, [cropId]);
  return data;
}
