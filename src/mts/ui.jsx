/* ── MTS 공통 UI — 아이콘·등락·스파크·차트(ECharts/HTS 캔들)·탭바·헤더 ─────── */
import { createContext, useContext, useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import { BarChart, LineChart } from "echarts/charts";
import { GridComponent, MarkLineComponent, MarkPointComponent, TooltipComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { AreaSeries, CandlestickSeries, CrosshairMode, HistogramSeries, LineSeries, LineStyle, createChart, createSeriesMarkers } from "lightweight-charts";
import { T, mono, won } from "./data.js";
import { candleDirs } from "./candle-color.js";
import { volumeSeries } from "./candle-bars.js";

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, MarkPointComponent, MarkLineComponent, SVGRenderer]);

// 테마 컨텍스트 — App이 {theme, toggle} 제공. Header 탭 루트에서 토글 버튼 노출.
export const ThemeCtx = createContext(null);

// ── ECharts 도매시장 편차 막대: 전국 평균=0% 기준, 시장별 편차(±%) 발산형 ──
export function MarketDevChart({ markets, avg }) {
  const ref = useRef(null);
  const h = Math.max(120, (markets?.length || 0) * 24 + 26);
  useEffect(() => {
    if (!ref.current || !markets?.length) return undefined;
    const rows = [...markets].sort((a, b) => a.dev - b.dev); // 아래(최저)→위(최고)로 쌓이게 오름차순
    const chart = echarts.init(ref.current, null, { renderer: "svg", width: ref.current.clientWidth, height: h });
    chart.setOption({
      animationDuration: 300,
      grid: { left: 8, right: 38, top: 6, bottom: 20, containLabel: true },
      xAxis: { type: "value", axisLabel: { formatter: "{value}%", color: T.ink3, fontSize: 12 }, splitLine: { lineStyle: { color: T.line2 } }, axisLine: { show: false }, axisTick: { show: false } },
      yAxis: { type: "category", data: rows.map((m) => m.n), axisLabel: { color: T.ink2, fontSize: 12, width: 66, overflow: "truncate" }, axisLine: { show: false }, axisTick: { show: false } },
      tooltip: {
        trigger: "axis", axisPointer: { type: "shadow" }, padding: [6, 10], backgroundColor: T.tip, borderWidth: 0,
        extraCssText: "border-radius:9px;box-shadow:0 4px 14px rgba(20,45,32,.25)",
        formatter: (ps) => { const m = rows[ps[0].dataIndex]; const d = m.dev; return `<div style="font-size:12px;color:#B9C2BB">${m.n}</div><div style="font-family:'Roboto Mono';font-size:12.5px;font-weight:700;color:#fff">${won(m.price)}원/kg</div><div style="font-size:12px;color:${d >= 0 ? "#FF8A80" : "#82B1FF"};margin-top:1px">평균 대비 ${d > 0 ? "+" : ""}${d}%</div>`; },
      },
      series: [{
        type: "bar", barWidth: "62%",
        data: rows.map((m) => ({ value: m.dev, itemStyle: { color: m.dev >= 0 ? T.up : T.down, borderRadius: m.dev >= 0 ? [0, 3, 3, 0] : [3, 0, 0, 3] } })),
        label: { show: true, fontSize: 12, color: T.ink3, formatter: (p) => `${p.value > 0 ? "+" : ""}${p.value}%`, position: "right", distance: 4 },
        markLine: { silent: true, symbol: "none", label: { show: false }, data: [{ xAxis: 0 }], lineStyle: { color: T.ink3, width: 1 } },
      }],
    });
    const ro = new ResizeObserver(() => chart.resize({ width: ref.current.clientWidth, height: h }));
    ro.observe(ref.current);
    return () => { ro.disconnect(); chart.dispose(); };
  }, [markets, avg, h]);
  return <div ref={ref} style={{ width: "100%", height: h }} />;
}

