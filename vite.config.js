import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// DEMO_SINGLEFILE=1 → 단일 HTML 데모(preview.html 방식): 상대경로(base "./")로 file:// 에서 열리게 하고,
// 모든 청크·동적 import를 JS 한 덩어리로 합쳐(inlineDynamicImports) 이후 인라인 가능하게 한다.
// (프로덕션 ait build 경로는 이 플래그 없이 그대로.)
const SINGLE = process.env.DEMO_SINGLEFILE === "1";

export default defineConfig({
  plugins: [react()],
  base: SINGLE ? "./" : "/",
  build: SINGLE ? { rollupOptions: { output: { inlineDynamicImports: true } } } : {},
  // 의존성 스캔은 실제 앱 진입점만. 안 그러면 Vite가 프로젝트 내 모든 .html을 크롤링 →
  // demo-html/preview.html(데이터·폰트 인라인 22MB+)을 파싱하다 heap 폭주로 dev 서버가 멈춘다.
  optimizeDeps: { entries: ["index.html"] },
  server: {
    // ⚠️ 워처에서 데이터 캐시를 제외한다. `.cache/`는 수집 백필로 파일이 수십만 개(2026-07 기준 ~47만)라,
    // 기본 워처가 전부 감시하려다 네이티브(파일감시) 메모리·CPU 폭주로 dev 서버가 통째로 멈춘다(빈 화면).
    // public/data 스냅샷도 소스가 아니므로 함께 제외.
    watch: { ignored: ["**/.cache/**", "**/public/data/**", "**/agriboard-data/**"] },
    proxy: {
      "/api": "http://127.0.0.1:8787",
    },
  },
});
