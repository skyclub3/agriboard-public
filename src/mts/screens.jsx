/* ── MTS 화면 — 시세/품목/상세/시장비교/출하타이밍/관심/내정보 ──────────
   프로토타입(hort-app.jsx) 1:1 이식. 폰 프레임은 셸에서 처리하므로 각
   화면은 <>헤더 + 스크롤영역 + (선택)하단 CTA</> 구조만 반환한다.          */
import { useEffect, useMemo, useState } from "react";
import { T, mono, amt, won, CATS, CAT_ALL, CAT_DOT, CAT_LABEL, markets, sparkOf } from "./data.js";
import { computeOutlook } from "./indicators.js";
import { gradeAxis, gradeLabel } from "./grades.js";
import { RANGES, buildRangeBars, dropThinDays, seasonalNormalMap } from "./candle-bars.js";
import { watchAlerts } from "./watch-alerts.js";
import { prevLabel } from "./change-label.js";
import { retailView } from "./retail-detail.js";
import { fromGradeBars, ymOf } from "./price-calendar.js";
import { PriceCalendar } from "./price-calendar.jsx";
import { demoToday, useRetail } from "./useLive.js";
import { AreaSpark, Chg, Chips, CropIcon, Header, HtsChart, Icon, MA_DEF, MarketDevChart, NORMAL_COLOR, Spark, Tag, ThemeToggle } from "./ui.jsx";

const SCROLL = { flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch" };

// ── 시세 대시보드 (프리미엄) ────────────────────────────────────────────
// 모듈 상수지만 게터로 T를 렌더 시점에 읽는다 — 다크모드 전환(T 제자리 교체) 반영 위해 값 복사 금지.
const CARD = { get background() { return T.panel; }, borderRadius: 18, boxShadow: "0 2px 16px rgba(20,45,32,.05)", get border() { return `1px solid ${T.line2}`; } };

function SectionHead({ label, icon, color, caption, action }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "22px 4px 9px" }}>
      {icon && <span style={{ width: 21, height: 21, borderRadius: 7, background: color === T.up ? T.upBg : T.downBg, display: "grid", placeItems: "center", flexShrink: 0 }}><Icon n={icon} s={13} c={color} sw={2.8} /></span>}
      <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-.02em" }}>{label}</span>
      {caption && <span style={{ marginLeft: "auto", fontSize: 12.5, color: T.ink3 }}>{caption}</span>}
      {action && <button type="button" onClick={action.onClick} style={{ marginLeft: "auto", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, color: T.greenD, display: "inline-flex", alignItems: "center" }}>{action.label}<Icon n="chevR" s={14} c={T.green} /></button>}
    </div>
  );
}