const IC = {
  bell: "M18 9a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.5 20a2 2 0 0 0 3 0",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4",
  star: "M12 3.5l2.6 5.7 6.2.6-4.7 4.1 1.4 6.1L12 17l-5.5 3.1 1.4-6.1L3.2 9.8l6.2-.6z",
  chevR: "M9 6l6 6-6 6", chevL: "M15 6l-6 6 6 6", chevD: "M6 9l6 6 6-6", chevU: "M6 15l6-6 6 6",
  chart: "M4 19V5M4 19h16M8 15l3-4 3 2 4-6",
  grid: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  scale: "M12 3v18M5 7h14M5 7l-2.5 6a3 3 0 0 0 5 0zM19 7l-2.5 6a3 3 0 0 0 5 0zM8 21h8",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5 21v-1a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v1",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6",
  truck: "M3 6a1 1 0 0 1 1-1h10v11H3zM14 8h4l3 3v5h-7zM7.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
  cal: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM4 9h16M8 3v4M16 3v4",
  filter: "M3 5h18l-7 8v6l-4-2v-4z", clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7.5V12l3 2",
  flag: "M5 21V4M5 4h11l-2 4 2 4H5", bolt: "M13 2 4 14h7l-1 8 9-12h-7l1-8z",
  pin: "M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  sprout: "M12 21V11M12 11C12 7 9 4 4 4c0 5 3 7 8 7M12 11c0-3 2-6 7-6 0 4-3 6-7 6",
  check: "M5 12l5 5 9-10", close: "M6 6l12 12M18 6L6 18",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4",
  moon: "M20.4 14.5A8.5 8.5 0 0 1 9.5 3.6 8.5 8.5 0 1 0 20.4 14.5z",
  cog: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 1 1-4 0v-.1A1.6 1.6 0 0 0 6.6 19l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.6 1.6 0 0 0 3 12.6H3a2 2 0 1 1 0-4h.1A1.6 1.6 0 0 0 4.6 6l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 1 1 4 0v.1A1.6 1.6 0 0 0 18 4.6l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8",
};

