/* ── 원예작물 시세 MTS — 앱 셸 (앱인토스 미니앱) ─────────────────────────
   딥그린 MTS 프로토타입 이식. 하단 5탭 + 스택 push(상세/시장비교/출하타이밍).
   push 화면에서는 탭바 숨김. 청양고추만 실데이터, 그 외 대표 예시.          */
import { useEffect, useMemo, useRef, useState } from "react";
import { DEMO_CROPS, T, applyTheme } from "./mts/data.js";
import { TabBar, ThemeCtx } from "./mts/ui.jsx";
import { Splash } from "./mts/splash-view.jsx"; // 디자인만 갈아끼우기 쉽게 분리
import { Detail, Home, List, Market, Profile, Watch } from "./mts/screens.jsx";
import { useBoard, useCheongyang, useCropLive, useFlowers } from "./mts/useLive.js";
import { splashPhase, splashProgress } from "./mts/splash.js";
import "./App.css";

// 시연본(demo:html)은 데이터가 window.__SNAPSHOT__에 인라인이라 로딩이 0 → 진입 화면이 불필요.
const NO_SPLASH = Boolean(import.meta.env?.VITE_NO_SPLASH);
// 반대로 시연에서 캐릭터 로딩화면을 '보여주고 싶을' 때 — 인라인 데이터는 150ms 안에
// ready가 돼 진입 화면이 영영 안 뜨므로, 조기 생략만 끈다(splash.js force 참고).
const FORCE_SPLASH = Boolean(import.meta.env?.VITE_FORCE_SPLASH);

// DEMO unit("10kg","8kg망")에서 상자 kg 추출. kg 없는 단위(개/속 등)는 null.
function boxKgOf(unit) { const m = String(unit || "").match(/([\d.]+)\s*kg/i); return m ? Number(m[1]) : null; }

const Q = new URLSearchParams(typeof location === "undefined" ? "" : location.search);
const Q_TAB = ["home", "list", "market", "watch", "profile"].includes(Q.get("tab")) ? Q.get("tab") : "home";
const Q_STACK = Q.get("detail") ? [{ page: "detail", crop: Q.get("detail") }] : [];