export function Home({ nav, crops, dataError }) {
  const [cat, setCat] = useState(CAT_ALL);
  const [search, setSearch] = useState(false);
  // 시장 요약·기준일은 실데이터(청양 aT 경락 · board KAMIS 실 도매가) 품목만 집계 — 데모 목업 제외.
  // 요약·급등락은 전주(7일 전) 대비로 본다. 하루 등락은 방향이 다음 날 이어질 확률이 43.6%
  // (=되돌림)이고 요일 효과에 오염된다(월 중앙값 -1.7% / 금 +0.7%) → 훑어보는 화면엔 부적합.
  // 임계값도 주 기준 등가로: |전날|3%↔|전주|5%, |전날|5%↔|전주|8%(같은 분포 백분위).
  const realCrops = crops.filter((c) => (c.real || c.realPrice) && c.d7 != null);
  const upN = realCrops.filter((c) => c.d7 > 0).length;
  const downN = realCrops.filter((c) => c.d7 < 0).length;
  const flatN = realCrops.length - upN - downN;
  const firmN = realCrops.filter((c) => c.d7 > 0 && c.d7 < 5).length; // 강보합(출하 유리)
  const volatileN = realCrops.filter((c) => Math.abs(c.d7) >= 8).length; // 급변
  const asOf = realCrops.map((c) => c.asOf).filter(Boolean).sort().at(-1) || null; // 최신 거래일(기준일)
  const asOfMD = asOf ? `${+asOf.slice(5, 7)}.${+asOf.slice(8, 10)}` : null;
  // 주요 품목 테이블: 실데이터 품목만(목업 혼입 금지 — markets()의 합성 반입량으로 정렬하면
  // 가짜 거래량이 실데이터를 밀어낸다). 정렬은 전주 등락 절대값순.
  const table = realCrops
    .filter((c) => cat === CAT_ALL || c.group === cat)
    .sort((a, b) => Math.abs(b.d7) - Math.abs(a.d7))
    .slice(0, 5)
    .map((crop) => ({ crop }));
  // 급등/급락: 실데이터 품목만. 데모 목업은 제외.
  const movers = crops.filter((c) => (c.real || c.realPrice) && c.d7 != null);
  const surge = [...movers].filter((c) => c.d7 > 0).sort((a, b) => b.d7 - a.d7).slice(0, 4);
  const plunge = [...movers].filter((c) => c.d7 < 0).sort((a, b) => a.d7 - b.d7).slice(0, 4);

  const COLS = "minmax(0,1fr) 66px 58px 50px"; // 평년 칼럼 제거(board 품목은 전부 null) — 남는 폭을 글자 키우는 데
  const MoverRow = (c, dir) => (
    <button key={c.id} type="button" onClick={() => nav.push("detail", c.id)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 7, padding: "7px 0", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit" }}>
      <CropIcon dir={c.dir} s={22} photo={c.photo} />
      <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textAlign: "left" }}>{c.name}</span>
      <Chg v={`${Math.abs(c.d7)}%`} dir={dir} size={12} />
    </button>
  );

  return (
    <>
      {/* 홈 전용 브랜드 헤더: 정체성(밭값+태그라인)만. 기준일·출처는 아래 요약 카드가 담당. */}
      <div style={{ padding: "max(8px, env(safe-area-inset-top)) 20px 12px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 26, fontWeight: 800, letterSpacing: "-.04em", lineHeight: 1.08 }}>밭값</div>
          <div style={{ fontSize: 13, color: T.ink2, fontWeight: 600, marginTop: 3, letterSpacing: "-.01em" }}>오늘의 농산물 시세</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" onClick={() => setSearch(true)} style={{ border: "none", background: "none", cursor: "pointer", padding: 4, display: "flex" }}><Icon n="search" s={22} c={T.ink2} /></button>
          <button type="button" onClick={() => nav.go("watch")} style={{ border: "none", background: "none", cursor: "pointer", padding: 4, display: "flex" }}><Icon n="bell" s={22} c={T.ink2} /></button>
          <ThemeToggle />
        </div>
      </div>
      <div style={{ ...SCROLL, padding: "8px 20px 18px" }}>
        {/* 데이터 실패 배너 — 침묵 실패로 예시 가격을 실제로 오인하게 하지 않는다 */}
        {dataError && (
          <div style={{ background: T.warnBg, border: `1px solid ${T.warnBorder}`, borderRadius: 14, padding: "12px 15px", marginBottom: 10, display: "flex", gap: 9, alignItems: "flex-start" }}>
            <Icon n="bolt" s={17} c={T.gold} sw={2.2} />
            <div style={{ fontSize: 12.5, color: T.warnText, fontWeight: 600, lineHeight: 1.5 }}>실데이터를 불러오지 못했습니다. 지금 보이는 가격 일부는 <b>예시</b>일 수 있습니다.</div>
          </div>
        )}
        {/* 오늘 시장 요약 */}
        <div style={{ background: T.panel, border: `1px solid ${T.line2}`, borderRadius: 20, padding: "17px 20px", boxShadow: "0 3px 18px rgba(20,45,32,.06)" }}>
          <div style={{ fontSize: 12, color: T.ink3, fontWeight: 700 }}>이번 주 시장 요약{asOfMD ? ` · ${asOfMD} 기준` : ""}</div>
          {/* 실데이터가 하나도 없으면 숫자를 쓰지 않는다 — "상승 0개 · 하락 0개"는 '불러오는 중'이
              아니라 "오늘 아무 일도 없었다"는 사실 진술로 읽힌다. 0을 단언하느니 모른다고 말한다. */}
          {realCrops.length === 0 ? (
            <div style={{ fontSize: 15, fontWeight: 700, marginTop: 9, lineHeight: 1.5, color: T.ink2 }}>{dataError ? "시세를 불러오지 못했습니다" : "시세를 불러오는 중입니다"}</div>
          ) : (
            <>
              <div style={{ fontSize: 17, fontWeight: 700, marginTop: 9, lineHeight: 1.5, color: T.ink }}>상승 <b style={{ color: T.up }}>{upN}</b>개 · 하락 <b style={{ color: T.down }}>{downN}</b>개 · 보합 <b style={{ color: T.ink2 }}>{flatN}</b>개</div>
              <div style={{ marginTop: 12, paddingTop: 11, borderTop: `1px solid ${T.line2}`, fontSize: 12.5, color: T.ink3 }}>강보합 출하 유리 <b style={{ color: T.greenD}}>{firmN}</b>품목 · 급변 <b style={{ color: T.gold }}>{volatileN}</b>품목</div>
            </>
          )}
        </div>

        {/* 오늘의 주요 품목 */}
        <SectionHead label="이번 주 주요 품목" caption="실데이터 · 전주 대비 등락순 TOP 5" />
        <div style={{ marginBottom: 10 }}><Chips items={CATS} value={cat} onChange={(v) => setCat(v === cat ? CAT_ALL : v)} even dots={CAT_DOT} labels={CAT_LABEL} /></div>
        <div style={{ ...CARD, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: COLS, padding: "10px 14px", fontSize: 12, color: T.ink3, background: T.line2 }}>
            <span>품목</span><span style={{ textAlign: "right" }}>가격</span><span style={{ textAlign: "right" }}>전주</span><span style={{ textAlign: "right" }}>평년</span>
          </div>
          {table.length ? table.map(({ crop: c }, i) => (
            <button key={c.id} type="button" onClick={() => nav.push("detail", c.id)} style={{ width: "100%", display: "grid", gridTemplateColumns: COLS, alignItems: "center", padding: "12px 14px", border: "none", borderTop: i ? `1px solid ${T.line2}` : "none", background: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "right" }}>
              <span style={{ minWidth: 0, display: "flex", alignItems: "center", gap: 8, textAlign: "left" }}>
                <CropIcon dir={c.dir} s={34} photo={c.photo} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 4, whiteSpace: "nowrap" }}>{c.name}{!(c.real || c.realPrice) && <Tag />}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: T.ink3, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.group} · {c.unit}</span>
                </span>
              </span>
              <span style={{ ...amt.md }}>{won(c.price)}</span>
              <span><Chg v={`${Math.abs(c.d7)}%`} dir={c.d7 >= 0 ? "up" : "down"} size={12} /></span>
              {/* 평년 대비. 전엔 미니 추세 스파크였는데 홈에선 늘 비어 있었다 — 스파크는
                  dailyBars/realSeries를 요구하는데 그건 상세로 연 품목(useCropLive)과
                  청양(useCheongyang)만 갖는다. board2엔 시계열이 없다.
                  평년으로 바꾼 건 자리를 메우기 쉬워서가 아니라, '전주'와 축이 다른
                  유일한 지표라서다(전주=최근 움직임 / 평년=지금 수준). 8칸 스파크는
                  같은 주의 움직임을 다시 보여줘 신호가 겹쳤다. 목록 화면과도 축이 맞는다. */}
              <span>{c.dy == null ? <span style={{ ...mono, fontSize: 12, color: T.ink3 }}>—</span> : <Chg v={`${Math.abs(c.dy)}%`} dir={c.dy >= 0 ? "up" : "down"} size={12} />}</span>
            </button>
          )) : <div style={{ padding: 22, textAlign: "center", fontSize: 12.5, color: T.ink3 }}>이 분류에는 아직 실데이터 품목이 없습니다</div>}
        </div>

        {/* 이번 주 가격 변동이 큰 품목 — 급등/급락은 d7(전주 대비)로 뽑는다. 라벨도 같은 축을 말해야 한다. */}
        <SectionHead label="이번 주 가격 변동이 큰 품목" caption="전주 대비" />
        <div style={{ ...CARD, display: "grid", gridTemplateColumns: "1fr 1px 1fr", padding: "6px 4px 10px" }}>
          <div style={{ padding: "8px 14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}><span style={{ width: 20, height: 20, borderRadius: 6, background: T.upBg, display: "grid", placeItems: "center" }}><Icon n="up" s={13} c={T.up} sw={2.8} /></span><span style={{ fontSize: 13, fontWeight: 800 }}>급등</span></div>
            {surge.length ? surge.map((c) => MoverRow(c, "up")) : <div style={{ fontSize: 12.5, color: T.ink3, padding: "10px 2px" }}>실데이터 없음</div>}
          </div>
          <div style={{ background: T.line2 }} />
          <div style={{ padding: "8px 14px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 6 }}><span style={{ width: 20, height: 20, borderRadius: 6, background: T.downBg, display: "grid", placeItems: "center" }}><Icon n="down" s={13} c={T.down} sw={2.8} /></span><span style={{ fontSize: 13, fontWeight: 800 }}>급락</span></div>
            {plunge.length ? plunge.map((c) => MoverRow(c, "down")) : <div style={{ fontSize: 12.5, color: T.ink3, padding: "10px 2px" }}>실데이터 없음</div>}
          </div>
        </div>
      </div>
      {search && <CropSearch crops={crops} onClose={() => setSearch(false)} onPick={(id) => { setSearch(false); nav.push("detail", id); }} />}
    </>
  );
}

// ── 품목 리스트 ────────────────────────────────────────────────────────
export function List({ nav, crops }) {
  const [cat, setCat] = useState(CAT_ALL);
  const [sort, setSort] = useState("이름순");
  const [search, setSearch] = useState(false);
  let rows = crops.filter((c) => cat === CAT_ALL || c.group === cat);
  // 등락순은 화면에 보이는 칼럼(전주 d7)으로 정렬한다 — 안 보이는 d1로 세우면 결과를 검증할 수 없다. d7 없는 행은 뒤로.
  rows = [...rows].sort((a, b) => (sort === "등락순" ? (b.d7 ?? -1e9) - (a.d7 ?? -1e9) : sort === "가격순" ? b.price - a.price : 0));
  return (
    <>
      <Header title="품목" right={<button type="button" onClick={() => setSearch(true)} style={{ border: "none", background: "none", cursor: "pointer", padding: 4, display: "flex" }}><Icon n="search" s={22} c={T.ink2} /></button>} />
      <div style={{ padding: "0 18px 8px" }}><Chips items={CATS} value={cat} onChange={(v) => setCat(v === cat ? CAT_ALL : v)} even dots={CAT_DOT} labels={CAT_LABEL} /></div>
      <div style={{ padding: "2px 18px 8px" }}><Chips items={["이름순", "가격순", "등락순"]} value={sort} onChange={setSort} /></div>
      <div style={{ padding: "2px 20px 6px", display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: T.ink3 }}>
        <span style={{ flex: 1 }}>품목 · 단위</span><span style={{ width: 64, textAlign: "right" }}>가격</span><span style={{ width: 58, textAlign: "right" }}>전주</span><span style={{ width: 58, textAlign: "right" }}>평년</span>
      </div>
      <div style={{ ...SCROLL, padding: "0 18px 14px" }}>
        <div style={{ background: T.panel, borderRadius: 18, padding: "2px 6px", boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
          {rows.map((c) => (
            <button key={c.id} type="button" onClick={() => nav.push("detail", c.id)} style={{ width: "100%", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 9, padding: "13px 10px", borderTop: `1px solid ${T.line2}` }}>
              <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}><div style={{ fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>{c.name}{!(c.real || c.realPrice) && <Tag />}</div><div style={{ fontSize: 12.5, color: T.ink3, marginTop: 1 }}>{c.cat} · {c.unit}</div></div>
              <div style={{ ...amt.md, width: 64, textAlign: "right" }}>{won(c.price)}</div>
              <div style={{ width: 58, textAlign: "right" }}>{c.d7 == null ? <span style={{ ...mono, fontSize: 12, color: T.ink3 }}>—</span> : <Chg v={`${Math.abs(c.d7)}%`} dir={c.d7 >= 0 ? "up" : "down"} size={12} />}</div>
              <div style={{ width: 58, textAlign: "right" }}>{c.dy == null ? <span style={{ ...mono, fontSize: 12, color: T.ink3 }}>—</span> : <Chg v={`${Math.abs(c.dy)}%`} dir={c.dy >= 0 ? "up" : "down"} size={12} />}</div>
            </button>
          ))}
        </div>
        <div style={{ fontSize: 12.5, color: T.ink3, textAlign: "center", marginTop: 14 }}>전주=7일 전 대비(요일이 같아 요일 효과 없음) · 평년=지난 5년 같은 시기 aT 낙찰가 대비</div>
      </div>
      {search && <CropSearch crops={crops} onClose={() => setSearch(false)} onPick={(id) => { setSearch(false); nav.push("detail", id); }} />}
    </>
  );
}

// ── 품목 상세 ──────────────────────────────────────────────────────────
// 등급 탭: 경매원천정보에서 청양은 특/상에 94% 몰려 있어 특/상 2단계만 유의미

/* 시장 행 표시가 — 도매 포장단위(원/상자)로 보여주고 원/kg은 보조로 병기한다.
   비교·정렬·편차는 원/kg(m.price)로 계속 계산한다(시장마다 포장이 달라 상자가로 비교하면 안 된다).
   화면엔 상자가만 보여준다 — 원/kg 병기는 한 줄에 숫자가 둘이라 오히려 읽기 어려웠다.
   서버 averagePackagePrice는 지배 포장군만 반영해 불안정하므로(청주: vwap 5,055 vs avgPkg 73,928)
   상자가는 vwapPerKg × 상자kg로 유도한다. 상세·시장비교 두 화면이 같은 규칙을 쓰도록 모듈에 둔다. */
const boxKgOf = (u) => { const x = String(u || "").match(/([\d.]+)\s*kg/i); return x ? Number(x[1]) : null; };
const marketBoxPrice = (m) => { const kg = boxKgOf(m.packageUnit); return kg ? Math.round(m.price * kg) : m.price; };
const marketBoxUnit = (m, fallback) => m.packageUnit || fallback || "kg";

// 도매 포장단위(예: "10kg 상자")에서 kg 수. 없으면 1(=원/kg)
function unitKgLocal(unit) { const m = String(unit || "").match(/([\d.]+)\s*kg/i); return m ? Number(m[1]) : 1; }

// 한 칸이 얼마를 담는지 그대로 쓴다. 증권 용어(일봉·주봉·월봉)는 농민에게 낯설다.
const UNIT_LABEL = { day: "하루", week: "일주일", month: "한 달" };
// 이동평균 토글 라벨 — 한 칸이 바뀌면 '5일선'이 '5주선'이 된다. 숫자만 두면 뭘 평균한 건지 알 수 없다.
const MA_SUFFIX = { day: "일", week: "주", month: "달" };
// 봉 집계(버킷 키·거래량가중 평균·몸통 연결)는 candle-bars.js로 분리 — node --test로 검증한다.

// 시장별 시계열(marketSeries={code:[{d,v,q}]})을 날짜별 거래량가중 평균 vwap 포인트로 접는다.
// 등급·일봉이 없는 품목의 메인 차트 1년 폴백 소스(katmarket 스크래퍼 산출·전 품목 1년치·쿼터 불필요).
function marketAvgPoints(marketSeries) {
  if (!marketSeries) return [];
  const byDate = new Map();
  for (const code of Object.keys(marketSeries)) {
    for (const p of marketSeries[code] || []) {
      if (p == null || p.v == null) continue;
      const w = p.q > 0 ? p.q : 1; // 거래량 없으면 균등 가중
      const e = byDate.get(p.d) || { vq: 0, w: 0, q: 0 };
      e.vq += p.v * w; e.w += w; e.q += p.q > 0 ? p.q : 0;
      byDate.set(p.d, e);
    }
  }
  return [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([d, e]) => { const v = e.w ? e.vq / e.w : 0; return { date: d, vw: v, c: v, h: v, l: v, v: e.q }; });
}

// 기간 탭은 '보는 범위'만 정하고, 한 칸 크기는 pickUnit이 칸 수를 보고 고른다.
// 소스 우선순위: 등급 실봉(gradeBars, 등급별) → aT 전체 일봉(dailyBars) → 시장별 평균(marketSeries, 1년치 폴백).
// 탭이 바뀌어도 소스는 그대로다 — 그래서 헤더(katOrigin)와 어긋날 일이 없다.
// 봉값은 그 칸의 평균 낙찰가(vwap), 꼬리는 실제 최고/최저(candle-bars.js 규약).
function buildDetailBars(crop, pIdx, unitScale = 1, gradeFactor = 1, gradeBars = null) {
  const u = unitScale || 1;
  const s = u * (gradeFactor || 1); // 등급 근사/전체 일봉 공통 스케일(원/kg → 도매단위)
  let pts, scale, gr = false;
  if (gradeBars?.length >= 6) {
    // 고/저는 일별 vwap 범위 — per-lot 극단값은 노이즈가 커서 제외.
    pts = gradeBars.map((gb) => ({ date: gb.date, vw: gb.vwapPerKg, h: gb.vwapPerKg, l: gb.vwapPerKg, v: gb.volumeKg }));
    scale = u; gr = true;
  } else if (crop.dailyBars?.length) {
    // 몸통은 그날 평균가(vwap), 꼬리는 그날 실제 최고/최저 낙찰가.
    pts = crop.dailyBars.map((b) => ({ date: b.date, vw: b.vwap ?? b.close, h: b.high, l: b.low, v: b.volumeKg }));
    scale = s;
  } else {
    // 등급·일봉 미수집 품목은 시장별 평균(katmarket, 1년치)으로. 전등급 근사라 gradeReal=false.
    pts = marketAvgPoints(crop.marketSeries);
    scale = s;
  }
  // 평년선은 봉과 **같은 소스·같은 등급**의 과거 연도에서 만든다(조사가↔경락 혼용 금지).
  // 그래서 normalScale도 봉과 동일한 scale이다.
  // 극소물량 날을 먼저 걷어낸다 — 봉·평년·전망이 같은 '대표 거래일'을 보게.
  pts = dropThinDays(pts);
  const { normalMap, years: normalYears } = seasonalNormalMap(pts);
  // 전 기간을 넣고 창만 좁힌다 — 이동평균 lookback과 줌아웃용 과거를 남기기 위해.
  return { ...buildRangeBars(pts, pIdx, scale, normalMap, scale), gradeReal: gr, normalYears };
}

// 시장별 추이: marketSeries[code]({d,v,q}) 를 상세와 같은 범위·단위 규칙으로. 단일 vwap이라 라인 차트.
function buildMarketBars(series, pIdx) {
  if (!series?.length) return { bars: [], unit: "day", visible: 0 };
  return buildRangeBars(series.map((p) => ({ date: p.d, vw: p.v, h: p.v, l: p.v, v: p.q })), pIdx);
}
// 두 ISO 날짜 차이를 "N일 전"으로. 같은 날/미래는 "" .
function daysAgoText(iso, refIso) {
  const d = Math.round((Date.parse(refIso) - Date.parse(iso)) / 86400000);
  return d > 0 ? `${d}일 전` : "";
}

export function Detail({ nav, crop, crops, watch, toggleWatch, liveLoading }) {
  const [section, setSection] = useState("차트");
  // 기본 1개월. 모든 탭이 같은 소스에 범위만 다르게 걸리므로 품목별 예외가 필요 없다.
  const [pIdx, setPIdx] = useState(1);
  const [chartType, setChartType] = useState("candle");
  const [maOn, setMaOn] = useState({ 5: true, 20: true, normal: true });
  const [showSearch, setShowSearch] = useState(false);
  // 기본 등급은 그 품목에서 실제로 많이 거래되는 쪽. '상' 고정이면 특 위주로 거래되는 품목
  // (상추·양배추·감귤 등 12품목)은 기본 화면에서 몇 달~1년 전 자료를 보게 된다.
  // 사용자가 직접 고르면 그게 이기고, 다른 품목으로 옮기면 다시 자동으로 돌아간다.
  const [pickedGrade, setPickedGrade] = useState(null);
  // KAMIS 소매가격(소비자가 탭, KAMIS 버전). 응답 없으면 탭을 숨긴다 — 품목이 바뀌어 탭이 사라지면 차트로.
  const retail = useRetail(crop.id);
  useEffect(() => { if (section === "소비자가" && !retail) setSection("차트"); }, [retail, section]);
  useEffect(() => { setPickedGrade(null); }, [crop.id]);
  const [mktOpen, setMktOpen] = useState(false); // 도매시장 top7 ↔ 전체 토글
  const fav = watch.has(crop.id);
  const periods = RANGES.map((r) => r.label);
  const SECTIONS = ["차트", "시장비교", "가격 흐름", ...(retail ? ["소비자가"] : [])];
  const isReal = crop.real || crop.realPrice;
  const hasKgData = crop.pricePerKg != null || crop.dailyBars?.length;
  const g = crop.garak;
  const perKgPrice = crop.pricePerKg ?? g?.pricePerKg ?? crop.price;
  // 헤더가: 가락 도매 포장가 우선 → KAMIS 도매 포장가 → 원/kg/네이티브 단위
  let heroPrice = g?.packagePrice ?? crop.packagePrice ?? crop.pricePerKg ?? crop.price;
  const heroUnit = g?.packageUnit || crop.packageUnit || (hasKgData ? "kg" : (crop.unit || "kg").replace(/^1(?=\D)/, ""));
  let heroPct = g?.changePct ?? crop.d1;
  let heroDir = g?.dir || crop.dir;
  let heroWon = g?.changeWon ?? Math.round((heroPrice * (heroPct || 0)) / 100);
  let marketLabel = g ? "가락시장" : (crop.marketName || (crop.packagePrice != null ? "KAMIS 도매" : null));
  // 등급: 특/상. 경매원천정보(katOrigin) 오늘값으로 헤더 근사, 등급 일별 시계열이 있으면 차트에 실사용
  const gradeToday = {};
  if (crop.gradeToday?.length) crop.gradeToday.forEach((gt) => { gradeToday[gt.grade] = gt.vwapPerKg; });
  else (crop.realGrades || []).forEach((gr) => { gradeToday[gr.name] = gr.price; });
  const gradeHas = (gr) => Boolean(crop.gradeSeries?.[gr]?.length || gradeToday[gr] != null);
  const gradesOn = Boolean(crop.gradeToday?.length || crop.gradeSeries || crop.realGrades?.length);
  // 거래일이 가장 많은 등급 = 그 품목의 주력. 시계열이 아직 없으면 '상'.
  // 등급 축은 데이터에서 정한다(grades.js). '특/상' 고정이면 배추·대파(특 100%)에 누를 게 없는
  // '상' 버튼이 뜨고, 적상추(무등급 91%)는 거래의 91%를 버린다.
  const gradeAx = useMemo(() => gradeAxis(crop.gradeSeries), [crop.gradeSeries]);
  const grade = pickedGrade ?? (gradeAx.grades[0] || "상");
  const showGradeToggle = gradeAx.grades.length >= 2;
  const gradeBars = crop.gradeSeries?.[grade] || null;
  // 차트를 헤더와 같은 도매 단위(원/scale·kg)로 스케일. 등급 데이터는 가락 10kg 상자 기준.
  const domaeKg = g?.packagePrice ? unitKgLocal(g.packageUnit) : (crop.packagePrice != null ? unitKgLocal(crop.packageUnit) : (crop.gradeSeries ? 10 : 1));
  // 단위 라벨: 도매 kg박스면 "Nkg", 화훼처럼 비kg 단위(속)면 그 단위, 그 외 "kg".
  const chartUnit = domaeKg > 1 ? `${domaeKg}kg` : (crop.packageUnit && !/kg/i.test(crop.packageUnit) ? crop.packageUnit : "kg");
  // 헤더 = 차트와 같은 소스·같은 등급(2026-09-11 사용자 결정). 등급 실봉이 있으면 차트가 보여주는 등급의
  // 마지막 거래일 평균 × 상자kg를 헤더로, 전일대비도 그 등급의 직전 거래일 대비. 극소물량 날은 차트와 같은 규칙으로 뺀다.
  // 전엔 헤더가 가락 전등급 오늘 평균이라 차트(주력 등급)와 몇 % 어긋났다(청양 34,770 vs 32,000).
  let heroBar = null; // 헤더가 보여주는 그 거래일 — 소비자가 탭의 경락 막대도 이 값을 쓴다(헤더와 같은 숫자).
  {
    const pts = dropThinDays((gradeBars || []).filter((b) => b?.vwapPerKg > 0).map((b) => ({ b, v: b.volumeKg || 0 })));
    const last = pts.length ? pts[pts.length - 1].b : null, prev = pts.length > 1 ? pts[pts.length - 2].b : null;
    heroBar = last;
    if (last) {
      heroPrice = Math.round(last.vwapPerKg * domaeKg);
      heroPct = prev ? +(((last.vwapPerKg - prev.vwapPerKg) / prev.vwapPerKg) * 100).toFixed(1) : 0;
      heroDir = heroPct >= 0 ? "up" : "down";
      heroWon = prev ? heroPrice - Math.round(prev.vwapPerKg * domaeKg) : 0;
      const [, mm, dd] = String(last.date).split("-");
      marketLabel = `가락시장 · ‘${gradeLabel(grade)}’ 등급 · ${+mm}/${+dd}`;
    }
  }
  const isFlower = crop.unit === "속"; // 양재 화훼공판장 단일 시장 — 도매시장별 비교 N/A
  // 전등급 거래량 가중 평균(집계·1일 근사 스케일 기준). 등급 시계열(gradeToday) 미로드 시 realGrades로 폴백 — 없으면 gradeFactor=1로 고정돼 특/상 스위칭이 무반응이 됨
  const allGradeAvg = (() => {
    const rows = crop.gradeToday?.length
      ? crop.gradeToday.map((gt) => ({ p: gt.vwapPerKg, w: gt.volumeShare || 1 }))
      : (crop.realGrades || []).map((gr) => ({ p: gr.price, w: gr.share || 1 }));
    let a = 0, s = 0;
    rows.forEach((r) => { a += r.p * r.w; s += r.w; });
    return s ? a / s : null;
  })();
  const gradeFactor = allGradeAvg && gradeToday[grade] ? gradeToday[grade] / allGradeAvg : 1;
  // 등급별 대표가(원/포장) — '평년 대비'·가격 흐름 계산 전용. 헤더(hero*)는 차트와 같은 등급의 마지막 거래일 값이다(위 override).
  // '지금 수준'은 오늘 하루가 아니라 **최근 5거래일 물량가중 평균**(≈한 주)으로 잡는다.
  // 실측(누수 없는 목표 기준): 평년 대비의 예측력이 3일 -0.178 · 5일 -0.166 · 20일 -0.140로
  // 짧을수록 세지만, 하루값은 극단 거래 하나에 흔들린다(배추 840kg이 vwap을 15배로 올린 사례).
  // 5거래일이면 예측력을 지키면서 그 위험이 없고, 화면의 '전주 대비'와도 축이 맞는다.
  const recentPerKg = (() => {
    const tail = (gradeBars || []).slice(-5);
    if (!tail.length) return null;
    let amt = 0, wsum = 0;
    for (const b of tail) { const q = b.volumeKg > 0 ? b.volumeKg : 1; amt += b.vwapPerKg * q; wsum += q; }
    return wsum ? amt / wsum : null;
  })();
  const shownPrice = recentPerKg != null ? Math.round(recentPerKg * domaeKg)
    : gradeToday[grade] != null ? Math.round(gradeToday[grade] * domaeKg)
      : Math.round(heroPrice * gradeFactor);
  const { bars, unit, visible, normalLine, normalYears, gradeReal: barsGradeReal } = useMemo(() => buildDetailBars(crop, pIdx, domaeKg, gradeFactor, gradeBars), [crop, pIdx, domaeKg, gradeFactor, gradeBars]);
  // 소비자가 탭 뷰모델 — 경락 = 헤더와 같은 값(차트 등급의 마지막 거래일), 축 = 헤더와 같은 상자 단위(domaeKg).
  // 전엔 '지금 수준'(최근 5거래일 평균·원/kg)이라 헤더와 단위·값이 달랐다(2026-11-03). 데모에선 today=스냅샷 기준일.
  const heroBarKey = heroBar ? `${heroBar.date}|${heroBar.vwapPerKg}` : "";
  const rv = useMemo(() => retailView(retail, {
    auction: heroBar ? { perKg: heroBar.vwapPerKg, date: heroBar.date, gradeLabel: gradeLabel(grade) } : null,
    boxKg: domaeKg, today: demoToday(),
  }), [retail, heroBarKey, grade, domaeKg]); // eslint-disable-line react-hooks/exhaustive-deps
  const gradeReal = gradesOn && Boolean(barsGradeReal); // 이 봉이 등급 실집계인지 — 아니면 전체등급 근사
  const updated = crop.realWholesale?.asOf || crop.asOf;
  const toggleMa = (n) => setMaOn((m) => ({ ...m, [n]: !m[n] }));
  // 평년 대비: 이 등급 aT 경락 이력에서 '같은 달' 과거연도 평균(동기 평년) — 경락↔경락·등급별로 실제 다름. 없으면 KAMIS 5년 조사 평년으로 폴백.
  const seasonNormal = (() => {
    if (!gradeBars?.length) return null;
    const ref = crop.asOf || gradeBars[gradeBars.length - 1]?.date; if (!ref) return null;
    const mon = ref.slice(5, 7), curY = ref.slice(0, 4);
    const prior = gradeBars.filter((b) => b.date.slice(5, 7) === mon && b.date.slice(0, 4) !== curY);
    const pool = prior.length ? prior : gradeBars.filter((b) => b.date.slice(5, 7) === mon);
    if (pool.length < 5) return null;
    const perKg = pool.reduce((a, b) => a + b.vwapPerKg, 0) / pool.length;
    return { perKg, years: new Set(pool.map((b) => b.date.slice(0, 4))).size, seasonal: prior.length > 0 };
  })();
  const normalShown = seasonNormal ? Math.round(seasonNormal.perKg * domaeKg)
    : crop.normalPrice != null ? Math.round(crop.normalPrice * domaeKg * gradeFactor) : null;
  const dyShown = normalShown && shownPrice ? +(((shownPrice - normalShown) / normalShown) * 100).toFixed(1) : null;
  // 가격전망 선행지표(규칙 기반·예측 아님) — 계산은 indicators.js(computeOutlook)로 분리. 매 렌더 재계산 방지 위해 memo.
  const outlook = useMemo(() => computeOutlook(gradeBars, dyShown, crop.asOf, crop.id), [gradeBars, dyShown, crop.asOf, crop.id]);
  // 가격 달력(가격 흐름 탭): 헤더·차트와 같은 등급 시계열을 원/상자·톤으로 옮긴 것. 기준일은 그 시계열의 마지막 거래일.
  // 보는 달은 사용자가 옮기기 전엔 기준일의 달(null=자동). Detail 인스턴스가 품목 이동 시 재사용되므로 crop.id로 초기화.
  const calSeries = useMemo(() => fromGradeBars(gradeBars, domaeKg, { count: !/kg/i.test(chartUnit) }), [gradeBars, domaeKg, chartUnit]);
  const calAsOf = calSeries.length ? calSeries[calSeries.length - 1].d : null;
  const [calYm, setCalYm] = useState(null);
  useEffect(() => { setCalYm(null); }, [crop.id]);

  const gradeCards = crop.realGrades?.length
    ? crop.realGrades.slice(0, 4).map((gr) => ({ name: gr.name, price: gr.price }))
    : crop.gradeToday?.length
      ? crop.gradeToday.slice(0, 4).map((gt) => ({ name: gt.grade, price: gt.vwapPerKg }))
      : [["특", 1.15], ["상", 1.0], ["중", 0.85], ["하", 0.67]].map(([name, f]) => ({ name, price: perKgPrice * f }));
  const gradeRealToday = Boolean(crop.realGrades?.length || crop.gradeToday?.length);
  // 도매시장별: 반입량순 정렬, 전국 평균가(물량가중), 각 시장은 평균 대비 편차(m.chg). top7 → 더보기로 전체.
  const allMkts = isFlower ? [] : [...(crop.realMarkets || markets(crop))].sort((a, b) => b.vol - a.vol);
  const mktAvg = (() => { let a = 0, v = 0; allMkts.forEach((m) => { a += m.price * m.vol; v += m.vol; }); return v ? Math.round(a / v) : null; })();
  const shownMkts = mktOpen ? allMkts : allMkts.slice(0, 7);
  const mktDev = (m) => (mktAvg ? +(((m.price - mktAvg) / mktAvg) * 100).toFixed(1) : m.chg); // 전국 평균 대비 편차(%)
  const devMkts = shownMkts.slice(0, 15).map((m) => ({ n: `${m.n}${m.prov ? m.prov : ""}`, price: m.price, dev: mktDev(m) }));

  return (
    <>
      <div style={{ padding: "max(8px,env(safe-area-inset-top)) 16px 8px", display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
        <button type="button" onClick={nav.pop} style={{ border: "none", background: "none", cursor: "pointer", padding: 0, display: "flex" }}><Icon n="chevL" s={24} c={T.ink} /></button>
        {crop.photo && <img src={crop.photo} alt="" style={{ width: 27, height: 27, borderRadius: "50%", objectFit: "cover", border: `1px solid ${T.line}`, background: "#fff", flexShrink: 0 }} />}
        <div style={{ fontSize: 18, fontWeight: 800, letterSpacing: "-.03em", display: "flex", alignItems: "center", gap: 6 }}>{crop.name}{!isReal && <Tag />}{liveLoading && !isReal && <span style={{ fontSize: 12, fontWeight: 600, color: T.ink3 }}>불러오는 중…</span>}</div>
        <button type="button" onClick={() => setShowSearch(true)} style={{ width: 30, height: 30, borderRadius: "50%", background: T.chip, display: "grid", placeItems: "center", marginLeft: 2, border: "none", cursor: "pointer", padding: 0 }}><Icon n="search" s={16} c={T.ink2} /></button>
        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 14 }}>
          <button type="button" onClick={() => toggleWatch(crop.id)} style={{ border: "none", background: "none", cursor: "pointer", padding: 0, display: "flex" }}><Icon n="star" s={22} c={fav ? T.gold : T.ink3} /></button>
        </div>
      </div>
      <div style={{ padding: "2px 20px 10px", flexShrink: 0 }}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 7 }}>
          <span style={{ ...amt.hero }}>{won(heroPrice)}</span>
          <span style={{ fontSize: 14, color: T.ink3, fontWeight: 600, marginBottom: 3 }}>원/{heroUnit}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 7 }}>
          {/* '직전 거래일'이라 부를 자격이 있는지 날짜로 확인한다 — 시계열에 구멍이 나면
              인접한 두 행이 8일·28일 떨어져 있어 날짜를 밝혀야 한다(change-label.js). */}
          <span style={{ fontSize: 12.5, color: T.ink3 }}>{prevLabel(crop.asOf, crop.prevDate)}</span>
          <Chg v={`${won(Math.abs(heroWon))}원 (${heroPct > 0 ? "+" : ""}${heroPct}%)`} dir={heroDir} size={13} />
          {marketLabel && <span style={{ fontSize: 12, color: T.ink2, fontWeight: 700, background: T.chip, padding: "2px 8px", borderRadius: 6 }}>{marketLabel}</span>}
          {crop.staleDays > 0 && <span style={{ fontSize: 12, color: T.ink3 }}>· {crop.staleDays}일 전</span>}
        </div>
      </div>
      <div style={{ display: "flex", gap: 2, padding: "0 10px", borderBottom: `1px solid ${T.line}`, flexShrink: 0, overflowX: "auto" }}>
        {SECTIONS.map((s) => { const on = s === section; return (
          <button key={s} type="button" onClick={() => setSection(s)} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: on ? 800 : 600, color: on ? T.ink : T.ink3, padding: "11px 12px", borderBottom: `2.5px solid ${on ? T.green : "transparent"}`, whiteSpace: "nowrap" }}>{s}</button>
        ); })}
      </div>

      <div style={SCROLL}>
        {section === "차트" && (
          <div style={{ padding: "12px 14px 18px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 8 }}>
              <Icon n="check" s={16} c={T.green} sw={3} />
              <span style={{ fontSize: 15, fontWeight: 800 }}>상세 차트</span>
              {gradesOn && showGradeToggle && (
                <div style={{ display: "flex", gap: 3, marginLeft: 6 }}>
                  {gradeAx.grades.map((gr) => { const on = gr === grade; const has = gradeHas(gr); return (
                    <button key={gr} type="button" onClick={() => setPickedGrade(gr)} title={has ? "" : "이 등급은 아직 거래가 없습니다"} style={{ border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 800, padding: "3px 10px", borderRadius: 8, background: on ? T.green : T.chip, color: on ? "#fff" : has ? T.ink2 : T.ink3, opacity: has ? 1 : 0.5 }}>{gradeLabel(gr)}</button>
                  ); })}
                </div>
              )}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 9, marginBottom: 2 }}>
              <span style={{ fontSize: 12.5, color: T.ink2, fontWeight: 700 }}>이동평균선</span>
              {MA_DEF.map(([n, c]) => (
                <button key={n} type="button" onClick={() => toggleMa(n)} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontVariantNumeric: "tabular-nums", fontSize: 12.5, fontWeight: 800, color: maOn[n] ? c : T.ink3, opacity: maOn[n] ? 1 : 0.4, padding: 0 }}>{n}{MA_SUFFIX[unit]}</button>
              ))}
              {normalLine?.length >= 2 && (
                <button type="button" onClick={() => toggleMa("normal")} title={`지난 ${normalYears}개년 같은 시기 평균(점선)`} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 800, color: maOn.normal ? NORMAL_COLOR : T.ink3, opacity: maOn.normal ? 1 : 0.4, padding: 0 }}>평년</button>
              )}
              <span style={{ marginLeft: "auto", fontSize: 12, color: T.ink3 }}>원/{chartUnit}</span>
            </div>
            {bars.length >= 2
              ? <HtsChart bars={bars} visibleBars={visible} chartType={chartType} maOn={maOn} normalLine={normalLine} timeUnit={unit} height={336} volume />
              : <div style={{ height: 336, display: "grid", placeItems: "center", textAlign: "center", whiteSpace: "pre-line", color: T.ink3, fontSize: 13, padding: "0 24px", lineHeight: 1.5 }}>{liveLoading ? "차트를 불러오는 중입니다…" : !isReal ? "실제 거래 차트를 준비 중입니다" : `최근 ${RANGES[pIdx].label} 안에 거래 기록이 없습니다.\n더 긴 기간을 선택해 주세요`}</div>}
            <div style={{ display: "flex", gap: 4, background: T.chip, borderRadius: 12, padding: 4, marginTop: 10 }}>
              {periods.map((p, i) => <button key={p} type="button" onClick={() => setPIdx(i)} style={{ flex: 1, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700, padding: "9px 0", borderRadius: 9, background: i === pIdx ? T.panel : "transparent", color: i === pIdx ? T.ink : T.ink3, boxShadow: i === pIdx ? "0 1px 4px rgba(20,45,32,.12)" : "none" }}>{p}</button>)}
              <button type="button" onClick={() => setChartType((t) => (t === "candle" ? "line" : "candle"))} style={{ width: 46, border: "none", cursor: "pointer", background: "transparent", fontFamily: "inherit", fontSize: 12, fontWeight: 700, color: chartType === "candle" ? T.up : T.green }}>{chartType === "candle" ? "캔들" : "라인"}</button>
            </div>
            {/* 차트 밑 설명은 두 줄로 고정한다. 예전엔 세 줄에 '한 칸 하루'·등급·aT 출처가
                각각 두 번씩 나와 정보 단위가 14개였다. 1줄=무엇을 보는가, 2줄=어디 자료·언제. */}
            <div style={{ display: "flex", flexWrap: "wrap", gap: "3px 8px", justifyContent: "center", fontSize: 12.5, color: T.ink2, marginTop: 14 }}>
              {gradesOn && gradeReal && <><span style={{ fontWeight: 700, color: T.greenD }}>‘{gradeLabel(grade)}’ 등급</span><span>·</span></>}
              <span>최근 {RANGES[pIdx].label}</span><span>·</span><span>한 칸 {UNIT_LABEL[unit]}</span><span>·</span><span>원/{chartUnit}</span>
            </div>
            <div style={{ fontSize: 12, color: T.ink3, textAlign: "center", marginTop: 3 }}>
              {gradesOn && !gradeReal ? "KAMIS 조사가격(등급 섞임)" : "aT 낙찰 기록"}{updated ? ` · ${updated}` : ""}
            </div>
            {maOn.normal && normalLine?.length >= 2 && <div style={{ fontSize: 12, color: NORMAL_COLOR, fontWeight: 700, textAlign: "center", marginTop: 3 }}>┄ 평년 = 지난 {normalYears}개년 같은 시기</div>}

            {dyShown != null && (
              <div style={{ ...CARD, marginTop: 16, padding: "13px 16px", display: "flex", alignItems: "center", gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 12.5, color: T.ink3, fontWeight: 600 }}>평년 대비{gradesOn ? ` · ${gradeLabel(grade)}` : ""}</div>
                  <div style={{ ...mono, fontSize: 12, color: dyShown >= 0 ? T.up : T.down, fontWeight: 700, marginTop: 2 }}>평년 {won(normalShown)}원/{chartUnit}</div>
                </div>
                <Chg v={`${dyShown > 0 ? "+" : ""}${dyShown}%`} dir={dyShown >= 0 ? "up" : "down"} size={15} />
              </div>
            )}
            <button type="button" onClick={() => setSection("가격 흐름")} style={{ width: "100%", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left", background: T.green050, borderRadius: 14, padding: "14px 16px", marginTop: 12, display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ width: 36, height: 36, borderRadius: 11, background: T.green, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon n="clock" s={18} c="#fff" /></div>
              {/* '전망'이라 부르지 않는다 — 탭 이름과 같은 '가격 흐름'(과거 집계지 예측이 아니다). */}
              <div style={{ flex: 1 }}><div style={{ fontSize: 13.5, fontWeight: 800, color: T.greenD }}>가격 흐름 보기</div><div style={{ fontSize: 12.5, color: T.ink2, marginTop: 1 }}>평년 대비·최근 흐름·들어오는 양 요약</div></div>
              <Icon n="chevR" s={18} c={T.green} />
            </button>
          </div>
        )}

        {section === "시장비교" && (
          <div style={{ padding: "14px 18px 20px" }}>
            <div style={{ margin: "2px 2px 8px", display: "flex", alignItems: "center", gap: 7 }}><span style={{ fontSize: 16, fontWeight: 800 }}>등급별 시세</span><span style={{ fontSize: 12.5, color: T.ink3 }}>· {gradeRealToday ? `경매원천 실거래 원/${chartUnit}${domaeKg > 1 ? " 상자" : ""}` : "대표 예시"}</span></div>
            <div style={{ display: "flex", gap: 8 }}>
              {gradeCards.map((grade) => (
                <div key={grade.name} style={{ flex: 1, background: T.panel, borderRadius: 13, padding: "12px 8px", textAlign: "center", boxShadow: "0 2px 14px rgba(20,45,32,.05)", border: `1px solid ${T.line2}` }}>
                  <div style={{ fontSize: 12, color: T.ink3, fontWeight: 700 }}>{grade.name}</div>
                  <div style={{ ...mono, fontSize: 13, fontWeight: 700, marginTop: 4 }}>{won(Math.round(grade.price * domaeKg))}</div>
                </div>
              ))}
            </div>
            {isFlower && (
              <div style={{ background: T.panel, borderRadius: 16, padding: "16px", marginTop: 20, boxShadow: "0 3px 16px rgba(20,45,32,.06)", border: `1px solid ${T.line2}`, fontSize: 13, color: T.ink2, textAlign: "center", lineHeight: 1.6 }}>
                양재 <b>화훼공판장</b> 단일 시장입니다<br /><span style={{ fontSize: 12, color: T.ink3 }}>화훼는 도매시장별 비교가 없습니다 · 원/속 기준</span>
              </div>
            )}
            {!isFlower && <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", margin: "22px 2px 4px" }}>
              <span style={{ fontSize: 16, fontWeight: 800 }}>도매시장별 시세</span>
              <button type="button" onClick={() => nav.push("market", crop.id)} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 600, color: T.greenD, display: "flex", alignItems: "center" }}>시장별로 비교하기<Icon n="chevR" s={15} c={T.green} /></button>
            </div>}
            {!isFlower && mktAvg != null && <div style={{ fontSize: 12, color: T.ink3, margin: "0 2px 8px" }}>전국 평균 <b style={{ ...mono, color: T.ink2 }}>{won(Math.round(mktAvg * domaeKg))}</b>원/{chartUnit} (0% 기준) · 반입량순 · 각 시장 = 평균 대비</div>}
            {crop.realMarkets && devMkts.length >= 2 && (
              <div style={{ background: T.panel, borderRadius: 16, padding: "8px 8px 2px", boxShadow: "0 3px 16px rgba(20,45,32,.06)", border: `1px solid ${T.line2}`, marginBottom: 10 }}>
                <MarketDevChart markets={devMkts} avg={mktAvg} />
              </div>
            )}
            {!isFlower && <div style={{ background: T.panel, borderRadius: 16, padding: "2px 6px", boxShadow: "0 3px 16px rgba(20,45,32,.06)", border: `1px solid ${T.line2}` }}>
              {shownMkts.map((m, i) => {
                const dev = mktDev(m);
                return (
                  <div key={m.n} style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 10px", borderTop: i ? `1px solid ${T.line2}` : "none" }}>
                    <span style={{ width: 18, textAlign: "center", fontSize: 12, fontWeight: 800, color: T.ink3 }}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontSize: 13.5, fontWeight: 600 }}>{m.n}{m.prov ? ` ${m.prov}` : ""}</div><div style={{ fontSize: 12.5, color: T.ink3 }}>반입 {won(m.vol)}kg</div></div>
                    <div style={{ textAlign: "right" }}>
                      <div style={{ ...amt.md }}>{won(m.packageUnit ? marketBoxPrice(m) : Math.round(m.price * domaeKg))}</div>
                      <div style={{ ...mono, fontSize: 12.5, color: T.ink3 }}>{marketBoxUnit(m, chartUnit)}</div>
                    </div>
                    <div style={{ width: 56, textAlign: "right" }}><Chg v={`${dev > 0 ? "+" : ""}${dev}%`} dir={dev >= 0 ? "up" : "down"} size={12} /></div>
                  </div>
                );
              })}
              {allMkts.length > 7 && (
                <button type="button" onClick={() => setMktOpen((v) => !v)} style={{ width: "100%", border: "none", borderTop: `1px solid ${T.line2}`, background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, color: T.greenD, padding: "11px 0", textAlign: "center" }}>{mktOpen ? "접기 ▴" : `더보기 (전체 ${allMkts.length}곳) ▾`}</button>
              )}
            </div>}
            <div style={{ fontSize: 12.5, color: T.ink3, textAlign: "center", marginTop: 14 }}>{isFlower ? "aT 화훼공판장 경매가 · 원/속 기준" : crop.real ? "aT 도매시장·산지공판장 낙찰가 · 1kg 기준" : "KAMIS·aT 예시 자료입니다"}</div>
          </div>
        )}

        {section === "가격 흐름" && (
          <div style={{ padding: "14px 18px 20px" }}>
            {outlook ? (() => {
              /* 디자인: design/가격흐름.png (2026-08-21). 위치 카드 + 핵심 4행 + 판단 참고.
                 원안과 다른 곳 셋 — ① '어제 반입량'이 아니라 5일 기준(하루값은 노이즈),
                 ② 반입량 행은 중립색(빨강/파랑은 가격에만 — 파랑이 두 뜻이 되면 오독),
                 ③ 위치 축은 계절 월평균이 아니라 최근 1년 실거래 최저~최고(yearRange). */
              const pm = (v) => `${v > 0 ? "+" : ""}${v}%`;
              const flowRow = (v) => v == null ? null : v > 1
                ? { txt: `오름세 (${pm(v)})`, col: T.up, dir: "up" }
                : v < -1 ? { txt: `내림세 (${pm(v)})`, col: T.down, dir: "down" }
                  : { txt: `보합 (${pm(v)})`, col: T.ink3, dir: null };
              const yr = outlook.yearRange;
              const yrTone = yr && (yr.pos <= 40 ? { head: `하위 ${yr.pos}%`, tail: "한 해 기준 낮은 편입니다", col: T.down }
                : yr.pos >= 60 ? { head: `상위 ${100 - yr.pos}%`, tail: "한 해 기준 높은 편입니다", col: T.up }
                  : { head: `하위 ${yr.pos}%`, tail: "한 해 기준 중간 수준입니다", col: T.ink2 });
              const f5 = flowRow(outlook.trend5), f20 = flowRow(outlook.trend), vt = outlook.volTrend;
              const rows = [
                f5 && { k: "t5", label: "최근 5일 흐름", ...f5 },
                f20 && { k: "t20", label: "최근 20일 흐름", ...f20 },
                { k: "dy", label: "예년 같은 시기", txt: outlook.dy === 0 ? "평년 수준" : `평년보다 ${Math.abs(outlook.dy)}% ${outlook.dy > 0 ? "높음" : "낮음"}`, col: outlook.dy > 0 ? T.up : outlook.dy < 0 ? T.down : T.ink3 },
                { k: "vol", label: "요즘 반입량", txt: Math.abs(vt) < 5 ? "평소와 비슷" : `평소보다 ${Math.abs(vt)}% ${vt > 0 ? "많음" : "적음"}`, col: T.ink, dir: Math.abs(vt) < 5 ? null : vt > 0 ? "up" : "down", neutral: true },
              ].filter(Boolean);
              const tint = outlook.phase.dir === "up" ? T.up : outlook.phase.dir === "down" ? T.down : T.ink3;
              return <>
                {yr && (
                  <div style={{ ...CARD, padding: "16px 18px" }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                      <span style={{ fontSize: 14.5, fontWeight: 800 }}>한 해 중 지금 가격 위치</span>
                      <span style={{ fontSize: 11.5, color: T.ink3, fontWeight: 600 }}>원/{chartUnit} · 최근 5일 평균 기준</span>
                    </div>
                    <div style={{ position: "relative", height: 8, borderRadius: 5, marginTop: 16, background: `linear-gradient(90deg, ${T.down}, ${T.line2}, ${T.up})` }}>
                      <div style={{ position: "absolute", left: `calc(${yr.pos}% - 8px)`, top: -4, width: 16, height: 16, borderRadius: "50%", background: T.panel, border: `3px solid ${T.ink}`, boxShadow: "0 1px 5px rgba(0,0,0,.25)", boxSizing: "border-box" }} />
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.ink3, marginTop: 8 }}>
                      {/* yearRange는 원/kg(등급 시계열 그대로) — 헤더·달력과 같은 상자 단위로 환산해 보여준다. 위치(%)는 단위 무관. */}
                      <span>연중 최저 <b style={{ ...mono, color: T.ink2 }}>{won(yr.lo * domaeKg)}</b></span>
                      <span>연중 최고 <b style={{ ...mono, color: T.ink2 }}>{won(yr.hi * domaeKg)}</b></span>
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 800, color: yrTone.col, marginTop: 12 }}>{yrTone.head} — {yrTone.tail}</div>
                  </div>
                )}
                {/* 이 달 가격 달력 — 연(위치 카드)→월(달력)→주(아래 지표)로 줌인. 실거래만, 미래 칸에 예상 없음(price-calendar.js). */}
                {calAsOf && (
                  <div style={{ marginTop: 12 }}>
                    <PriceCalendar ym={calYm ?? ymOf(calAsOf)} asOf={calAsOf} today={demoToday()} actual={calSeries} unit={chartUnit} minYm={ymOf(calSeries[0].d)} onMonth={setCalYm} />
                  </div>
                )}
                <div style={{ ...CARD, padding: "3px 16px", marginTop: 12 }}>
                  {rows.map((r, i) => (
                    <div key={r.k} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "13px 0", borderTop: i ? `1px solid ${T.line2}` : "none" }}>
                      <span style={{ fontSize: 13, fontWeight: 600, color: T.ink2 }}>{r.label}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 14, fontWeight: 800, color: r.col }}>
                        {r.dir && <Icon n={r.dir} s={14} c={r.neutral ? T.ink3 : r.col} sw={3} />}{r.txt}
                      </span>
                    </div>
                  ))}
                </div>
                <div style={{ background: T.goldBg, borderRadius: 14, padding: "14px 16px", marginTop: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, fontWeight: 800, color: T.gold }}>이번 주 판단 참고</span>
                    <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 3, fontSize: 12.5, fontWeight: 800, color: tint }}>
                      {outlook.phase.dir !== "flat" && <Icon n={outlook.phase.dir} s={13} c={tint} sw={3} />}{outlook.phase.label}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, color: T.ink2, marginTop: 6, lineHeight: 1.6 }}>{outlook.comment}</div>
                  {outlook.baseRate && (
                    <div style={{ fontSize: 12, color: T.ink3, marginTop: 6, lineHeight: 1.5 }}>
                      최근 {outlook.baseRate.total}년 중 {outlook.baseRate.winN}년은 이맘때 이후 2주간 올랐습니다 · 중앙값 {outlook.baseRate.med > 0 ? "+" : ""}{outlook.baseRate.med}%
                    </div>
                  )}
                </div>
                <div style={{ fontSize: 12.5, color: T.ink3, textAlign: "center", marginTop: 14 }}>
                  {gradesOn ? `‘${gradeLabel(grade)}’ 등급` : "전체 등급"} 기준{outlook.confidence ? ` · 자료 ${outlook.confidence.level} (최근 20일 중 거래일 ${outlook.confidence.tradingDays}일)` : ""}
                </div>
              </>;
            })() : <div style={{ padding: "70px 24px", textAlign: "center" }}>
              <div style={{ fontSize: 34, marginBottom: 12 }}>📈</div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: T.ink2 }}>표시할 자료가 아직 부족합니다</div>
              <div style={{ fontSize: 12, color: T.ink3, marginTop: 5, lineHeight: 1.5 }}>거래 기록이 더 쌓이면 가격 흐름을 표시합니다.</div>
            </div>}
          </div>
        )}

        {section === "소비자가" && rv && (
          <div style={{ padding: "14px 18px 20px" }}>
            {/* 디자인(KAMIS 버전, 2026-09-11): 카드 2장. ① 히어로+두 막대 — 이 탭의 핵심은 '경락가 → 소비자 소매가'을
               같은 원/kg 축에 놓는 것. 큰 숫자는 소매 단위가 아니라 kg당(농민이 경락과 같은 축으로 읽게), 소매 조사 단위는 아래 작게.
               개수 단위 품목(1포기·10개)은 환산하지 않고 이유를 적는다. 초록 두 단계만 쓰고 빨강·파랑은 등락 행에만. */}
            <div style={{ ...CARD, padding: "18px 18px 16px" }}>
              <div style={{ fontSize: 12.5, color: T.ink3, fontWeight: 600 }}>소비자 소매가격 · {rv.title}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ ...mono, fontSize: 28, fontWeight: 800, letterSpacing: "-.02em" }}>{won(rv.bigValue)}원</span>
                    <span style={{ fontSize: 13, color: T.ink2, fontWeight: 600 }}>{rv.bigUnit}</span>
                    {rv.d7Text && <Chg v={rv.d7Text} dir={rv.d7Tone} size={14} />}
                  </div>
                  {rv.subText && <div style={{ ...mono, fontSize: 12.5, color: T.ink3, marginTop: 3 }}>{rv.subText}</div>}
                </div>
                {rv.spark && <Spark pts={rv.spark} c={rv.d7Tone === "down" ? T.down : rv.d7Tone === "up" ? T.up : T.ink3} w={64} h={28} />}
              </div>
              {(rv.d7Text || rv.sparkRange) && <div style={{ fontSize: 12, color: T.ink3, marginTop: 4 }}>{[rv.d7Text && "전주 대비", rv.sparkRange && `추이 ${rv.sparkRange}`].filter(Boolean).join(" · ")}</div>}

              <div style={{ height: 1, background: T.line2, margin: "16px 0 14px" }} />
              <div style={{ fontSize: 14.5, fontWeight: 800 }}>경락가 → 소비자 소매가</div>
              {rv.compare ? (() => {
                const max = Math.max(rv.compare.auctionValue, rv.compare.retailValue) || 1;
                const bar = (label, v, col) => (
                  <div style={{ marginTop: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", fontSize: 12.5, color: T.ink2, fontWeight: 600 }}>
                      <span>{label}</span><span style={{ ...mono, color: T.ink, fontWeight: 800 }}>{won(v)}원<span style={{ color: T.ink3, fontWeight: 600 }}>/{rv.compare.unit}</span></span>
                    </div>
                    <div style={{ height: 10, borderRadius: 6, background: T.line2, marginTop: 5, overflow: "hidden" }}>
                      <div style={{ width: `${Math.max(4, (v / max) * 100)}%`, height: "100%", borderRadius: 6, background: col }} />
                    </div>
                  </div>
                );
                return <>
                  {bar(rv.compare.auctionLabel, rv.compare.auctionValue, T.greenD)}
                  {bar(rv.compare.retailLabel, rv.compare.retailValue, T.green)}
                  <div style={{ fontSize: 14, fontWeight: 800, color: T.greenD, marginTop: 14 }}>소매가는 경락가 대비 {rv.compare.ratio}배입니다</div>
                </>;
              })() : (
                <div style={{ fontSize: 13, color: T.ink2, marginTop: 10, lineHeight: 1.6 }}>
                  {rv.noCompareText ? rv.noCompareText : <>소매 조사 단위가 <b>{rv.unit}</b>이므로 kg당 경락가와 직접 비교하지 않습니다.</>}
                </div>
              )}
              <div style={{ fontSize: 12, color: T.ink3, marginTop: 10, lineHeight: 1.5 }}>소비자가격에는 유통·포장 비용이 포함되어 있으며, 소매와 경락의 등급 기준은 다릅니다.</div>
            </div>

            {/* ② 비교 4행 — 전부 KAMIS 자체 값(전주·1개월 전·1년 전·평년). 가격 흐름 탭과 같은 행 문법. */}
            {rv.rows.length > 0 && (
              <div style={{ ...CARD, padding: "3px 16px", marginTop: 12 }}>
                {rv.rows.map((r, i) => {
                  const col = r.tone === "up" ? T.up : r.tone === "down" ? T.down : T.ink3;
                  return (
                    <div key={r.k} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "13px 0", borderTop: i ? `1px solid ${T.line2}` : "none" }}>
                      <span style={{ display: "flex", flexDirection: "column", gap: 2 }}><span style={{ fontSize: 13, fontWeight: 600, color: T.ink2 }}>{r.label}</span>{r.baseText && <span style={{ ...mono, fontSize: 12, color: T.ink3 }}>{r.baseText}</span>}</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 14, fontWeight: 800, color: col }}>
                        {r.tone !== "flat" && <Icon n={r.tone} s={14} c={col} sw={3} />}{r.txt}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* 바닥 — 출처·기준·조사일. 7일 넘으면 'N일 전 조사'로 바꾸되 숨기지 않는다. */}
            <div style={{ fontSize: 12.5, color: rv.stale ? T.gold : T.ink3, textAlign: "center", marginTop: 14 }}>{rv.footer}</div>
          </div>
        )}
      </div>

      <div style={{ padding: "10px 18px max(16px,env(safe-area-inset-bottom))", background: T.page, display: "flex", gap: 10, flexShrink: 0 }}>
        <button type="button" onClick={() => toggleWatch(crop.id)} style={{ width: 56, borderRadius: 15, border: `1.5px solid ${fav ? T.gold : T.line}`, background: fav ? T.goldBg : T.panel, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon n="star" s={22} c={T.gold} /></button>
        <button type="button" onClick={() => setSection("가격 흐름")} style={{ flex: 1, border: "none", cursor: "pointer", fontFamily: "inherit", background: T.green, color: "#fff", borderRadius: 15, padding: 16, fontSize: 15.5, fontWeight: 700, boxShadow: `0 8px 20px ${T.green}30` }}>가격 흐름 보기</button>
      </div>
      {showSearch && <CropSearch crops={crops || []} current={crop.id} onClose={() => setShowSearch(false)} onPick={(id) => { setShowSearch(false); if (id !== crop.id) nav.push("detail", id); }} />}
    </>
  );
}

// ── 품목 검색 오버레이 ─────────────────────────────────────────────────
function CropSearch({ crops, current, onClose, onPick }) {
  const [q, setQ] = useState("");
  const query = q.trim();
  const list = query ? crops.filter((c) => `${c.name} ${c.cat || ""} ${c.group || ""}`.includes(query)) : crops;
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 50, background: T.page, display: "flex", flexDirection: "column" }}>
      <div style={{ padding: "max(8px,env(safe-area-inset-top)) 14px 10px", display: "flex", alignItems: "center", gap: 10, flexShrink: 0, borderBottom: `1px solid ${T.line}` }}>
        <div style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, background: T.chip, borderRadius: 12, padding: "9px 12px" }}>
          <Icon n="search" s={18} c={T.ink3} />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="품목 검색 (예: 청양고추, 배추)" style={{ flex: 1, minWidth: 0, border: "none", background: "none", outline: "none", fontFamily: "inherit", fontSize: 15, color: T.ink }} />
          {q && <button type="button" onClick={() => setQ("")} style={{ border: "none", background: "none", cursor: "pointer", padding: 0, display: "flex" }}><Icon n="close" s={16} c={T.ink3} /></button>}
        </div>
        <button type="button" onClick={onClose} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 14, fontWeight: 700, color: T.ink2 }}>취소</button>
      </div>
      <div style={{ ...SCROLL, padding: "4px 14px 20px" }}>
        {list.length ? list.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c.id)} style={{ width: "100%", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 11, padding: "12px 6px", borderBottom: `1px solid ${T.line2}` }}>
            <CropIcon dir={c.dir} s={34} photo={c.photo} />
            <div style={{ flex: 1, textAlign: "left", minWidth: 0 }}><div style={{ fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>{c.name}{!(c.real || c.realPrice) && <Tag />}</div><div style={{ fontSize: 12, color: T.ink3, marginTop: 1 }}>{c.group} · {c.unit}</div></div>
            <div style={{ textAlign: "right", flexShrink: 0 }}><div style={{ ...amt.md }}>{won(c.price)}</div><div style={{ ...mono, fontSize: 12, fontWeight: 700, color: c.dir === "up" ? T.up : T.down }}>{c.d1 > 0 ? "+" : ""}{c.d1}%</div></div>
            {c.id === current && <Icon n="check" s={18} c={T.green} sw={2.4} />}
          </button>
        )) : <div style={{ padding: "50px 0", textAlign: "center", color: T.ink3, fontSize: 13 }}>‘{query}’ 검색 결과가 없습니다</div>}
      </div>
    </div>
  );
}

