/* ── 가격 달력 카드 (가격 흐름 탭용) ──────────────────────────────────────
   디자인: design/가격흐름-달력-handoff_v2 (2026-09-18). 히어로(연 단위) 아래, 근거 지표(주 단위) 위 — 연→월→주로 줌인.
   사용: <PriceCalendar ym={{y,m}} asOf={마지막 거래일} today={demoToday()} actual={series} unit="10kg"
                        onMonth={(ym)=>…} minYm={{y,m}} />
   색: 높음=T.up(빨강)·낮음=T.down(파랑) — 앱의 상승/하락 의미색과 동일. 중간 단계는 T.calLow/T.calHigh(data.js, 라이트·다크).
   미래 칸에 예상 없음(측정상 예측력 없음 — price-calendar.js 머리말). 작년은 "작년 N월 보기"로 그 달의 실거래 달력을 본다.
   이 카드 어디에도 '예상'·'전망'·'예년' 단어를 쓰지 않는다 — 예측은 판단 참고 카드의 몫.               */
import { useMemo, useState } from "react";
import { T, mono, won } from "./data.js";
import { Icon } from "./ui.jsx";
import { holidaysOf } from "./holidays.js";
import { buildMonthCells, sameMonthLastYear, shiftMonth, tradingWeekdays, WD, ymKey } from "./price-calendar.js";

