/* ── KAMIS 소매가격 응답 → 상세 '소비자가' 탭 뷰모델 (KAMIS 버전) ───────────────
   /api/retail/<id>(server/retail.js)와 경락(auction)을 받아 화면이 바로 그릴 문자열·톤·비교값을 만든다.
   순수 모듈(node --test) — 훅(useLive)은 import.meta.env 때문에 테스트 불가.
   · 경락 = 상세 헤더와 **같은 값**(차트 등급의 마지막 거래일 원/kg), 축 = 헤더와 **같은 상자 단위**(boxKg).
     2026-11-03 — 전엔 최근 5거래일 평균·원/kg이라 헤더(원/10kg·마지막 거래일)와 단위도 값도 달랐다
     (청양 특 11/2: 헤더 48,500원 vs 탭 5,379원/kg). 상자 없는 품목(boxKg 1)은 kg 축.
   · 무게 단위(perKgFactor 있음)만 상자/kg 환산·경락 배율. 개수 단위는 소매 단위 그대로, 배율 없음.
   · 비교 4행(전주·1개월 전·1년 전·평년)은 전부 KAMIS 자체 값. null이면 행을 뺀다.
   · 신선도: 조사일이 today 기준 7일 초과면 stale — 숨기지 않고 'N일 전 조사'로 적는다. */
const STALE_DAYS = 7;
const fmt = (n) => Math.round(n || 0).toLocaleString("ko-KR");
const pm = (v) => `${v > 0 ? "+" : ""}${v}%`;

export function tone(v) {
  if (v == null) return null;
  return v > 1 ? "up" : v < -1 ? "down" : "flat";
}

function label(iso) { const [, m, d] = String(iso).split("-"); return `${+m}/${+d}`; }

function staleDaysOf(asOf, today) {
  if (!asOf || !today) return null;
  const d = Math.round((Date.parse(today) - Date.parse(asOf)) / 86400000);
  return d > 0 ? d : 0;
}

// auction: { perKg, date, gradeLabel? } — 헤더가 보여주는 그 거래일·그 등급. boxKg: 헤더 상자 kg(없으면 1 = kg 축).
export function retailView(rd, { auction = null, boxKg = 1, today = null } = {}) {
  if (!rd || rd.price == null) return null;
  const perKg = rd.perKgFactor ? rd.pricePerKg : null;
  const box = boxKg > 1 ? boxKg : 1;
  const unitLabel = box > 1 ? `${box}kg` : "kg";
  // 같은 시기끼리만 비교 — 경락일과 소매 조사일이 7일 넘게 떨어지면(적상추: 가락 10/13에 끊김) 배율을 내지 않는다.
  const gap = auction?.date && rd.asOf ? Math.abs(Date.parse(rd.asOf) - Date.parse(auction.date)) / 86400000 : 0;
  const tooFar = gap > STALE_DAYS;
  const compare = perKg && auction?.perKg > 0 && !tooFar
    ? {
      unit: unitLabel,
      auctionValue: Math.round(auction.perKg * box), // = 헤더 숫자(같은 반올림)
      retailValue: Math.round(perKg * box),
      ratio: Math.round((perKg / auction.perKg) * 10) / 10,
      auctionLabel: ["가락 경락", auction.gradeLabel && `‘${auction.gradeLabel}’`, label(auction.date)].filter(Boolean).join(" · "),
      retailLabel: `전국 소매 · KAMIS ${label(rd.asOf)}`,
    }
    : null;
  const noCompareText = compare || !perKg ? null
    : tooFar && auction?.perKg > 0 ? `가락 경락이 ${label(auction.date)} 이후 없어 같은 시기끼리 비교할 수 없습니다.`
      : "경락 자료가 없어 비교할 수 없습니다.";
  // 그때 가격: 무게 단위면 큰 숫자와 같은 축(상자 환산 또는 kg당)으로, 개수 단위면 조사 단위 그대로("그때 5,118원/1포기").
  const baseText = (base) => base == null ? null
    : !rd.perKgFactor ? `당시 ${fmt(base)}원/${rd.unit}`
      : box > 1 ? `당시 ${fmt(base * rd.perKgFactor * box)}원/${unitLabel}`
        : `당시 kg당 ${fmt(base * rd.perKgFactor)}원`;
  const rows = [
    { k: "w", label: "전주 대비", v: rd.d7, base: rd.prevWeek },
    { k: "m", label: "1개월 전 대비", v: rd.d30, base: rd.prevMonth },
    { k: "y", label: "1년 전 대비", v: rd.d365, base: rd.prevYear },
    { k: "n", label: "평년 대비", v: rd.normalPct, base: rd.normal },
  ].filter((r) => r.v != null).map((r) => ({ ...r, txt: pm(r.v), tone: tone(r.v), baseText: baseText(r.base) }));
  const series = (rd.series || []).filter((p) => p?.price != null);
  const pts = series.map((p) => p.price);
  const staleDays = today ? staleDaysOf(rd.asOf, today) : rd.staleDays ?? null;
  const stale = staleDays != null && staleDays > STALE_DAYS;
  const when = stale ? `${staleDays}일 전 조사` : `${label(rd.asOf)} 조사`;
  // KAMIS kind_name은 품목명이 빠진 경우가 많다("밤(1kg)"=고구마, "청(100g)"=청상추) → 품목명을 앞에 붙인다.
  const kind = String(rd.kindName || "");
  const title = rd.name && !kind.includes(rd.name) ? `${rd.name} ${kind}`.trim() : kind;
  return {
    kindName: rd.kindName, title, unit: rd.unit, price: rd.price,
    priceText: `${fmt(rd.price)}원`,
    perKg, // 숫자(무게 단위만)
    perKgText: perKg ? `kg당 ${fmt(perKg)}원` : null,
    // 화면 큰 숫자 — 무게 단위면 헤더와 같은 상자 환산(상자 없으면 kg당), 개수 단위면 조사 단위 그대로.
    bigValue: perKg ? Math.round(perKg * box) : rd.price,
    bigUnit: perKg ? (box > 1 ? `${unitLabel} 환산` : "kg당") : `${rd.unit} 기준`,
    subText: perKg ? `${rd.unit}에 ${fmt(rd.price)}원` : null,
    sparkRange: series.length >= 2 ? `${label(series[0].date)}~${label(series[series.length - 1].date)}` : null,
    d7: rd.d7 ?? null, d7Text: rd.d7 == null ? null : pm(rd.d7), d7Tone: tone(rd.d7),
    compare, noCompareText, rows,
    spark: pts.length >= 2 ? pts : null,
    asOfLabel: label(rd.asOf), staleDays, stale,
    footer: `KAMIS 소매가격 · 전국 평균 · ${rd.rankName || "상품"} 기준 · ${when}`,
  };
}
