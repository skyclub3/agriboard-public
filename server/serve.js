/* ── 데모용 순수 Node 정적 서버 ──────────────────────────────────────────
   preview/ (오프라인·날짜고정 정적 빌드)를 http 로 띄운다.
   의존성 0(node 내장 모듈만) → 폴더째 다른 PC로 옮겨도 Node 만 있으면 실행.
   npm install·vite·node_modules·인터넷·API키 전부 불필요.

   실행: node server/serve.js       (또는 루트의 "데모실행.cmd" 더블클릭)
   브라우저: http://127.0.0.1:4173   (파일 아님 — 반드시 이 URL)

   왜 서버로? 브라우저는 file:// 로 연 페이지의 로컬 데이터 로딩(fetch)을 보안상 막는다.
   작은 로컬 서버로 띄우면 그 제약이 사라져 실데이터가 정상 로드된다. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(ROOT, "preview");
const PORT = Number(process.env.PORT) || 4173;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml", ".ico": "image/x-icon", ".webp": "image/webp",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf",
  ".map": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
};

if (!fs.existsSync(path.join(DIR, "index.html"))) {
  console.error("preview/ 가 없습니다 — 먼저 이 프로젝트가 있던 PC에서 `npm run demo` 를 1회 실행해 빌드하세요.");
  process.exit(1);
}

const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || "/").split("?")[0]);
  if (p === "/" || p === "") p = "/index.html";
  // 디렉터리 탈출 방지
  const file = path.join(DIR, path.normalize(p).replace(/^(\.\.[/\\])+/, ""));
  if (!file.startsWith(DIR)) { res.writeHead(403); res.end("Forbidden"); return; }
  fs.readFile(file, (err, buf) => {
    if (err) { console.log(`  404  ${req.url}`); res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }); res.end("Not found"); return; }
    console.log(`  200  ${req.url}`);
    res.writeHead(200, { "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream", "Cache-Control": "no-cache" });
    res.end(buf);
  });
});

function openBrowser(url) {
  const map = { win32: ["cmd", ["/c", "start", "", url]], darwin: ["open", [url]], linux: ["xdg-open", [url]] };
  const c = map[process.platform];
  if (!c) return;
  try { spawn(c[0], c[1], { stdio: "ignore", detached: true }).unref(); } catch { /* 무시 */ }
}

server.listen(PORT, "127.0.0.1", () => {
  const url = `http://127.0.0.1:${PORT}`;
  console.log(`\n  ▶ 출하노트 데모 실행 중`);
  console.log(`     브라우저에서 열기:  ${url}`);
  console.log(`     (창을 좁게 하면 모바일처럼 보여요 · 종료: Ctrl+C)\n`);
  openBrowser(url);
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") console.error(`포트 ${PORT} 사용 중입니다. 다른 데모 창을 닫거나 PORT=4174 로 다시 실행하세요.`);
  else console.error(e);
  process.exit(1);
});
