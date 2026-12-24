/* ── API 게이트웨이 ──────────────────────────────────────────────────────
   프론트의 모든 /api/* 호출은 여기 apiGet()을 거친다. 세 가지 모드:
   1) VITE_API_BASE 설정 → 그 라이브 백엔드로 프록시(나중에 서버 승격 시).
   2) 프로덕션 빌드(PROD) → 정적 스냅샷 JSON(키/서버 0). 데이터 위치는:
        · VITE_DATA_BASE 설정 → 그 외부 정적 호스트(GitHub Pages 등) — 매일 심사 없이 갱신.
        · 미설정 → 번들 내 /data (데이터가 번들에 구워짐 → 갱신 시 재배포·재심사 필요).
   3) 개발(dev) → vite 프록시로 로컬 :8787 Node API.
   반환은 항상 Promise<Response> 라 호출부(r.ok / r.json())가 그대로 동작한다.  */
const API_BASE = import.meta.env.VITE_API_BASE || "";
const STATIC = import.meta.env.PROD && !API_BASE;
const B = import.meta.env.BASE_URL; // 예: "/"
// 데이터 base: 외부 호스트(VITE_DATA_BASE) 우선, 없으면 번들 내 /data. 둘 다 끝 슬래시 제거.
const D = (import.meta.env.VITE_DATA_BASE || `${B.replace(/\/$/, "")}/data`).replace(/\/$/, "");

// 단일 HTML 데모(preview.html 방식) 지원: window.__SNAPSHOT__ 가 있으면 fetch 대신 거기서 읽는다.
// 데이터를 HTML에 인라인해 이 전역으로 주입 → fetch를 아예 안 하므로 file:// 더블클릭·오프라인·
// 확장프로그램(fetch 차단) 환경에서도 안전. __SNAPSHOT__ 없으면(프로덕션·dev) 기존 fetch 그대로.
function snap(url) {
  const S = typeof window !== "undefined" ? window.__SNAPSHOT__ : null;
  if (!S) return fetch(url);
  // 스냅샷 키는 항상 "data/<상대경로>". D 접두(로컬 "./data" 또는 원격 VITE_DATA_BASE)를
  // 떼어 정규화한다 — VITE_DATA_BASE 가 .env 에 있어 D 가 원격 URL 이어도 인라인 데이터를 찾도록.
  const u = String(url);
  const rel = u.startsWith(D) ? u.slice(D.length).replace(/^\//, "") : u.replace(/^\.?\//, "");
  const hit = S["data/" + rel];
  if (hit === undefined) return Promise.resolve(new Response(null, { status: 404 }));
  return Promise.resolve(new Response(JSON.stringify(hit), { status: 200, headers: { "Content-Type": "application/json" } }));
}

// manifest(품목별 최신 거래일) 1회 로드 캐시 — wholesale 당일/전일 파일 구분에 사용
let manifestPromise = null;
function manifest() {
  if (!manifestPromise) {
    manifestPromise = snap(`${D}/manifest.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }
  return manifestPromise;
}

// /api/* → 정적 파일 경로(날짜 파라미터는 "최신"으로 고정되므로 역할만 인코딩)
function staticUrl(pathname, params) {
  if (pathname === "/api/kamis/board") return `${D}/kamis-board.json`;
  if (pathname === "/api/board2") return `${D}/board2.json`;
  if (pathname === "/api/kamis/cheongyang") return `${D}/kamis-cheongyang.json`;
  if (pathname === "/api/kamis/cheongyang/year") return `${D}/kamis-cheongyang-year.json`;
  if (pathname.startsWith("/api/grades/")) return `${D}/grades/${pathname.slice("/api/grades/".length)}.json`;
  if (pathname.startsWith("/api/history/")) return `${D}/history/${pathname.slice("/api/history/".length)}.json`;
  if (pathname.startsWith("/api/markets/") && pathname !== "/api/markets/realtime") return `${D}/markets/${pathname.slice("/api/markets/".length)}.json`;
  if (pathname === "/api/origin/cheongyang") return params.get("latest") === "1" ? `${D}/origin-cheongyang-latest.json` : `${D}/origin-cheongyang.json`;
  if (pathname === "/api/flower/board") return `${D}/flower/board.json`;
  if (pathname.startsWith("/api/flower/")) return `${D}/flower/${pathname.slice("/api/flower/".length)}.json`;
  if (pathname.startsWith("/api/retail/")) return `${D}/retail/${pathname.slice("/api/retail/".length)}.json`; // KAMIS 소매(소비자가 탭)
  return null; // wholesale은 manifest 필요 → 별도 처리
}

const NOT_FOUND = () => Promise.resolve(new Response(null, { status: 404 }));

function staticFetch(p) {
  const u = new URL(p, "http://x");
  const { pathname, searchParams } = u;
  if (pathname.startsWith("/api/wholesale/")) {
    const id = pathname.slice("/api/wholesale/".length);
    const date = searchParams.get("date");
    return manifest().then((m) => {
      const asOf = m?.cropAsOf?.[id];
      const prev = asOf && date && date < asOf; // 기준일보다 과거 요청 = 전일 파일
      return snap(`${D}/wholesale/${id}${prev ? ".prev" : ""}.json`);
    });
  }
  const url = staticUrl(pathname, searchParams);
  return url ? snap(url) : NOT_FOUND();
}

export function apiGet(p) {
  if (API_BASE) return fetch(`${API_BASE}${p}`);
  if (STATIC) return staticFetch(p);
  return fetch(p); // dev: vite 프록시(:8787)
}
