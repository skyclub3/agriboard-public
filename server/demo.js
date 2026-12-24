/* ── 데모 시연 빌드 런처 ─────────────────────────────────────────────────
   발표용: 노트북 브라우저에서 오프라인·결정적으로 전체 앱 흐름을 시연한다.
   실행: npm run demo            (스냅샷 board2 기준일로 "오늘" 자동 고정)
        npm run demo -- 2026-07-21   (날짜 직접 지정)

   핵심: VITE_DEMO_TODAY 로 "오늘"을 스냅샷 기준일에 고정 → 신선도 7일 강등이
   발표일에 걸려 전 품목이 "예시"로 떨어지는 것을 막는다. 이 환경변수는 데모
   빌드에만 구워지고, 일반 ait build/deploy 엔 들어가지 않아 프로덕션 무영향.
   VITE_API_BASE·VITE_DATA_BASE 를 지워 번들 내 /data 스냅샷만 쓴다(완전 오프라인). */
import { spawnSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// vite v6 는 exports 로 bin 을 감춰 require.resolve 가 막힌다 → 실제 파일 경로 직접 사용
const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");

// 데모 "오늘" = 인자 우선, 없으면 스냅샷 board2 기준일(재덤프하면 자동으로 최신 따라감)
let demoDate = process.argv[2];
if (!demoDate) {
  try {
    const b = JSON.parse(fs.readFileSync(path.join(ROOT, "public/data/board2.json"), "utf8"));
    demoDate = b.asOf;
  } catch { /* 스냅샷 없음 */ }
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(demoDate || "")) {
  console.error("데모 기준일을 못 찾음 — 먼저 npm run dump:static 하거나 날짜를 주세요:\n  npm run demo -- 2026-07-21");
  process.exit(1);
}

const env = { ...process.env, VITE_DEMO_TODAY: demoDate };
delete env.VITE_API_BASE;   // 라이브 백엔드 미사용 → 번들 /data 스냅샷
delete env.VITE_DATA_BASE;  // 외부 호스트 미사용 → 번들 /data 스냅샷

// 데모 산출물은 별도 preview/ 폴더로 — 앱인토스 ait build 산출물과 섞이지 않게 분리
console.log(`\n▶ 데모 빌드 — "오늘"=${demoDate} 고정 · 오프라인 스냅샷(/data) → preview/\n`);
const build = spawnSync(process.execPath, [viteBin, "build", "--outDir", "preview", "--emptyOutDir"], { cwd: ROOT, env, stdio: "inherit" });
if (build.status !== 0) process.exit(build.status || 1);

// 서빙은 순수 Node 서버(server/serve.js)로 — vite preview 대신. 옮긴 PC(node_modules·vite 없이)와 동일하게 동작.
const serve = spawn(process.execPath, [path.join(ROOT, "server", "serve.js")], { cwd: ROOT, stdio: "inherit" });
serve.on("exit", (c) => process.exit(c || 0));