function levelStyle(level) {
  switch (level) {
    case "vlow": return { background: T.down, color: "#fff" };
    case "low": return { background: T.calLow, color: T.ink };
    case "high": return { background: T.calHigh, color: T.ink };
    case "vhigh": return { background: T.up, color: "#fff" };
    default: return { background: T.chip, color: T.ink };
  }
}
const CELL = { height: 38, borderRadius: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", fontSize: 12.5, fontWeight: 700, lineHeight: 1, boxSizing: "border-box", border: "none", cursor: "pointer", fontFamily: "inherit", padding: 0, minWidth: 0 };
const TINY = { fontSize: 8, fontWeight: 800, marginTop: 2, opacity: 0.9 };
const NAVBTN = { border: "none", background: "none", padding: 4, cursor: "pointer", display: "flex", fontFamily: "inherit" };

export function PriceCalendar({ ym, asOf, today = asOf, actual, unit = "10kg", onMonth, minYm }) {
  const holidays = useMemo(() => holidaysOf(ym.y), [ym.y]);
  const weekdaysOn = useMemo(() => tradingWeekdays(actual), [actual]); // 화훼(양재)는 월·수·금만 경매
  const { leading, cells, summary } = useMemo(() => buildMonthCells({ year: ym.y, month: ym.m, asOf, today, actual, holidays, weekdaysOn }), [ym.y, ym.m, asOf, today, actual, holidays, weekdaysOn]);
  const allWeekdays = weekdaysOn.size === 5;
  const auctionCaption = allWeekdays ? "월~금 거래일 · 토·일은 도매시장 휴장" : `${[1, 2, 3, 4, 5].filter((w) => weekdaysOn.has(w)).map((w) => WD[w]).join("·")}요일 경매 · 그 외는 휴장`;
  const [selDate, setSel] = useState(null);
  const selected = cells.find((c) => c.date === selDate && c.kind === "actual") ?? summary.max ?? null;

  const cur = ymKey(ym.y, ym.m);
  const canNext = cur < ymKey(+asOf.slice(0, 4), +asOf.slice(5, 7)); // 자료 기준일이 있는 달까지만
  const canPrev = !minYm || cur > ymKey(minYm.y, minYm.m);
  const ly = sameMonthLastYear(ym);
  const canLastYear = !minYm || ymKey(ly.y, ly.m) >= ymKey(minYm.y, minYm.m);
  const go = (next) => { setSel(null); onMonth?.(next); };
  const monthWord = summary.isCurrentMonth ? "이 달" : "그 달";
  const kgUnit = /kg/i.test(unit); // 청과=톤, 화훼(속)=속 수 그대로
  const volumeUnit = kgUnit ? "t" : unit;
  const volumeText = (q) => (kgUnit ? q : won(q));

  return (
    <div style={{ background: T.panel, border: `1px solid ${T.line2}`, borderRadius: 16, padding: "12px 12px 10px", boxShadow: "0 3px 16px rgba(23,42,35,.05)" }}>
      {/* 헤더 */}
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span style={{ fontSize: 13, fontWeight: 800, color: T.ink }}>{summary.isCurrentMonth ? "이 달 가격 달력" : "가격 달력"}</span>
        <span style={{ fontSize: 10, color: T.ink3, fontWeight: 600 }}>월 평균 대비</span>
        <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" disabled={!canPrev} onClick={() => go(shiftMonth(ym, -1))} style={{ ...NAVBTN, cursor: canPrev ? "pointer" : "default" }} aria-label="이전 달"><Icon n="chevL" s={14} c={canPrev ? T.ink2 : T.line} sw={2.2} /></button>
          <span style={{ fontSize: 12, fontWeight: 800, color: T.ink, ...mono }}>{ym.y}년 {ym.m}월</span>
          <button type="button" disabled={!canNext} onClick={() => go(shiftMonth(ym, 1))} style={{ ...NAVBTN, cursor: canNext ? "pointer" : "default" }} aria-label="다음 달"><Icon n="chevR" s={14} c={canNext ? T.ink2 : T.line} sw={2.2} /></button>
        </span>
      </div>
      {/* 요일 (월~금) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 5, fontSize: 10, fontWeight: 700, textAlign: "center", color: T.ink3, marginTop: 10, marginBottom: 4 }}>
        {[1, 2, 3, 4, 5].map((w) => <span key={w} style={{ color: weekdaysOn.has(w) ? T.ink3 : T.line }}>{WD[w]}</span>)}
      </div>
      {/* 셀 */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(5,1fr)", gap: 5 }}>
        {Array.from({ length: leading }, (_, i) => <span key={`b${i}`} />)}
        {cells.map((c) => {
          const isSel = selected?.date === c.date;
          let st;
          if (c.kind === "actual") st = levelStyle(c.level);
          else if (c.kind === "holiday") st = { background: T.goldBg, border: `1px dashed ${T.warnBorder}`, color: T.gold, cursor: "default" };
          else if (c.kind === "missing") st = { background: "transparent", border: `1px dashed ${T.line}`, color: T.ink3, fontWeight: 600, cursor: "default" };
          else st = { background: "transparent", color: T.line, fontWeight: 600, cursor: "default" }; // future · off(비경매 요일)
          const extreme = summary.tradingDays >= 2; // 거래일 하루뿐이면 고점=저점 — 태그 생략
          const tag = extreme && c.isMax ? "고점" : extreme && c.isMin ? "저점" : c.isToday ? "오늘" : c.holiday ? c.holiday : null;
          const label = c.kind === "actual" ? `${c.day}일 ${won(c.value)}원` : c.kind === "holiday" ? `${c.day}일 ${c.holiday}` : c.kind === "missing" ? `${c.day}일 거래 없음` : c.kind === "off" ? `${c.day}일 경매 없는 요일` : `${c.day}일`;
          return (
            <button key={c.date} type="button" disabled={c.kind !== "actual"} onClick={() => setSel(c.date)} aria-label={label} aria-pressed={isSel}
              style={{ ...CELL, ...st, outline: isSel ? `2px solid ${T.ink}` : "none", outlineOffset: 2 }}>
              {c.day}{tag && <span style={TINY}>{tag}</span>}
            </button>
          );
        })}
      </div>
      {/* 범례 */}
      <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 10, paddingTop: 9, borderTop: `1px solid ${T.line2}`, fontSize: 10, fontWeight: 600, color: T.ink3, whiteSpace: "nowrap" }}>
        <span>낮음</span>
        {["vlow", "low", "mid", "high", "vhigh"].map((l) => <span key={l} style={{ width: 14, height: 8, borderRadius: 3, background: levelStyle(l).background }} />)}
        <span>높음</span>
        <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 10, height: 8, borderRadius: 2, border: `1px dashed ${T.warnBorder}`, background: T.goldBg }} />명절</span>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><span style={{ width: 10, height: 8, borderRadius: 2, border: `1px dashed ${T.line}` }} />거래 없음</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", marginTop: 6, fontSize: 10, fontWeight: 600, color: T.ink3 }}>
        <span>{auctionCaption}</span>
        {canLastYear && (
          <button type="button" onClick={() => go(ly)} style={{ ...NAVBTN, marginLeft: "auto", padding: "2px 0", fontSize: 10.5, fontWeight: 800, color: T.greenD }}>작년 {ym.m}월 보기 ›</button>
        )}
      </div>
      {/* 선택일 상세 (기본 = 그 달 고점) */}
      {selected ? (
        <div style={{ marginTop: 10, background: T.page, borderRadius: 12, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
            <span style={{ fontSize: 12, fontWeight: 800, color: T.ink }}>{!summary.isCurrentMonth ? `${ym.y}년 ` : ""}{ym.m}월 {selected.day}일 ({selected.wdLabel}){selected.isToday ? " · 오늘" : ""}</span>
            {/* 거래일이 하루뿐이면 고점=저점이라 태그·월 평균 대비를 생략한다(0% 높음은 말이 안 된다) */}
            {summary.tradingDays >= 2 && selected.isMax && <span style={{ fontSize: 10, fontWeight: 800, color: T.up, background: T.upBg, borderRadius: 5, padding: "1px 5px" }}>{monthWord} 고점</span>}
            {summary.tradingDays >= 2 && selected.isMin && <span style={{ fontSize: 10, fontWeight: 800, color: T.down, background: T.downBg, borderRadius: 5, padding: "1px 5px" }}>{monthWord} 저점</span>}
          </div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 6, marginTop: 5 }}>
            <span style={{ ...mono, fontSize: 20, fontWeight: 800, color: T.ink, letterSpacing: "-0.02em", lineHeight: 1 }}>{won(selected.value)}</span>
            <span style={{ fontSize: 10.5, color: T.ink3, fontWeight: 600 }}>원/{unit}</span>
            {selected.changePct != null && <span style={{ marginLeft: "auto", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap", color: selected.changePct >= 0 ? T.up : T.down }}>전일 {selected.changePct >= 0 ? "▲" : "▼"} {won(Math.abs(selected.changeWon))} ({selected.changePct > 0 ? "+" : ""}{selected.changePct}%)</span>}
          </div>
          <div style={{ fontSize: 10.5, color: T.ink2, marginTop: 6 }}>
            {summary.tradingDays >= 2 && <>월 평균 <b style={{ color: T.ink }}>{won(summary.avg)}원</b>{selected.vsAvgPct === 0 ? " 수준입니다" : <>보다 <b style={{ color: selected.vsAvgPct > 0 ? T.up : T.down }}>{Math.abs(selected.vsAvgPct)}% {selected.vsAvgPct > 0 ? "높습니다" : "낮습니다"}</b></>}</>}
            {selected.volume != null && <>{summary.tradingDays >= 2 ? " · " : ""}거래량 {volumeText(selected.volume)}{volumeUnit}</>}
          </div>
          <div style={{ fontSize: 10, color: T.ink3, marginTop: 3 }}>{monthWord} 거래일 {summary.tradingDays}일 기준</div>
        </div>
      ) : (
        <div style={{ marginTop: 10, background: T.page, borderRadius: 12, padding: "14px 12px", fontSize: 11.5, color: T.ink3, textAlign: "center" }}>{monthWord} 거래 기록이 없습니다</div>
      )}
    </div>
  );
}
export default PriceCalendar;
