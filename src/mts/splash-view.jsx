// 진입 화면의 '보이는 부분' — 로딩화면 디자인 4a(농촌진흥청 공식 캐릭터 체크리스트형).
//
// 계약: 인자 없이 전체 화면을 덮는 이름 export. 언제 뜨고 걷히는지는 splash.js가 정한다.
//       이 파일엔 타이머·상태가 없다.
//
// 무엇에 반응하나 — 셋 다 선택 인자이고, 아무것도 안 주면 불확정 모드(첫 포즈 + 시머 바,
// 퍼센트 숨김)로 동작한다:
//  · progress(0~100)  splash.js `splashProgress()`가 준 '진입까지 남은 시간'.
//                     데이터가 늦으면 92%에서 멎는다 — 다 됐다고 말해놓고 안 끝나면 안 된다.
//  · stageIdx(0|1|2)  체크리스트 현재 단계. App.jsx가 시계와 실제 도착 신호 중 **느린 쪽**을
//                     골라 넘긴다(시계가 실제 데이터를 앞질러 ✓를 찍지 않게).
//  · done             전부 준비됨. progress가 100에 닿으면 자동으로 같은 상태가 된다.
//
// 스타일 규칙: 인라인 스타일 + T 토큰. @keyframes는 App.css의 sp-* 클래스를 쓴다
// (전부 prefers-reduced-motion: no-preference 안이라 모션 최소화 환경에선 정지 화면).
// 폰 360px 기준, safe-area 고려.
import { T } from "./data.js";
import { POSES } from "./splash-poses.js"; // 캐릭터 4종 data URI(자동 생성, 시연본 fetch 0 유지)

const STAGES = ["도매시장 시세 받는 중", "품목별로 정리하는 중", "내 관심 작물 맞추는 중"];
const LAST_POSE = POSES.length - 1; // 완료 포즈('최고')

export function Splash({ progress = null, stageIdx = null, done = false } = {}) {
  const p = progress == null ? null : Math.max(0, Math.min(100, progress));
  const sIdx = Math.max(0, Math.min(STAGES.length - 1,
    stageIdx ?? (p == null ? 0 : p >= 70 ? 2 : p >= 34 ? 1 : 0)));
  const finished = done || (p != null && p >= 100);
  // 포즈는 항상 체크리스트 단계를 따른다 — 캐릭터와 ✓가 서로 다른 말을 하면 안 된다.
  // (원안은 진행률에서만 골라서, 퍼센트를 안 넘기면 캐릭터가 첫 포즈에 굳었다.)
  const poseIdx = finished ? LAST_POSE : sIdx;
  const statusText = finished ? "준비되었습니다" : STAGES[sIdx];
  const dotState = (i) => (finished || i < sIdx ? "done" : i === sIdx ? "active" : "wait");
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 50, background: T.page, color: T.ink, display: "flex", flexDirection: "column", justifyContent: "center", padding: "max(0px, env(safe-area-inset-top)) 32px max(0px, env(safe-area-inset-bottom))", overflow: "hidden" }}>
      {/* 장식 원 — 로딩화면 팔레트의 민트·코랄 */}
      <div style={{ position: "absolute", width: 280, height: 280, borderRadius: "50%", background: T.deco1, top: -90, left: -70 }} />
      <div style={{ position: "absolute", width: 300, height: 300, borderRadius: "50%", background: T.deco2, bottom: -110, right: -80 }} />
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center" }}>
        {/* 캐릭터 무대 — bob/tilt/squish는 각각 다른 래퍼에(한 요소에 겹치면 transform이 서로 덮는다) */}
        <div className="sp-bob">
          <div className="sp-tilt">
            <div className="sp-squish" style={{ width: 190, height: 150 }}>
              {/* key=poseIdx로 remount — 구간이 바뀔 때만 교체가 깔끔 */}
              <img key={poseIdx} src={POSES[poseIdx]} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }} />
            </div>
          </div>
        </div>
        <div className="sp-shadow" style={{ width: 74, height: 10, borderRadius: "50%", background: "rgba(23,59,44,.14)", marginTop: 2 }} />
        <div style={{ fontSize: 32, fontWeight: 800, letterSpacing: "-0.04em", lineHeight: 1, marginTop: 12 }}>밭값</div>
        <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: "-0.01em", color: T.ink2, marginTop: 6 }}>오늘의 농산물 시세</div>
      </div>
      <div style={{ position: "relative", display: "flex", flexDirection: "column", gap: 14, marginTop: 38 }}>
        {STAGES.map((label, i) => {
          const st = dotState(i);
          return (
            <div key={label} className="sp-rise" style={{ display: "flex", alignItems: "center", gap: 12, opacity: st === "done" ? 0.72 : st === "active" ? 1 : 0.4, animationDelay: `${i * 0.08}s` }}>
              <span style={{ width: 22, height: 22, borderRadius: "50%", flexShrink: 0, border: "1.5px solid rgba(23,59,44,.18)", background: st === "done" ? T.green : st === "active" ? T.green100 : "rgba(23,59,44,.12)", display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontSize: 12, fontWeight: 800 }}>{st === "done" ? "✓" : st === "active" ? "·" : ""}</span>
              <span style={{ fontSize: 14, fontWeight: 600, letterSpacing: "-0.01em", color: T.ink2 }}>{label}</span>
            </div>
          );
        })}
      </div>
      <div style={{ position: "relative", marginTop: 38, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink2 }}>{statusText}</span>
        {p != null && <span style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: "tabular-nums", color: T.ink }}>{Math.round(p)}%</span>}
      </div>
      <div style={{ position: "relative", marginTop: 10, height: 8, borderRadius: 999, background: "rgba(23,59,44,.1)", overflow: "hidden" }}>
        <div style={{ width: p == null ? "100%" : `${p}%`, height: "100%", borderRadius: 999, background: p == null ? T.green100 : T.green, transition: "width .18s linear", position: "relative", overflow: "hidden" }}>
          <div className="sp-shimmer" style={{ position: "absolute", top: 0, bottom: 0, width: "34%", background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,.55), rgba(255,255,255,0))" }} />
        </div>
      </div>
      <div className="sp-breathe" style={{ position: "relative", marginTop: 18, fontSize: 11, fontWeight: 500, color: T.ink3, textAlign: "center" }}>오늘 도매시장 자료를 받아오는 중입니다</div>
    </div>
  );
}