export function Icon({ n, s = 22, c = "currentColor", sw = 1.9 }) {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      {(IC[n] || "").split("|").map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

export function Chg({ v, dir, size = 13 }) {
  const c = dir === "up" ? T.up : dir === "down" ? T.down : T.ink3;
  return (
    <span style={{ ...mono, fontSize: size, fontWeight: 700, color: c, display: "inline-flex", alignItems: "center", gap: 1, whiteSpace: "nowrap" }}>
      {dir !== "flat" && <Icon n={dir} s={size + 1} c={c} sw={2.6} />}{v}
    </span>
  );
}

export function Spark({ pts, c, w = 52, h = 24 }) {
  const max = Math.max(...pts), min = Math.min(...pts), rng = max - min || 1;
  const d = pts.map((p, i) => `${(i / (pts.length - 1)) * w},${h - ((p - min) / rng) * (h - 4) - 2}`).join(" ");
  return <svg width={w} height={h} style={{ display: "block" }}><polyline points={d} fill="none" stroke={c} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

// 영역 채움 미니 스파크(히어로용) — 그라디언트 + 라인 + 끝점
export function AreaSpark({ pts, c, w = 130, h = 46 }) {
  const max = Math.max(...pts), min = Math.min(...pts), rng = max - min || 1, pad = 4;
  const X = (i) => (i / (pts.length - 1)) * w;
  const Y = (p) => h - pad - ((p - min) / rng) * (h - pad * 2);
  const line = pts.map((p, i) => `${X(i)},${Y(p)}`).join(" ");
  const id = `as${Math.round(min)}${pts.length}`;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ display: "block", overflow: "visible" }}>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity="0.18" /><stop offset="100%" stopColor={c} stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,${h} ${line} ${w},${h}`} fill={`url(#${id})`} />
      <polyline points={line} fill="none" stroke={c} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={X(pts.length - 1)} cy={Y(pts[pts.length - 1])} r="3.4" fill={T.panel} stroke={c} strokeWidth="2.2" />
    </svg>
  );
}

// scroll = 가로 스크롤(항목이 많아 넘칠 수밖에 없는 경우)
// even   = 남는 폭을 똑같이 나눠 갖는다. 항목이 적고 고정일 때 쓴다.
//          이게 필요한 이유: 이 앱은 폰(360px)이 기준인데 카테고리 칩을 내용폭대로 두면
//          다섯 개가 안 들어가 마지막 '화훼'가 잘렸다. 폭을 나눠 가지면 어떤 화면폭에서도
//          잘리지 않는다 — 폰마다 폭을 재서 맞추는 것보다 이 편이 안전하다.
// labels = 값과 다른 표기를 쓸 때(값은 '과채류', 칩엔 '과채').
export function Chips({ items, value, onChange, scroll, even, dots, labels }) {
  return (
    <div style={{ display: "flex", gap: 7, overflowX: scroll && !even ? "auto" : "visible", padding: scroll && !even ? "0 20px 2px 0" : 0, scrollbarWidth: "none" }}>
      {items.map((it) => {
        const on = it === value;
        const dot = dots?.[it]; // 카테고리 악센트 점(있을 때만). 선택 시 초록 배경 위라 흰 점으로.
        // 세로 패딩 10px → 높이 ~38px. 7px일 땐 31px로 iOS 44pt·안드로이드 48dp 권장에
        // 한참 못 미쳤다 — 장갑 끼고 야외에서 쓰는 사용자가 있는 앱이다.
        return (
          <button key={it} type="button" onClick={() => onChange(it)} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: 12.5, fontWeight: 700, padding: even ? "10px 6px" : "10px 14px", borderRadius: 999, whiteSpace: "nowrap", background: on ? T.green : T.chip, color: on ? "#fff" : T.ink2, flex: even ? "1 1 0" : "0 0 auto", minWidth: 0, overflow: "hidden" }}>
            {dot && <span style={{ width: 7, height: 7, borderRadius: 999, background: on ? "rgba(255,255,255,.9)" : dot, flexShrink: 0 }} />}
            {labels?.[it] ?? it}
          </button>
        );
      })}
    </div>
  );
}

