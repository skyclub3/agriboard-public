/* ── 단일 HTML 데모 빌드 (preview.html 방식) ──────────────────────────────
   demo-html/preview.html 하나를 더블클릭하면 오프라인·서버 없이 동작.
   핵심: 데이터·JS·CSS·폰트를 전부 HTML에 인라인 → fetch를 아예 안 한다.
   덕분에 file:// 더블클릭, 확장프로그램(fetch 차단), 인터넷 없음 전부 무관하게 동작한다.
   (이미지는 preview.html 방식대로 옆 폴더에 둔다: demo-html/crops/ 등)

   실행: npm run demo:html            (스냅샷 board2 기준일로 "오늘" 자동 고정)
        npm run demo:html -- 2026-07-21
        npm run demo:html -- --cheongyang   (청양만 실데이터 → preview-cheongyang.html, 나머진 예시)

   방식:
   - Vite 를 DEMO_SINGLEFILE=1 로 빌드(base "./", 동적 import 인라인 → JS 한 덩어리).
   - 빌드된 CSS·JS 를 인라인, public/data/** 를 window.__SNAPSHOT__ 로 인라인.
   - Pretendard 폰트(server/demo-font.css)가 있으면 CDN 링크를 임베드 @font-face 로 치환. */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const viteBin = path.join(ROOT, "node_modules", "vite", "bin", "vite.js");
const OUT_DIR = path.join(ROOT, "demo-html");        // 최종 산출(사용자 시연.zip과 공존)
const TMP = path.join(ROOT, ".demo-build");          // vite 임시 출력
const DATA_SRC = path.join(ROOT, "public", "data");
const FONT_CSS = path.join(ROOT, "server", "demo-font.css"); // 있으면 폰트 임베드

// --cheongyang: 청양 전용 데모 — 스냅샷을 청양 관련 파일만 남기고 board2도 청양만.
// 나머지 품목은 프론트 병합 규칙(real||realPrice 없음)에 따라 자동으로 '예시' 목업이 된다.
const cliArgs = process.argv.slice(2);
const cheongyangOnly = cliArgs.includes("--cheongyang") || process.env.DEMO_CHEONGYANG_ONLY === "1";

// 데모 "오늘" = 인자 우선, 없으면 스냅샷 board2 기준일
let demoDate = cliArgs.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a));
if (!demoDate) {
  try { demoDate = JSON.parse(fs.readFileSync(path.join(DATA_SRC, "board2.json"), "utf8")).asOf; } catch { /* 없음 */ }
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(demoDate || "")) {
  console.error("기준일을 못 찾음 — 먼저 npm run dump:static 하거나 날짜를 주세요: npm run demo:html -- 2026-07-21");
  process.exit(1);
}

// 1) Vite 단일파일 빌드 → .demo-build/ -------------------------------------
// VITE_FORCE_SPLASH: 인라인 데이터는 즉시 ready라 진입 화면이 영영 안 뜬다 → 시연에선
// 캐릭터 로딩화면을 보여주도록 조기 생략을 끈다(splash.js force · App.jsx FORCE_SPLASH).
const env = { ...process.env, DEMO_SINGLEFILE: "1", VITE_DEMO_TODAY: demoDate, VITE_FORCE_SPLASH: "1" };
delete env.VITE_API_BASE;
delete env.VITE_DATA_BASE;
console.log(`\n▶ 단일 HTML 빌드(preview.html 방식) — "오늘"=${demoDate} 고정\n`);
const r = spawnSync(process.execPath, [viteBin, "build", "--outDir", ".demo-build", "--emptyOutDir"], { cwd: ROOT, env, stdio: "inherit" });
if (r.status !== 0) process.exit(r.status || 1);