export default function App() {
  // 다크모드: 기본 라이트, 선택은 localStorage. 렌더 전에 T를 제자리 교체(멱등)해
  // 자식들이 인라인 스타일로 새 팔레트를 읽는다. 차트는 화면 key에 theme을 붙여 재생성.
  const [theme, setTheme] = useState(() => {
    try { return localStorage.getItem("hort_theme") === "dark" ? "dark" : "light"; } catch { return "light"; }
  });
  applyTheme(theme);
  const toggleTheme = () => {
    const next = theme === "light" ? "dark" : "light";
    try { localStorage.setItem("hort_theme", next); } catch { /* ignore */ }
    setTheme(next);
  };

  const [tab, setTab] = useState(Q_TAB);
  const [stack, setStack] = useState(Q_STACK);
  const [marketCrop, setMarketCrop] = useState("cheongyang");
  const { crop: live, state: liveState } = useCheongyang();
  const { board, error: boardError, loading: boardLoading } = useBoard();
  const { board: flowerBoard, loading: flowerLoading } = useFlowers();
  const dataError = liveState === "error" || boardError; // 침묵 실패 금지 — 홈 배너로 노출

  // aT 가락시장 낙찰가(실 도매가·전일대비)를 예시 품목 위에 덮어쓴다.
  // 단, 마지막 거래일이 오래되면(realPrice=false) 리스트는 예시 목업으로 되돌린다
  // — 오래된 값을 실데이터처럼 보이지 않게. staleDays는 상세의 "N일 전" 표기용으로만 남긴다.
  const crops = useMemo(() => {
    const merged = DEMO_CROPS.map((c) => {
      // 화훼(장미·국화)는 원/속 별개 소스. boxKg 환산 없이 원/속 그대로.
      const f = flowerBoard[c.id];
      if (f) {
        if (!f.realPrice) return { ...c, staleDays: f.staleDays, asOf: f.asOf }; // 강등: 예시 유지
        // dy(평년 대비)는 서버 값으로 **반드시 덮는다**. `?? null`이 핵심이다 — 서버가 평년을
        // 못 만들면(과거 2개년 미만) 자리를 비워야 하는데, 안 덮으면 DEMO_CROPS의 목업
        // dy(장미 −4.0·국화 +8.5)가 살아남아 실데이터 행에 가짜 평년이 붙는다.
        // 청과는 `...b`가 dy까지 통째로 덮어 이 구멍이 없었다.
        return { ...c, real: true, realPrice: true, price: f.pricePerBunch, unit: "속",
          packagePrice: f.pricePerBunch, packageUnit: "속", pricePerKg: f.pricePerBunch,
          d1: f.d1, dir: f.dir, d7: f.d7, dirWeek: f.dirWeek,
          dy: f.dy ?? null, normalPrice: f.normalPrice ?? null, normalYears: f.normalYears ?? null,
          asOf: f.asOf, staleDays: f.staleDays, marketName: f.marketName, priceSource: f.priceSource };
      }
      const b = board[c.id];
      if (!b) return c;
      if (!b.realPrice) return { ...c, staleDays: b.staleDays, asOf: b.asOf }; // 강등: 예시 유지
      const kg = boxKgOf(c.unit);
      const price = kg ? Math.round(b.pricePerKg * kg) : b.pricePerKg;
      const unit = kg ? c.unit : "kg";
      // 도매 포장가도 심어둔다 — 상세 화면 enrich(useCropLive)가 price/unit 을 원/kg 로 덮어써도
      // packagePrice/packageUnit 은 살아남아 헤더가 목록과 같은 도매단위(원/상자)로 표시된다.
      return { ...c, ...b, price, unit, packagePrice: kg ? price : null, packageUnit: kg ? unit : null };
    });
    return live ? [live, ...merged] : merged;
  }, [live, board, flowerBoard]);
  const byId = (id) => crops.find((c) => c.id === id) || crops[0];

  // 현재 상세/시장비교로 열린 품목의 aT 실데이터(30일 차트·시장별·등급별)를 로드
  const top = stack[stack.length - 1];
  const activeId = top?.crop ?? (tab === "market" ? marketCrop : null);
  const { patch: cropLive, loading: liveLoading } = useCropLive(activeId);
  const enrich = (crop) => (cropLive && crop && crop.id === activeId ? { ...crop, ...cropLive } : crop);

  const [watch, setWatch] = useState(() => {
    try { return new Set(JSON.parse(localStorage.getItem("hort_watch") || '["cheongyang","daepa"]')); }
    catch { return new Set(["cheongyang", "daepa"]); }
  });
  useEffect(() => { try { localStorage.setItem("hort_watch", JSON.stringify([...watch])); } catch { /* ignore */ } }, [watch]);
  const toggleWatch = (id) => setWatch((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const nav = {
    push: (page, crop) => setStack((s) => [...s, { page, crop }]),
    pop: () => setStack((s) => s.slice(0, -1)),
    go: (t) => { setStack([]); setTab(t); },
  };
  const goTab = (t) => { setStack([]); setTab(t); };

  const scrollRef = useRef(null);
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = 0; }, [tab, stack.length]);

  // 안드로이드 물리 뒤로가기: 스택 pop → 홈 탭 복귀 → (둘 다 아니면 미구독 → 토스 기본 동작=미니앱 닫기).
  // 홈 루트에서는 구독하지 않아야 기본 닫기가 살아 있다. 브라우저 dev엔 브릿지가 없어 조용히 무시.
  const atRoot = stack.length === 0 && tab === "home";
  const stackLenRef = useRef(0);
  stackLenRef.current = stack.length;
  useEffect(() => {
    if (atRoot) return undefined;
    let cancelled = false, unsub = null;
    import("@apps-in-toss/web-framework")
      .then(({ graniteEvent }) => {
        if (cancelled) return;
        try {
          unsub = graniteEvent.addEventListener("backEvent", {
            onEvent: () => { if (stackLenRef.current) setStack((s) => s.slice(0, -1)); else setTab("home"); },
            onError: () => { /* 런타임 아님 — 기본 동작 유지 */ },
          });
        } catch { /* 브릿지 없음(브라우저) */ }
      })
      .catch(() => {});
    return () => { cancelled = true; if (unsub) try { unsub(); } catch { /* ignore */ } };
  }, [atRoot]);

  // 진입 화면 — 판정은 splash.js(순수·테스트됨), 여기선 시계만 돌린다.
  // 50ms 간격은 임계값(150ms 등장 / 4000ms 최소 유지)에 충분하고, 진행률 바가 끊겨
  // 보이지 않을 만큼 촘촘하다. 진입 화면이 걷히면 타이머도 멈춘다.
  const [phase, setPhase] = useState(NO_SPLASH ? "done" : "hidden");
  const [splashT, setSplashT] = useState(0); // 진행률·포즈가 이 시계를 읽는다(진입 화면 동안만 돈다)
  const t0Ref = useRef(null);
  const shownAtRef = useRef(null);
  useEffect(() => {
    if (phase === "done") return undefined;
    if (t0Ref.current == null) t0Ref.current = Date.now();
    const id = setInterval(() => {
      const t = Date.now() - t0Ref.current;
      const next = splashPhase({ ready: !boardLoading, t, shownAt: shownAtRef.current, force: FORCE_SPLASH });
      if (next === "showing" && shownAtRef.current == null) shownAtRef.current = t;
      setPhase((prev) => (prev === next ? prev : next));
      setSplashT(t);
    }, 50);
    return () => clearInterval(id);
  }, [boardLoading, phase]);

  // 진입 화면 진행률 — '진입까지 남은 시간'이다(splash.js splashProgress 참고).
  // 데이터가 4초보다 늦으면 92%에서 멎는다. 지어낸 숫자가 아니다.
  const splashProg = splashProgress({ ready: !boardLoading, t: splashT, shownAt: shownAtRef.current });

  // 체크리스트 단계 — 시계와 '실제로 도착한 데이터' 중 **느린 쪽**을 쓴다.
  //   0 도매시장 시세 받는 중 : board2(전 품목 대표가) 대기 — 진입 화면이 기다리는 바로 그것
  //   1 품목별로 정리하는 중   : board2 도착 → crops 병합 끝, 나머지 소스 대기
  //   2 내 관심 작물 맞추는 중 : 청양(useCheongyang)·화훼(useFlowers)까지 도착
  // 시계만 쓰면 아직 안 온 데이터에 ✓를 찍고, 실제 신호만 쓰면 대개 첫 틱에 2로 뛰어
  // 캐릭터가 4초를 마지막 포즈로 버틴다. 둘 중 느린 쪽이 둘 다 해결한다.
  //
  // 화면이 걷히는 조건은 여전히 board2 하나다(splash.js). 나머지 둘을 기다리게 만들면
  // 그 fetch가 멎을 때 진입 화면에 갇힌다 — 최소 노출 4초 안에 대개 같이 끝난다.
  const realStage = boardLoading ? 0 : (liveState !== "loading" && !flowerLoading) ? 2 : 1;
  const clockStage = splashProg >= 70 ? 2 : splashProg >= 34 ? 1 : 0;
  const splashStage = Math.min(realStage, clockStage);

  let screen;
  if (top) {
    if (top.page === "detail") screen = <Detail nav={nav} crop={enrich(byId(top.crop))} crops={crops} watch={watch} toggleWatch={toggleWatch} liveLoading={liveLoading} />;
    else if (top.page === "market") screen = <Market nav={nav} crop={enrich(byId(top.crop))} setCrop={setMarketCrop} crops={crops} />;
  } else if (tab === "home") screen = <Home nav={nav} crops={crops} dataError={dataError} />;
  else if (tab === "list") screen = <List nav={nav} crops={crops} />;
  else if (tab === "market") screen = <Market nav={nav} crop={enrich(byId(marketCrop))} setCrop={setMarketCrop} crops={crops} fromTab />;
  else if (tab === "watch") screen = <Watch nav={nav} crops={crops} watch={watch} />;
  else screen = <Profile nav={nav} watch={watch} crops={crops} />;

  const showTab = !top;

  return (
    <ThemeCtx.Provider value={{ theme, toggle: toggleTheme }}>
      <div className="mts-shell" style={{ background: T.page, color: T.ink }}>
        {/* hidden(=진입 화면을 띄우기 전 150ms)엔 화면을 그리지 않는다. 이때 그리면 실데이터가
            아직 없어 홈이 "상승 0개 · 하락 0개"라고 단언하는데, 그건 '불러오는 중'이 아니라
            "오늘 아무 일도 없었다"로 읽힌다(splash.js 참고). 배경만 잠깐 보이는 편이 정직하다. */}
        {phase !== "hidden" && <div key={(top ? top.page + top.crop : tab) + theme} ref={scrollRef} className="mts-screen">{screen}</div>}
        {showTab && phase !== "hidden" && <TabBar tab={tab} go={goTab} />}
        {phase === "showing" && <Splash progress={splashProg} stageIdx={splashStage} />}
      </div>
    </ThemeCtx.Provider>
  );
}