export function CropIcon({ dir, s = 40, photo }) {
  if (photo) {
    return (
      <div style={{ width: s, height: s, borderRadius: s * 0.3, overflow: "hidden", flexShrink: 0, background: "#fff", border: `1px solid ${T.line}` }}>
        {/* lazy: 목록은 41행이라 화면 밖 이미지까지 즉시 받을 이유가 없다.
            사진은 128px WebP 썸네일(장당 ~3KB, server/build-crop-thumbs.js) —
            원본(1448px·1.5MB)을 그대로 서빙하면 목록 한 번에 67MB였다. */}
        <img src={photo} alt="" loading="lazy" decoding="async" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
      </div>
    );
  }
  return (
    <div style={{ width: s, height: s, borderRadius: s * 0.3, background: dir === "up" ? T.upBg : T.downBg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      <Icon n="sprout" s={s * 0.5} c={dir === "up" ? T.up : T.down} />
    </div>
  );
}

// hex → rgba
function rgba(hex, a) {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

// ── ECharts 라인 차트: 올해(라인+영역) + 평년(점선) + 툴팁 스크럽 ────────
export function Chart({ data, c, h = 190 }) {
  const ref = useRef(null);
  const chartRef = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const chart = echarts.init(ref.current, null, { renderer: "svg", width: ref.current.clientWidth, height: h });
    chartRef.current = chart;
    const { cur, py, labels } = data;
    const series = [{
      name: "올해", type: "line", data: cur, smooth: 0.32, showSymbol: false, symbol: "circle", symbolSize: 10,
      lineStyle: { width: 2.6, color: c }, itemStyle: { color: T.panel, borderColor: c, borderWidth: 2.6 },
      areaStyle: { color: { type: "linear", x: 0, y: 0, x2: 0, y2: 1, colorStops: [{ offset: 0, color: rgba(c, 0.16) }, { offset: 1, color: rgba(c, 0) }] } },
      emphasis: { focus: "none", scale: false }, z: 3,
      markPoint: { silent: true, symbol: "circle", symbolSize: 11, data: [{ coord: [labels.length - 1, cur[cur.length - 1]] }], itemStyle: { color: T.panel, borderColor: c, borderWidth: 2.6 } },
    }];
    if (py) series.push({ name: "평년", type: "line", data: py, smooth: 0.32, showSymbol: false, lineStyle: { width: 1.6, color: T.ink3, type: "dashed", opacity: 0.8 }, z: 2 });
    chart.setOption({
      animationDuration: 300,
      grid: { left: 2, right: 2, top: 12, bottom: 20 },
      xAxis: { type: "category", data: labels, boundaryGap: false, axisLine: { show: false }, axisTick: { show: false }, axisLabel: { color: T.ink3, fontSize: 12, fontFamily: "Roboto Mono", interval: Math.max(0, Math.ceil(labels.length / 4) - 1), hideOverlap: true }, axisPointer: { label: { show: false } } },
      yAxis: { type: "value", show: false, scale: true, min: (v) => v.min - (v.max - v.min) * 0.18, max: (v) => v.max + (v.max - v.min) * 0.18 },
      tooltip: {
        trigger: "axis", padding: [6, 10], backgroundColor: T.tip, borderWidth: 0,
        extraCssText: "border-radius:9px;box-shadow:0 4px 14px rgba(20,45,32,.25)",
        axisPointer: { type: "line", lineStyle: { color: c, type: "dashed", width: 1, opacity: 0.5 } },
        formatter: (ps) => {
          const p0 = ps[0];
          const yr = `<div style="font-family:'Roboto Mono';font-size:12.5px;font-weight:700;color:#fff">${won(p0.value)}원</div>`;
          const pn = ps[1] ? `<div style="font-size:12px;color:#B9C2BB;margin-top:1px">평년 ${won(ps[1].value)}원</div>` : "";
          return `<div style="font-size:12px;color:#B9C2BB">${p0.axisValue}</div>${yr}${pn}`;
        },
      },
      series,
    });
    const ro = new ResizeObserver(() => chart.resize({ width: ref.current.clientWidth, height: h }));
    ro.observe(ref.current);
    return () => { ro.disconnect(); chart.dispose(); };
  }, [data, c, h]);
  return <div ref={ref} style={{ width: "100%", height: h }} />;
}

// ── HTS 캔들차트 (TradingView Lightweight Charts v5) ─────────────────────
// bars: [{time, open?, high?, low?, close}] — time은 'YYYY-MM-DD'.
// OHLC가 없으면(장기 종가만) 자동으로 면적 라인으로 그린다. MA는 종가 SMA.
// 이동평균: 단기(5)·기준선(20)만. 셋째 선은 60일선 대신 평년선(normalLine)을 겹쳐 그린다.
export const MA_DEF = [[5, "#12B886"], [20, "#E23B32"]];
export const NORMAL_COLOR = "#C6871E"; // 평년선(최근 5개년 동기 평균)
function smaSeries(bars, n) {
  const out = [];
  for (let i = n - 1; i < bars.length; i += 1) { let s = 0; for (let j = 0; j < n; j += 1) s += bars[i - j].close; out.push({ time: bars[i].time, value: Math.round(s / n) }); }
  return out;
}
// 차트 시간값(intraday=unix초 | 일봉이후='YYYY-MM-DD' | lightweight의 BusinessDay{year,month,day})을 통일 파싱.
function ymd(t) {
  if (typeof t === "number") { const d = new Date(t * 1000); return { intraday: true, h: d.getUTCHours(), min: d.getUTCMinutes() }; }
  if (t && typeof t === "object") return { y: t.year, m: t.month, d: t.day };
  const [y, m, d] = String(t).split("-").map(Number); return { y, m, d };
}
// 크로스헤어/레전드용 날짜 라벨 — 봉 단위에 맞춰 가독성 있게.
function fmtCross(t, unit) {
  const o = ymd(t); if (o.intraday) return `${String(o.h).padStart(2, "0")}:${String(o.min).padStart(2, "0")}`;
  const mm = String(o.m).padStart(2, "0"), dd = String(o.d).padStart(2, "0");
  if (unit === "month") return `${o.y}.${mm}`;
  if (unit === "quarter") return `${o.y} ${Math.floor((o.m - 1) / 3) + 1}분기`;
  if (unit === "half") return `${o.y} ${o.m <= 6 ? "상" : "하"}반기`;
  if (unit === "year") return `${o.y}년`;
  return `${o.y}.${mm}.${dd}`;
}
// x축 눈금용 짧은 라벨.
function fmtTick(t, unit) {
  const o = ymd(t); if (o.intraday) return `${String(o.h).padStart(2, "0")}:${String(o.min).padStart(2, "0")}`;
  const mm = String(o.m).padStart(2, "0");
  if (unit === "year") return `${o.y}`;
  if (unit === "month" || unit === "quarter" || unit === "half") return `${String(o.y).slice(2)}.${mm}`;
  return `${mm}.${String(o.d).padStart(2, "0")}`;
}
// 몸통 시작값(= 직전 칸 평균)의 레전드 라벨. 봉 단위마다 "직전"이 뜻하는 기간이 다르다.
const PREV_LABEL = { week: "전주 평균", month: "전월 평균", quarter: "전분기 평균", half: "직전 반년 평균", year: "전년 평균" };
// bars에는 전 기간이 들어오고, visibleBars(마지막 N칸)만 처음 화면에 잡는다.
// 이동평균은 창 밖 과거로 계산돼야 창 첫 봉부터 그려지고, 줌아웃하면 그 과거가 따라 나온다.
// 레전드 2줄이 들어가는 고정 높이. 차트 위에 겹쳐 띄우면(absolute) 봉이 높을 때 값과 부딪힌다.
const LEGEND_H = 36;
// #RRGGBB → rgba(). 거래량 막대를 반투명으로 깔 때만 쓴다(팔레트가 라이트/다크로 갈리므로 상수로 못 박지 못한다).
const fade = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
export function HtsChart({ bars, visibleBars = 0, chartType = "candle", maOn, normalLine = null, timeUnit = null, height = 320, volume = false }) {
  const ref = useRef(null);
  const legendRef = useRef(null);
  const chartH = Math.max(80, height - LEGEND_H); // height는 레전드 포함 총 높이
  useEffect(() => {
    if (!ref.current || !bars || bars.length < 2) return undefined;
    const chart = createChart(ref.current, {
      width: ref.current.clientWidth || 360, height: chartH, autoSize: false,
      layout: { background: { color: "transparent" }, textColor: T.ink2, fontFamily: '"Pretendard GOV Variable","Pretendard GOV",-apple-system,sans-serif', fontSize: 12, attributionLogo: false },
      grid: { vertLines: { color: T.line2 }, horzLines: { color: T.line2 } },
      // 위 여백은 '최고 N원' 마커가 봉 위에 얹힐 자리만 남기면 된다(레전드는 차트 밖으로 뺐다).
      rightPriceScale: { borderColor: T.line, scaleMargins: { top: 0.1, bottom: 0.08 } },
      timeScale: { borderColor: T.line, timeVisible: false, secondsVisible: false, rightOffset: 3, minBarSpacing: 3, tickMarkFormatter: (t) => fmtTick(t, timeUnit) },
      crosshair: { mode: CrosshairMode.Normal, vertLine: { color: "#B0B8C1", style: LineStyle.Dashed, labelBackgroundColor: T.tip }, horzLine: { color: "#B0B8C1", style: LineStyle.Dashed, labelBackgroundColor: T.tip } },
      localization: { locale: "ko-KR", priceFormatter: (v) => Math.round(v).toLocaleString("ko-KR"), timeFormatter: (t) => fmtCross(t, timeUnit) },
    });
    const hasOHLC = bars[0].open != null;
    const useCandle = chartType === "candle" && hasOHLC;
    // 봉 색은 전 봉 종가 대비로 직접 칠한다(candle-color.js). 시리즈 기본 up/downColor는
    // '같은 봉 시가 대비'라 경매 데이터에선 헤더의 전일대비와 어긋난다.
    const dirs = candleDirs(bars);
    const dirColor = (d) => (d === "up" ? T.up : d === "down" ? T.down : T.ink3);
    // 거래량 히스토그램(오버레이) — "이 봉을 믿어도 되나"를 답하는 막대. 예측 지표가 아니다.
    // priceScaleId:""로 가격 눈금과 분리된 숨은 축을 써서 원/상자 축을 오염시키지 않고 밑 18%만 차지한다.
    // 가격 쪽 scaleMargins는 안 건드린다 — 높이를 아끼려고 오버레이를 고른 것이라, 여백을 늘려
    // 겹침을 없애면 별도 패널과 같은 비용을 치른다. 낮은 봉과 겹치는 건 정상이고 알파로 봉을 위로 읽힌다.
    // 봉보다 **먼저** 만든다 — 나중에 만든 시리즈가 위에 그려지므로 막대가 봉 뒤로 간다.
    if (volume) {
      const { show, data } = volumeSeries(bars, dirs);
      if (show) {
        const vs = chart.addSeries(HistogramSeries, { priceScaleId: "", priceFormat: { type: "volume" }, priceLineVisible: false, lastValueVisible: false });
        vs.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
        // value 없는 항목은 빈칸(whitespace)으로 그대로 넘긴다 — 0으로 채우면 '0kg에 거래됨'으로 읽힌다.
        vs.setData(data.map((d) => (d.value == null ? { time: d.time } : { time: d.time, value: d.value, color: fade(dirColor(d.dir), 0.45) })));
      }
    }
    let series;
    if (useCandle) {
      series = chart.addSeries(CandlestickSeries, { priceLineVisible: false });
      series.setData(bars.map((b, i) => {
        const c = dirColor(dirs[i]);
        return { time: b.time, open: b.open, high: b.high, low: b.low, close: b.close, color: c, borderColor: c, wickColor: c };
      }));
    } else {
      series = chart.addSeries(AreaSeries, { lineColor: T.green, lineWidth: 2, topColor: "rgba(28,91,62,.18)", bottomColor: "rgba(28,91,62,0)", priceLineVisible: false });
      series.setData(bars.map((b) => ({ time: b.time, value: b.close })));
    }
    // 이동평균선(종가 SMA) — 봉 수가 충분한 것만
    MA_DEF.forEach(([n, c]) => { if (maOn && maOn[n] && bars.length > n) { const s = chart.addSeries(LineSeries, { color: c, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); s.setData(smaSeries(bars, n)); } });
    // 평년선(최근 5개년 동기 평균) — MA처럼 겹쳐 점선으로. "지금이 평년 대비 비싼가/싼가"를 한눈에.
    if (maOn?.normal && normalLine?.length >= 2) { const ns = chart.addSeries(LineSeries, { color: NORMAL_COLOR, lineWidth: 2, lineStyle: LineStyle.Dashed, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); ns.setData(normalLine); }
    // 최고/최저 마커 + 현재가 라인. 마커는 '보이는 창' 안에서 찾는다 —
    // 전 기간에서 찾으면 화면 밖 5년 전 봉을 가리켜 안 보인다.
    const hv = (b) => (b.high ?? b.close), lv = (b) => (b.low ?? b.close);
    const winStart = visibleBars > 0 ? Math.max(0, bars.length - visibleBars) : 0;
    let hi = winStart, lo = winStart;
    for (let i = winStart; i < bars.length; i += 1) { if (hv(bars[i]) > hv(bars[hi])) hi = i; if (lv(bars[i]) < lv(bars[lo])) lo = i; }
    createSeriesMarkers(series, [
      { time: bars[hi].time, position: "aboveBar", color: T.up, shape: "arrowDown", text: `최고 ${won(hv(bars[hi]))}` },
      { time: bars[lo].time, position: "belowBar", color: T.down, shape: "arrowUp", text: `최저 ${won(lv(bars[lo]))}` },
    ].sort((a, b) => (a.time < b.time ? -1 : 1)));
    // 현재가 라인도 마지막 봉과 같은 방향색으로(빨강 고정이면 파란 봉 위에 빨간 선이 얹혀 읽기 어긋난다)
    series.createPriceLine({ price: bars.at(-1).close, color: dirColor(dirs.at(-1)), lineWidth: 1, lineStyle: LineStyle.Dashed, axisLabelVisible: true, title: "" });
    // 크로스헤어(터치) 레전드: 손을 대면 그 칸의 평균/최고/최저·직전 평균·거래량을 상단에 표시. 안 대면 최신 봉.
    // 라벨은 농민 말로 — '시/종'은 경매장에 없는 개념(→ candle-bars.js 참고)이라 쓰지 않는다.
    const cell = (label, value, color) => `<span style="color:${T.ink3}">${label}</span>&nbsp;<span style="color:${color};font-weight:800">${value}</span>`;
    const fmtVol = (v) => (v == null ? "" : v >= 1000 ? `${(v / 1000).toFixed(1)}t` : `${Math.round(v).toLocaleString("ko-KR")}kg`);
    const prevLabel = PREV_LABEL[timeUnit] || "전일 평균";
    const renderLegend = (i) => {
      const b = bars[i];
      if (!legendRef.current || !b) return;
      const datePrefix = `<span style="color:${T.ink};font-weight:800">${fmtCross(b.time, timeUnit)}</span>&nbsp;&nbsp;`;
      if (b.open != null) {
        const line1 = [cell("평균", won(b.close), dirColor(dirs[i])), cell("최고", won(b.high), T.up), cell("최저", won(b.low), T.down)];
        const line2 = [cell(prevLabel, won(b.open), T.ink2)];
        if (b.vol != null) line2.push(cell("거래", fmtVol(b.vol), T.ink2));
        legendRef.current.innerHTML = `${datePrefix + line1.join("&nbsp;&nbsp;")}<br>${line2.join("&nbsp;&nbsp;")}`;
      } else {
        legendRef.current.innerHTML = datePrefix + cell("평균", won(b.close), T.green);
      }
    };
    renderLegend(bars.length - 1);
    chart.subscribeCrosshairMove((param) => {
      renderLegend(param.logical != null && bars[param.logical] ? param.logical : bars.length - 1);
    });
    // 창 잡기: 마지막 visibleBars칸만 보이게. 나머지는 왼쪽에 남아 줌아웃·스크롤로 나온다.
    if (visibleBars > 0 && visibleBars < bars.length) chart.timeScale().setVisibleLogicalRange({ from: bars.length - visibleBars - 0.5, to: bars.length + 1.5 });
    else chart.timeScale().fitContent();
    const ro = new ResizeObserver(() => { if (ref.current) chart.applyOptions({ width: ref.current.clientWidth }); });
    ro.observe(ref.current);
    return () => { ro.disconnect(); chart.remove(); };
  }, [bars, visibleBars, chartType, maOn, normalLine, timeUnit, chartH, volume]);
  return (
    <div style={{ width: "100%", height }}>
      {/* 차트 밖 고정 영역 — 겹치지 않으므로 봉이 아무리 높아도 값이 가려지지 않는다 */}
      <div ref={legendRef} style={{ height: LEGEND_H, padding: "0 2px", fontSize: 12, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: 1.4 }} />
      <div ref={ref} style={{ width: "100%", height: chartH }} />
    </div>
  );
}

export function TabBar({ tab, go }) {
  const t = [["home", "chart", "시세"], ["list", "grid", "품목"], ["market", "scale", "시장비교"], ["watch", "star", "관심"], ["profile", "user", "내정보"]];
  return (
    <div style={{ flexShrink: 0, background: T.panel, borderTop: `1px solid ${T.line}`, paddingBottom: "max(12px, env(safe-area-inset-bottom))", height: "auto", minHeight: 60, display: "flex", alignItems: "flex-start", paddingTop: 9 }}>
      {t.map(([k, ic, l]) => {
        const on = k === tab;
        return (
          <button key={k} type="button" onClick={() => go(k)} style={{ flex: 1, border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", display: "flex", flexDirection: "column", alignItems: "center", gap: 5, paddingBottom: 8 }}>
            <Icon n={ic} s={22} c={on ? T.green : T.ink3} sw={on ? 2.2 : 1.8} />
            <span style={{ fontSize: 12, fontWeight: on ? 700 : 500, color: on ? T.green : T.ink3 }}>{l}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Header({ title, sub, right, onBack, tag }) {
  const themeCtx = useContext(ThemeCtx);
  return (
    <div style={{ padding: "max(8px, env(safe-area-inset-top)) 20px 12px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
      {onBack && <button type="button" onClick={onBack} style={{ border: "none", background: "none", cursor: "pointer", padding: 0, display: "flex" }}><Icon n="chevL" s={24} c={T.ink} /></button>}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
          <div style={{ fontSize: onBack ? 16 : 23, fontWeight: 800, letterSpacing: "-.03em" }}>{title}</div>
          {tag}
        </div>
        {sub && <div style={{ fontSize: 12, color: T.ink3, marginTop: 2, display: "flex", alignItems: "center", gap: 5 }}>{sub}</div>}
      </div>
      {right}
      {!onBack && themeCtx && <ThemeToggle />}
    </div>
  );
}

// 다크모드 토글 — 탭 루트 헤더 오른쪽 끝(홈은 커스텀 헤더라 직접 배치).
export function ThemeToggle() {
  const themeCtx = useContext(ThemeCtx);
  if (!themeCtx) return null;
  return (
    <button type="button" onClick={themeCtx.toggle} aria-label="다크모드 전환" style={{ border: "none", background: "none", cursor: "pointer", padding: 4, display: "flex" }}>
      <Icon n={themeCtx.theme === "dark" ? "sun" : "moon"} s={22} c={T.ink2} />
    </button>
  );
}

// 실데이터/예시 배지
// 예외만 표시한다. 41품목 중 38개가 실데이터라 '실데이터' 배지는 거의 모든 행에 붙어
// 아무것도 구분하지 못했다(=배경). 표시할 값어치가 있는 건 목업인 쪽이다 —
// 무·건고추(실데이터 소스 없음)와 신선도 7일 초과로 강등된 품목.
// live 모드는 남겨둔다: 실데이터가 소수가 되는 화면이 생기면 다시 뒤집으면 된다.
export function Tag({ live }) {
  return <span style={{ fontSize: 12, fontWeight: 800, padding: "2px 7px", borderRadius: 6, background: live ? T.upBg : T.green050, color: live ? T.up : T.green }}>{live ? "실데이터" : "예시"}</span>;
}