// ── 도매시장 비교 ──────────────────────────────────────────────────────
export function Market({ nav, crop, setCrop, fromTab, crops }) {
  const [view, setView] = useState("도매시장");
  const [pick, setPick] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [openMkt, setOpenMkt] = useState(null); // 펼친 시장 code
  const [mktPIdx, setMktPIdx] = useState(3);     // 기본 1년(katmarket이 1년치라 그 이상은 의미 없음)
  const hasRealGrades = Boolean(crop.realGrades?.length);
  const hasOrigin = Boolean(crop.originMarkets?.length);
  const views = ["도매시장", ...(hasOrigin ? ["공판장"] : []), ...(hasRealGrades ? ["등급별 시세"] : [])];
  const activeView = views.includes(view) ? view : "도매시장";
  const isMarketView = activeView === "도매시장" || activeView === "공판장";
  const isOrigin = activeView === "공판장";
  let rows = isOrigin ? [...(crop.originMarkets || [])] : markets(crop);
  // 정렬을 바꾸는 UI가 없다 — 항상 가격순.
  rows = [...rows].sort((a, b) => b.price - a.price);
  const sortLabel = "가격";
  const shown = showAll ? rows : rows.slice(0, 10); // 토스식 TOP 10 + 더보기
  const hi = rows.find((r) => r.hi) || rows[0], lo = rows.find((r) => r.lo) || rows[rows.length - 1];
  const totalVolume = isOrigin ? rows.reduce((s, r) => s + r.vol, 0) : (crop.realWholesale?.totalVolume || rows.reduce((sum, row) => sum + row.vol, 0));
  const totalTrades = isOrigin ? rows.reduce((s, r) => s + (r.tradeCount || 0), 0) : (crop.realWholesale?.tradeCount || rows.reduce((sum, row) => sum + (row.tradeCount || 0), 0));
  const volumeText = totalVolume >= 1000 ? `${(totalVolume / 1000).toFixed(1)}t` : `${won(totalVolume)}kg`;
  const gradeVolume = (crop.realGrades || []).reduce((sum, grade) => sum + grade.vol, 0);
  const gradeTrades = (crop.realGrades || []).reduce((sum, grade) => sum + grade.tradeCount, 0);
  const gradeVolumeText = gradeVolume >= 1000 ? `${(gradeVolume / 1000).toFixed(1)}t` : `${won(gradeVolume)}kg`;
  const summaryStats = activeView === "등급별 시세"
    ? [["등급 제공 시장", `${crop.realWholesale?.gradeMarketCount || 0}곳`], ["등급 거래량", gradeVolumeText], ["등급 체결", `${won(gradeTrades)}건`]]
    : [[isOrigin ? "참여 공판장" : "참여 시장", `${rows.length}곳`], ["총 반입량", volumeText], ["체결 건수", totalTrades ? `${won(totalTrades)}건` : "—"]];
  // 표시가격은 도매 상자단위 우선(product-direction §6). 상자값은 신뢰 가능한 vwapPerKg×상자kg로 유도
  // (서버 averagePackagePrice는 지배 포장군만 반영해 불안정 — 청주 예: vwap 5,055인데 avgPkg 73,928).
  // 비교(바·정렬·최고/최저)는 price(원/kg 정규화) 유지. 공판장/원/kg뿐인 행은 그대로 원/kg 표시.
  // 시장별 스크래퍼 산출엔 포장 정보가 없다(vwapPerKg·volumeKg뿐) → 품목의 도매 포장단위를
  // 전 시장에 공통 적용한다. 시장마다 다른 포장으로 환산하면 포장 차이가 시세 차이로 둔갑한다.
  const cropPkgUnit = crop.garak?.packageUnit || crop.packageUnit || null;
  const cropPkgKg = unitKgLocal(cropPkgUnit);
  const boxPrice = (m) => (m.packageUnit ? marketBoxPrice(m) : cropPkgKg > 1 ? Math.round(m.price * cropPkgKg) : m.price);
  const boxUnit = (m) => m.packageUnit || (isOrigin ? "kg" : cropPkgUnit || crop.unit || "kg");
  return (
    <>
      <Header title="도매시장 비교" onBack={fromTab ? null : nav.pop} />
      <div style={{ padding: "0 18px 12px" }}>
        <button type="button" onClick={() => setPick(true)} style={{ width: "100%", border: `1px solid ${T.line2}`, background: T.panel, borderRadius: 16, padding: "12px 15px", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 2px 12px rgba(20,45,32,.06)" }}>
          <CropIcon dir={crop.dir} s={42} photo={crop.photo} />
          <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
            <div style={{ fontSize: 17, fontWeight: 800, letterSpacing: "-.02em", display: "flex", alignItems: "center", gap: 6 }}>{crop.name}{!(crop.real || crop.realPrice) && <Tag />}</div>
            <div style={{ fontSize: 12.5, color: T.ink3, marginTop: 1 }}>{crop.group || crop.cat} · 눌러서 품목 변경</div>
          </div>
          <span style={{ fontSize: 12, fontWeight: 700, color: T.greenD, display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }}>바꾸기<Icon n="chevD" s={16} c={T.green} /></span>
        </button>
      </div>
      <div style={{ padding: "0 18px 12px", display: "flex", gap: 10 }}>
        <div style={{ flex: 1, background: T.upBg, borderRadius: 14, padding: "12px 15px" }}><div style={{ fontSize: 12, color: T.up, fontWeight: 700 }}>최고가 · {hi.n}{hi.prov ? `(${hi.prov})` : ""}</div><div style={{ ...amt.lg, marginTop: 3 }}>{won(boxPrice(hi))}</div><div style={{ fontSize: 12.5, color: T.ink3, marginTop: 1 }}>{boxUnit(hi)}</div></div>
        <div style={{ flex: 1, background: T.downBg, borderRadius: 14, padding: "12px 15px" }}><div style={{ fontSize: 12, color: T.down, fontWeight: 700 }}>최저가 · {lo.n}{lo.prov ? `(${lo.prov})` : ""}</div><div style={{ ...amt.lg, marginTop: 3 }}>{won(boxPrice(lo))}</div><div style={{ fontSize: 12.5, color: T.ink3, marginTop: 1 }}>{boxUnit(lo)}</div></div>
      </div>
      <div style={{ padding: "0 18px 12px", display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
        {summaryStats.map(([label, value]) => (
          <div key={label} style={{ background: T.panel, border: `1px solid ${T.line2}`, borderRadius: 12, padding: "10px 12px" }}>
            <div style={{ fontSize: 12.5, color: T.ink3, fontWeight: 600 }}>{label}</div>
            <div style={{ ...mono, fontSize: 13.5, fontWeight: 800, marginTop: 3 }}>{value}</div>
          </div>
        ))}
      </div>
      {views.length > 1 && <div style={{ padding: "0 18px 8px" }}><Chips items={views} value={activeView} onChange={setView} /></div>}
      <div style={{ ...SCROLL, padding: "4px 18px 14px" }}>
        {isMarketView ? (rows.length ? <>
          <div style={{ margin: "2px 4px 8px", display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span style={{ fontSize: 15, fontWeight: 800 }}>{sortLabel} TOP {Math.min(10, rows.length)}</span>
            <span style={{ fontSize: 12.5, color: T.ink3 }}>{isOrigin ? "공판장" : "시장"} {rows.length}곳{isOrigin ? "" : " · 전국 평균 대비"}</span>
          </div>
          <div style={{ background: T.panel, borderRadius: 18, padding: "4px 8px", boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
          {shown.map((m, i) => {
            const range = hi.price - lo.price;
            const barPct = Math.max(range ? ((m.price - lo.price) / range) * 100 : 50, 6);
            const barColor = m.hi ? T.up : m.lo ? T.down : T.green;
            const canExpand = Boolean(crop.marketSeries?.[m.code]?.length);
            const expanded = openMkt === m.code;
            const staleText = m.asOf && crop.marketsAsOf && m.asOf !== crop.marketsAsOf ? daysAgoText(m.asOf, crop.marketsAsOf) : "";
            return (
              <div key={m.n} style={{ borderTop: i ? `1px solid ${T.line2}` : "none" }}>
                <div onClick={canExpand ? () => setOpenMkt(expanded ? null : m.code) : undefined} style={{ padding: "13px 8px", cursor: canExpand ? "pointer" : "default" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ ...mono, fontSize: 12.5, fontWeight: 800, color: i < 3 ? T.green : T.ink3, width: 16, textAlign: "center", flexShrink: 0 }}>{i + 1}</span>
                    <div style={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, whiteSpace: "nowrap" }}>{m.n}</span>{m.prov && <span style={{ fontSize: 12, color: T.ink3, whiteSpace: "nowrap" }}>{m.prov}</span>}
                        {m.hi && <span style={{ fontSize: 12, fontWeight: 800, color: T.up, background: T.upBg, borderRadius: 5, padding: "2px 6px", flexShrink: 0 }}>최고</span>}
                        {m.lo && <span style={{ fontSize: 12, fontWeight: 800, color: T.down, background: T.downBg, borderRadius: 5, padding: "2px 6px", flexShrink: 0 }}>최저</span>}
                        {canExpand && <Icon n={expanded ? "chevU" : "chevD"} s={14} c={T.ink3} />}
                      </div>
                      <div style={{ ...mono, fontSize: 12, color: T.ink3, marginTop: 2 }}>반입 {won(m.vol)}kg{staleText ? ` · ${staleText}` : ""}</div>
                    </div>
                    <div style={{ width: 92, textAlign: "right", flexShrink: 0 }}>
                      <div style={{ ...amt.md }}>{won(boxPrice(m))}</div>
                      <div style={{ ...mono, fontSize: 12, color: T.ink3 }}>{boxUnit(m)}</div>
                    </div>
                    <div style={{ width: 58, textAlign: "right", flexShrink: 0 }}><Chg v={`${m.chg > 0 ? "+" : ""}${m.chg}%`} dir={m.dir} size={12} /></div>
                  </div>
                  <div style={{ height: 6, marginTop: 8, borderRadius: 4, background: T.line2, overflow: "hidden" }}><div style={{ width: `${barPct}%`, height: "100%", borderRadius: 4, background: barColor }} /></div>
                </div>
                {expanded && (() => {
                  const { bars, unit: mktUnit, visible: mktVisible } = buildMarketBars(crop.marketSeries[m.code], mktPIdx);
                  return (
                    <div style={{ padding: "0 8px 12px" }}>
                      <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
                        {/* katmarket이 1년치뿐이라 5년 탭은 의미가 없다 — 앞 4개만 */}
                        {RANGES.slice(0, 4).map((r, pi) => (
                          <button key={r.label} type="button" onClick={(e) => { e.stopPropagation(); setMktPIdx(pi); }} style={{ flex: 1, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12, fontWeight: 700, padding: "7px 0", borderRadius: 8, background: mktPIdx === pi ? T.panel : "transparent", color: mktPIdx === pi ? T.ink : T.ink3 }}>{r.label}</button>
                        ))}
                      </div>
                      {bars.length >= 2 ? <HtsChart bars={bars} visibleBars={mktVisible} chartType="line" maOn={{}} normalLine={null} timeUnit={mktUnit} height={216} />
                        : <div style={{ height: 90, display: "grid", placeItems: "center", color: T.ink3, fontSize: 12.5 }}>이 기간 자료가 아직 부족합니다</div>}
                      <div style={{ fontSize: 12, color: T.ink3, textAlign: "center", marginTop: 6 }}>{m.n} · aT 낙찰 기록 · 최근 {RANGES[mktPIdx].label} · 한 칸 {UNIT_LABEL[mktUnit]}</div>
                    </div>
                  );
                })()}
              </div>
            );
          })}
          </div>
          {rows.length > 10 && <button type="button" onClick={() => setShowAll((v) => !v)} style={{ width: "100%", marginTop: 10, border: `1px solid ${T.line2}`, background: T.panel, borderRadius: 12, padding: "12px 0", cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: 700, color: T.greenD, display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}>{showAll ? "접기" : `더보기 ${rows.length - 10}곳`}<Icon n={showAll ? "chevU" : "chevD"} s={15} c={T.green} /></button>}
        </> : (
          // 당겨서 새로고침은 없다 — 없는 제스처를 안내하지 않는다. 화면을 다시 열면 재조회된다(useCropLive).
          <div style={{ width: "100%", border: `1px solid ${T.line2}`, background: T.panel, borderRadius: 16, padding: "22px 16px", textAlign: "center" }}><div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink2 }}>시장별 시세를 불러오지 못했습니다</div><div style={{ fontSize: 12.5, color: T.ink3, marginTop: 4 }}>잠시 후 이 화면을 다시 열어 주세요</div></div>
        )) : <>
          <div style={{ margin: "2px 2px 8px", display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: "-.02em" }}>등급별 시세</span>
            <span style={{ fontSize: 12.5, color: T.ink3 }}>산지공판장 가중평균 · 원/kg</span>
          </div>
          <div style={{ background: T.panel, borderRadius: 18, padding: "2px 10px", boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
            {crop.realGrades.map((grade, i) => (
              <div key={grade.name} style={{ display: "grid", gridTemplateColumns: "42px 76px minmax(0,1fr) 64px", alignItems: "center", gap: 6, padding: "12px 4px", borderTop: i ? `1px solid ${T.line2}` : "none" }}>
                <span style={{ width: 34, height: 26, display: "grid", placeItems: "center", borderRadius: 8, background: T.green050, color: T.greenD, fontSize: 12.5, fontWeight: 800 }}>{grade.name}</span>
                <span style={{ ...amt.md, textAlign: "right" }}>{won(grade.price)}</span>
                <span style={{ ...mono, minWidth: 0, fontSize: 12.5, color: T.ink3, textAlign: "right", whiteSpace: "nowrap" }}>{won(grade.low)}–{won(grade.high)}</span>
                <span style={{ fontSize: 12.5, color: T.ink3, textAlign: "right", lineHeight: 1.45 }}>{won(grade.vol)}kg<br />{won(grade.tradeCount)}건</span>
              </div>
            ))}
          </div>
        </>}
        <div style={{ fontSize: 12.5, color: T.ink3, textAlign: "center", marginTop: 14 }}>{isOrigin ? `출처 · aT 전국 산지공판장 경락${crop.originAsOf ? ` · ${crop.originAsOf.slice(0, 4)}.${crop.originAsOf.slice(4, 6)}.${crop.originAsOf.slice(6, 8)}` : ""} (원/kg)` : activeView === "등급별 시세" ? "aT 등급별 낙찰가 · 1kg 기준" : crop.real ? "aT 도매시장 낙찰가 · 비교는 1kg 기준입니다." : "KAMIS 도매가격 · 예시 자료"}</div>
      </div>
      {pick && <Picker onClose={() => setPick(false)} onPick={(id) => { setCrop(id); setPick(false); }} current={crop.id} crops={crops} />}
    </>
  );
}

function Picker({ onClose, onPick, current, crops }) {
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 40, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: T.overlay }} />
      <div style={{ position: "relative", background: T.panel, borderRadius: "24px 24px 0 0", padding: "12px 18px max(26px,env(safe-area-inset-bottom))", maxHeight: "70%", overflowY: "auto" }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: T.line, margin: "0 auto 14px" }} />
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 12 }}>품목 선택</div>
        {crops.map((c) => (
          <button key={c.id} type="button" onClick={() => onPick(c.id)} style={{ width: "100%", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 11, padding: "12px 6px", borderTop: `1px solid ${T.line2}` }}>
            <CropIcon dir={c.dir} s={34} photo={c.photo} />
            <div style={{ flex: 1, textAlign: "left" }}><div style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</div><div style={{ fontSize: 12, color: T.ink3 }}>{c.cat} · {c.unit}</div></div>
            <div style={{ ...amt.md }}>{won(c.price)}</div>
            {c.id === current && <Icon n="check" s={19} c={T.green} sw={2.4} />}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── 관심 · 알림 ────────────────────────────────────────────────────────
export function Watch({ nav, crops, watch }) {
  const items = crops.filter((c) => watch.has(c.id));
  // 관심 품목 중 평년과 가장 벌어진 3개. 규칙·임계값을 왜 이렇게 잡았는지는 watch-alerts.js 참고.
  const alerts = watchAlerts(crops, watch);
  const alertAsOf = alerts.find((a) => a.asOf)?.asOf;
  return (
    <>
      <Header title="관심" />
      <div style={{ ...SCROLL, padding: "0 18px 14px" }}>
        <div style={{ fontSize: 14, fontWeight: 800, margin: "2px 4px 8px" }}>관심 품목</div>
        {items.length ? (
          <div style={{ background: T.panel, borderRadius: 18, padding: "2px 6px", boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
            {items.map((c) => (
              <button key={c.id} type="button" onClick={() => nav.push("detail", c.id)} style={{ width: "100%", border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", display: "flex", alignItems: "center", gap: 12, padding: "13px 12px", borderTop: `1px solid ${T.line2}` }}>
                <Icon n="star" s={17} c={T.gold} />
                <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}><div style={{ fontSize: 14, fontWeight: 700 }}>{c.name}</div><div style={{ fontSize: 12, color: T.ink3 }}>{c.unit}</div></div>
                {(() => { const pts = sparkOf(c, 6); return pts ? <Spark pts={pts} c={pts.at(-1) >= pts[0] ? T.up : T.down} w={44} /> : <span style={{ width: 44 }} />; })()}
                <div style={{ textAlign: "right", minWidth: 66 }}><div style={{ ...amt.md }}>{won(c.price)}</div>{c.d7 == null ? <span style={{ ...mono, fontSize: 12, color: T.ink3 }}>—</span> : <Chg v={`${Math.abs(c.d7)}%`} dir={c.d7 >= 0 ? "up" : "down"} size={12} />}</div>
              </button>
            ))}
          </div>
        ) : (
          <div style={{ background: T.panel, borderRadius: 18, padding: "34px 20px", textAlign: "center", boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
            <Icon n="star" s={30} c={T.ink3} />
            <div style={{ fontSize: 13.5, color: T.ink2, marginTop: 10, fontWeight: 600 }}>관심 품목이 없습니다</div>
            <div style={{ fontSize: 12, color: T.ink3, marginTop: 3 }}>품목 상세에서 ★를 눌러 추가해 주세요</div>
            <button type="button" onClick={() => nav.go("list")} style={{ marginTop: 14, border: "none", cursor: "pointer", fontFamily: "inherit", background: T.green050, color: T.greenD, fontWeight: 700, fontSize: 13, borderRadius: 11, padding: "10px 18px" }}>품목 둘러보기</button>
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 7, margin: "22px 4px 8px" }}>
          <span style={{ fontSize: 14, fontWeight: 800 }}>관심 품목 소식</span>
          {/* 열 때 계산하는 값이라 '방금·1시간 전' 같은 상대 시각을 쓰지 않는다 — 발송된 적이 없다. */}
          {alertAsOf && <span style={{ marginLeft: "auto", fontSize: 12, color: T.ink3 }}>{alertAsOf.slice(5).replace("-", "/")} 기준</span>}
        </div>
        {alerts.length ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
            {alerts.map((a) => (
              <button key={a.id} type="button" onClick={() => nav.push("detail", a.id)} style={{ width: "100%", border: `1px solid ${T.line2}`, background: T.panel, cursor: "pointer", fontFamily: "inherit", textAlign: "left", borderRadius: 15, padding: "14px 16px", display: "flex", gap: 12, alignItems: "center", boxShadow: "0 2px 14px rgba(20,45,32,.05)" }}>
                <div style={{ width: 38, height: 38, borderRadius: 11, background: a.dir === "up" ? T.upBg : T.downBg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon n={a.dir} s={19} c={a.dir === "up" ? T.up : T.down} sw={2.4} /></div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700 }}>{a.name}</div>
                  <div style={{ fontSize: 12, color: T.ink2, marginTop: 1 }}>평년보다 {Math.abs(Math.round(a.dy))}% {a.dir === "up" ? "높습니다" : "낮습니다"}</div>
                </div>
                <span style={{ fontSize: 12.5, color: T.ink3, whiteSpace: "nowrap", textAlign: "right" }}>{a.normalYears}개년 평균<br />{won(a.normalPrice)}원/kg</span>
              </button>
            ))}
          </div>
        ) : (
          // 빈 상태가 정상이다 — 억지로 채우지 않는다.
          <div style={{ background: T.panel, borderRadius: 15, padding: "22px 20px", textAlign: "center", boxShadow: "0 2px 14px rgba(20,45,32,.05)", border: `1px solid ${T.line2}` }}>
            <div style={{ fontSize: 13, color: T.ink2, fontWeight: 600 }}>{items.length ? "현재 평년과 비슷한 수준입니다" : "관심 품목을 추가하면 평년 대비를 표시합니다"}</div>
          </div>
        )}
      </div>
    </>
  );
}

// ── 내정보 ─────────────────────────────────────────────────────────────
export function Profile({ nav, watch, crops }) {
  const [showSrc, setShowSrc] = useState(false);
  const [edit, setEdit] = useState(false);
  const [farm, setFarm] = useState(() => { try { return JSON.parse(localStorage.getItem("hort_farm") || "null"); } catch { return null; } });
  const [toss, setToss] = useState(() => { try { return JSON.parse(localStorage.getItem("hort_toss") || "null"); } catch { return null; } });
  const [linkMsg, setLinkMsg] = useState("");
  const watchCount = watch?.size || 0;
  const realCount = (crops || []).filter((c) => c.real || c.realPrice).length;

  const saveFarm = (f) => {
    const clean = { region: (f.region || "").trim(), crop: (f.crop || "").trim() };
    setFarm(clean); setEdit(false);
    try { localStorage.setItem("hort_farm", JSON.stringify(clean)); } catch { /* ignore */ }
  };

  // 토스 로그인 연동 — 토스 앱 런타임에서만 동작(브라우저 dev엔 브릿지 없음).
  // 이름은 콘솔 동의문(consentedUserDataKey) 설정 필요, 식별키는 동의문 불필요. 실패해도 앱 안 깨지게 방어.
  const linkToss = async () => {
    setLinkMsg("토스 계정을 확인하고 있어요…");
    try {
      const sdk = await import("@apps-in-toss/web-framework");
      let name = null, key = null;
      try { const d = await sdk.getConsentedUserData({ consentedUserDataKey: "cud_profile" }); name = d?.USER_NAME || null; } catch { /* 미설정·미동의·런타임 아님 */ }
      try { const r = await sdk.getAnonymousKey(); if (r && r !== "ERROR" && r.type === "HASH") key = r.hash; } catch { /* 런타임 아님 */ }
      if (name || key) {
        const t = { name, key };
        setToss(t); try { localStorage.setItem("hort_toss", JSON.stringify(t)); } catch { /* ignore */ }
        setLinkMsg(name ? `${name} 님으로 연결했습니다` : "토스 계정을 연결했습니다");
      } else {
        setLinkMsg("토스 앱에서 열면 계정 정보를 가져옵니다");
      }
    } catch {
      setLinkMsg("토스 앱에서 열면 연결할 수 있습니다");
    }
  };

  const farmText = farm && (farm.region || farm.crop) ? [farm.region, farm.crop].filter(Boolean).join(" · ") : null;
  const title = toss?.name ? `${toss.name} 님` : farmText ? "내 농장" : "내 시세판";
  const subtitle = farmText || `관심 ${watchCount}품목 · 실데이터 ${realCount}품목`;

  const rows = [
    { ic: "star", t: "관심 품목", s: `${watchCount}개`, right: "chevR", go: () => nav?.go?.("watch") },
    { ic: "pin", t: "내 농장 정보", s: farmText || "지역·재배작목 입력", right: "chevR", go: () => setEdit(true) },
    { ic: "user", t: "토스 계정 연결", s: toss ? (toss.name ? `${toss.name} 님으로 연결했습니다` : "연결했습니다") : (linkMsg || "누르면 토스 계정을 연결합니다"), right: "chevR", go: linkToss },
    { ic: "chart", t: "데이터 출처·산식", s: showSrc ? "접기" : "KAMIS 소매 · aT 경락 (KAMIS 버전)", right: showSrc ? "chevU" : "chevD", go: () => setShowSrc((v) => !v) },
    { ic: "bell", t: "가격 알림", s: "목표가·급등락", go: null },
    { ic: "cog", t: "앱 정보", s: "시험판 · 실제 거래 자료를 씁니다", go: null },
  ];
  return (
    <>
      <Header title="내정보" />
      <div style={{ ...SCROLL, padding: "4px 18px 14px" }}>
        <button type="button" onClick={() => setEdit(true)} style={{ width: "100%", border: "none", cursor: "pointer", fontFamily: "inherit", textAlign: "left", background: `linear-gradient(155deg,${T.green} 0%,${T.greenGrad} 100%)`, borderRadius: 20, padding: "20px 22px", color: "#fff", display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 52, height: 52, borderRadius: 16, background: "rgba(255,255,255,.15)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}><Icon n="user" s={26} c="#fff" /></div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{title}</div>
            <div style={{ fontSize: 12, color: "#BFD8C9", marginTop: 3 }}>{subtitle}</div>
          </div>
          <Icon n="chevR" s={20} c="rgba(255,255,255,.7)" />
        </button>
        <div style={{ background: T.panel, borderRadius: 18, padding: "4px 8px", marginTop: 14, boxShadow: "0 3px 18px rgba(20,45,32,.07)", border: `1px solid ${T.line2}` }}>
          {rows.map(({ ic, t, s, go, right }, i) => (
            <button key={t} type="button" onClick={go || undefined} disabled={!go} style={{ width: "100%", border: "none", background: "none", fontFamily: "inherit", cursor: go ? "pointer" : "default", display: "flex", alignItems: "center", gap: 13, padding: "15px 10px", borderTop: i ? `1px solid ${T.line2}` : "none", textAlign: "left" }}>
              <div style={{ width: 38, height: 38, borderRadius: 11, background: T.green050, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, opacity: go ? 1 : 0.55 }}><Icon n={ic} s={19} c={T.green} /></div>
              <div style={{ flex: 1, minWidth: 0, opacity: go ? 1 : 0.6 }}><div style={{ fontSize: 14, fontWeight: 700 }}>{t}</div>{s && <div style={{ fontSize: 12.5, color: T.ink3, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s}</div>}</div>
              {go ? <Icon n={right || "chevR"} s={18} c={T.ink3} /> : <span style={{ fontSize: 12, fontWeight: 700, color: T.ink3, background: T.chip, borderRadius: 6, padding: "2px 7px", flexShrink: 0 }}>준비 중</span>}
            </button>
          ))}
        </div>
        {showSrc && (
          <div style={{ background: T.green050, borderRadius: 16, padding: "15px 17px", marginTop: 10, fontSize: 12.5, color: T.ink2, lineHeight: 1.75 }}>
            <div style={{ fontWeight: 800, color: T.greenD, marginBottom: 6, fontSize: 12.5 }}>데이터 출처·산식</div>
            · 시세: <b>aT 전국 공영도매시장</b> 실시간·경매원천 경락가<br />
            · 헤더가: <b>가락시장</b> 전등급 경락(도매 상자단위)<br />
            · 등급(특/상): aT 경매원천정보 물량가중<br />
            · 평년: 최근 5개년 <b>동기 경락</b> 평균<br />
            · 산지공판장: aT 전국 산지공판장 거래정보<br />
            · 소비자가: <b>KAMIS</b> 소매가격(전국 평균·상품) — 경락과 다른 유통단계<br />
            <span style={{ color: T.ink3 }}>※ KAMIS 조사가 ≠ aT 경락가. 참고용이며 출하 결정을 대신하지 않습니다.</span>
          </div>
        )}
        <div style={{ fontSize: 12.5, color: T.ink3, textAlign: "center", marginTop: 18, lineHeight: 1.6 }}>농산물 도매 시세 참고 도구<br />출하 결정을 대신하지 않습니다 · 출처 KAMIS·aT<br />
          {/* 공공누리 제4유형 의무 표시(기관명+누리집 주소) — 접히는 칸에 넣지 말 것 */}
          캐릭터 출처: 농촌진흥청(www.rda.go.kr) · 공공누리 제4유형<br />
          차트: <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" style={{ color: "inherit" }}>TradingView</a> Lightweight Charts™</div>
      </div>
      {edit && <FarmEditor init={farm} onSave={saveFarm} onClose={() => setEdit(false)} />}
    </>
  );
}

// 내 농장 정보 입력(지역·재배작목) — 로컬 저장. 로그인 없이 가벼운 개인화.
function FarmEditor({ init, onSave, onClose }) {
  const [region, setRegion] = useState(init?.region || "");
  const [crop, setCrop] = useState(init?.crop || "");
  const inputStyle = { width: "100%", boxSizing: "border-box", border: `1.5px solid ${T.line}`, borderRadius: 12, padding: "13px 14px", fontSize: 15, fontFamily: "inherit", background: T.page, marginTop: 7, outline: "none" };
  return (
    <div style={{ position: "absolute", inset: 0, zIndex: 40, display: "flex", flexDirection: "column", justifyContent: "flex-end" }}>
      <div onClick={onClose} style={{ position: "absolute", inset: 0, background: T.overlay }} />
      <div style={{ position: "relative", background: T.panel, borderRadius: "24px 24px 0 0", padding: "12px 20px max(26px,env(safe-area-inset-bottom))", maxHeight: "80%", overflowY: "auto" }}>
        <div style={{ width: 40, height: 5, borderRadius: 3, background: T.line, margin: "0 auto 16px" }} />
        <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>내 농장 정보</div>
        <div style={{ fontSize: 12.5, color: T.ink3, marginBottom: 12 }}>맞춤 시세·안내에 사용되며 이 기기에만 저장됩니다.</div>
        <label style={{ fontSize: 12.5, fontWeight: 700, color: T.ink2 }}>지역</label>
        <input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="예: 전북 고창" style={inputStyle} />
        <label style={{ fontSize: 12.5, fontWeight: 700, color: T.ink2, display: "block", marginTop: 14 }}>재배작목</label>
        <input value={crop} onChange={(e) => setCrop(e.target.value)} placeholder="예: 노지 청양고추" style={inputStyle} />
        <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
          <button type="button" onClick={onClose} style={{ flex: 1, border: `1.5px solid ${T.line}`, background: T.panel, cursor: "pointer", fontFamily: "inherit", borderRadius: 14, padding: 15, fontSize: 15, fontWeight: 700, color: T.ink2 }}>취소</button>
          <button type="button" onClick={() => onSave({ region, crop })} style={{ flex: 2, border: "none", background: T.green, color: "#fff", cursor: "pointer", fontFamily: "inherit", borderRadius: 14, padding: 15, fontSize: 15, fontWeight: 700 }}>저장</button>
        </div>
      </div>
    </div>
  );
}