// 2) 이미지(preview.html 방식대로 옆 폴더) 복사 — (인라인될 index.html·assets·data 는 제외).
//    fs.cpSync(recursive)는 Node24/Windows에서 크래시(0xC0000409) → copyFileSync 수동 복사.
function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const name of fs.readdirSync(src)) {
    const s = path.join(src, name), d = path.join(dst, name);
    if (fs.statSync(s).isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}
fs.mkdirSync(OUT_DIR, { recursive: true });
for (const name of fs.readdirSync(TMP)) {
  if (name === "index.html" || name === "assets" || name === "data") continue;
  const src = path.join(TMP, name), dst = path.join(OUT_DIR, name);
  fs.rmSync(dst, { recursive: true, force: true });
  if (fs.statSync(src).isDirectory()) copyDir(src, dst);
  else fs.copyFileSync(src, dst);
}

// 3) 빌드된 CSS·JS 읽기 (로컬 ./assets/… 만 — 외부 폰트 CDN 링크는 별도 처리) --------
let html = fs.readFileSync(path.join(TMP, "index.html"), "utf8");
const jsRel = html.match(/<script[^>]*\bsrc="([^"]*\/assets\/[^"]+\.js)"[^>]*><\/script>/i);
const cssRel = html.match(/<link[^>]*\bhref="([^"]*\/assets\/[^"]+\.css)"[^>]*>/i);
if (!jsRel) { console.error("빌드 산출 index.html 에서 JS 를 못 찾음"); process.exit(1); }
const readAsset = (rel) => fs.readFileSync(path.join(TMP, rel.replace(/^\.?\//, "")), "utf8");
const js = readAsset(jsRel[1]).replace(/<\/script>/gi, "<\\/script>"); // 인라인 시 조기종료 방지
const css = cssRel ? readAsset(cssRel[1]) : "";

// 4) public/data/** → window.__SNAPSHOT__ (fetch 없이 데이터 접근) -----------
function walk(dir, base) {
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    const full = path.join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    if (fs.statSync(full).isDirectory()) out.push(...walk(full, rel));
    else if (name.endsWith(".json")) out.push([`data/${rel}`, fs.readFileSync(full, "utf8")]);
  }
  return out;
}
let entries = walk(DATA_SRC, "");
// --cheongyang → 청양 관련 파일만 인라인 + board2를 청양 한 품목으로 축소.
if (cheongyangOnly) {
  const before = entries.length;
  const keep = /^data\/(manifest\.json|board2\.json|kamis-cheongyang[^/]*\.json|origin-cheongyang[^/]*\.json|retail\/cheongyang\.json|(grades|markets|history|wholesale)\/cheongyang(\.prev)?\.json)$/;
  entries = entries.filter(([k]) => keep.test(k)).map(([k, v]) => {
    if (k !== "data/board2.json") return [k, v];
    const b = JSON.parse(v);
    b.items = (b.items || []).filter((it) => it.id === "cheongyang");
    return [k, JSON.stringify(b)];
  });
  console.log(`  청양 전용: ${before}→${entries.length}개 파일 (board2 청양 1품목)`);
}
// DEMO_LITE=1 → 무거운 per-크롭 데이터(등급·시장, 청양 제외) 제외해 파일을 가볍게(브라우저 파싱 안전).
if (process.env.DEMO_LITE === "1") {
  const before = entries.length;
  entries = entries.filter(([k]) => !/^data\/(grades|markets)\//.test(k) || k.includes("cheongyang"));
  console.log(`  LITE 모드: ${before}→${entries.length}개 파일`);
}
let snap = "window.__SNAPSHOT__={" + entries.map(([k, v]) => `${JSON.stringify(k)}:${v}`).join(",") + "};";
snap = snap.replace(/<\//g, "<\\/"); // </script> 조기종료 방지(값은 JSON이라 무해)
console.log(`  인라인 데이터: ${entries.length}개 파일`);

// 5) index.html 재조립 — 치환값은 반드시 함수로($&·$` 등 특수치환 방지) --------
html = html.replace(/<link[^>]*rel="modulepreload"[^>]*>/gi, "");
// 4a) Pretendard CDN 링크 → 임베드 @font-face (있을 때만; 없으면 시스템 한글폰트 폴백)
if (fs.existsSync(FONT_CSS)) {
  const fontCss = fs.readFileSync(FONT_CSS, "utf8");
  html = html.replace(/<link[^>]*pretendard[^>]*>/i, () => `<style>${fontCss}</style>`);
  console.log(`  폰트 임베드: Pretendard (${(fontCss.length / 1048576).toFixed(1)}MB)`);
}
// 4b) 로컬 CSS·JS 인라인
if (cssRel) html = html.replace(cssRel[0], () => `<style>${css}</style>`);
html = html.replace(jsRel[0], () => `<script type="module">${js}</script>`);
// 4c) 스냅샷은 모듈보다 먼저 실행되도록 <head> 직후 classic 스크립트로
html = html.replace(/<head>/i, () => `<head>\n<script>${snap}</script>`);
// 청양 전용은 기존 전 품목 데모(preview.html)를 덮지 않도록 파일을 분리한다.
const outName = cheongyangOnly ? "preview-cheongyang.html" : "preview.html";
fs.writeFileSync(path.join(OUT_DIR, outName), html);

// 임시 정리(이미지는 위 2)에서 이미 복사됨). 큰 힙 상태의 종료 크래시 방지용 best-effort.
try { fs.rmSync(TMP, { recursive: true, force: true }); } catch { /* 무해 */ }

const mb = (fs.statSync(path.join(OUT_DIR, outName)).size / 1048576).toFixed(1);
console.log(`\n✓ 완료 → demo-html/${outName} (${mb}MB) + 이미지 폴더`);
console.log(`   발표 PC로 demo-html 폴더째 복사 → preview.html 더블클릭 (서버·인터넷·설치 불필요)\n`);
