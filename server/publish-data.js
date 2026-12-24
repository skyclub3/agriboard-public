/* ── 데이터 배포(GitHub Pages) ───────────────────────────────────────────
   dump:static 이 만든 public/data/** 를 "데이터 레포"로 복사해 force-push.
   → GitHub Pages가 그 JSON을 서빙. 앱 코드 재배포·재심사 없이 매일 데이터만 갱신.
   커밋은 amend+force 라 히스토리가 안 쌓임(데이터는 롤백 불필요·재생성 가능).

   사전 준비(1회): 데이터 레포를 만들고 로컬에 clone 후 경로를 env로 지정.
     DATA_REPO_DIR=<로컬 clone 경로>   (필수)
     DATA_REPO_BRANCH=main             (선택, 기본 main)
   실행: npm run deploy:data                                                 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loadEnv } from "./wholesale.js";

loadEnv(); // .env.local 의 DATA_REPO_DIR / DATA_REPO_BRANCH 반영
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "public", "data");
const REPO = process.env.DATA_REPO_DIR;
const BRANCH = process.env.DATA_REPO_BRANCH || "main";

function die(msg) { console.error(`✗ ${msg}`); process.exit(1); }

// ⚠ fs.cpSync(recursive)를 쓰지 말 것 — Node24/Windows에서 22MB·114개 스냅샷을 복사하다
// 0xC0000409로 **출력 한 줄 없이** 죽는다(exit 127). 하필 레포를 이미 비운 뒤라
// 작업트리만 날아가고 push는 안 되는 상태로 끝난다. build-singlehtml.js가 같은 이유로
// 수동 재귀를 쓰고 있었는데 이 파일만 남아 있었다.
function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const s = path.join(from, entry.name), d = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

if (!REPO) die("DATA_REPO_DIR 미설정 — 데이터 레포 로컬 clone 경로를 지정하세요. 예) DATA_REPO_DIR=../agriboard-data");
if (!fs.existsSync(path.join(SRC, "manifest.json"))) die("public/data/manifest.json 없음 — 먼저 `npm run dump:static`을 끝까지 실행하세요.");
if (!fs.existsSync(path.join(REPO, ".git"))) die(`${REPO} 는 git 레포가 아님 — 데이터 레포를 먼저 clone 하세요.`);

const git = (...args) => execFileSync("git", args, { cwd: REPO, stdio: ["ignore", "pipe", "pipe"] }).toString().trim();

// 1) 레포 작업트리 비우기(.git 제외) 후 새 스냅샷 복사
for (const name of fs.readdirSync(REPO)) {
  if (name === ".git") continue;
  fs.rmSync(path.join(REPO, name), { recursive: true, force: true });
}
copyDir(SRC, REPO);
fs.writeFileSync(path.join(REPO, ".nojekyll"), ""); // Pages Jekyll 처리 방지(_·. 파일 보존)

// 2) 커밋(amend로 단일 커밋 유지) + force-push
git("add", "-A");
const manifest = JSON.parse(fs.readFileSync(path.join(SRC, "manifest.json"), "utf8"));
const msg = `agriboard data ${manifest.ref} (${manifest.generatedAt})`;
let hasHead = true;
try { git("rev-parse", "--verify", "HEAD"); } catch { hasHead = false; }
try {
  git("commit", hasHead ? "--amend" : "-m", hasHead ? "--message=" + msg : msg);
} catch (e) {
  const out = (e.stdout?.toString() || "") + (e.stderr?.toString() || "");
  if (/nothing to commit/.test(out)) { console.log("변경 없음 — 스킵"); process.exit(0); }
  die("commit 실패:\n" + out);
}
git("push", "--force", "origin", BRANCH);

const count = fs.readdirSync(SRC, { recursive: true }).filter((f) => String(f).endsWith(".json")).length;
console.log(`✓ 데이터 배포 완료 → ${BRANCH} (${count}개 JSON, ref ${manifest.ref})`);
