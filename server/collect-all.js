/* ── 전 품목 5년치 야간 수집 드라이버 ────────────────────────────────────
   품목마다 '별도 자식 프로세스'로 collect-grades/collect-origin 실행 →
   품목 끝날 때마다 메모리 해제(인메모리 캐시 누적 OOM 방지). 전부 캐시 우선이라 재개 가능.
   순서: 청양 등급 → 청양 산지공판장 → 나머지 품목 등급.
   사용:  node server/collect-all.js [end=YYYY-MM-DD] [days=1300] */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CROPS } from "./crops.js";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const end = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : "2026-07-14";
const days = String(Math.min(1600, Math.max(1, Number(process.argv[3]) || 1300)));
const stamp = () => new Date().toISOString().slice(11, 19);

async function runScript(script, extraArgs, label) {
  try {
    const { stdout } = await run(
      "node",
      ["--use-system-ca", "--max-old-space-size=6144", path.join("server", script), end, days, ...extraArgs],
      { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 },
    );
    const lines = stdout.trim().split("\n").filter(Boolean);
    const summary = lines.reverse().find((l) => l.includes("완료")) || lines[0] || "(no output)";
    console.log(`  [${stamp()}] ${label} → ${summary.trim()}`);
  } catch (error) {
    console.log(`  [${stamp()}] ${label} → 실패: ${String(error.message).slice(0, 100)}`);
  }
}

async function main() {
  const ids = Object.keys(CROPS);
  console.log(`[collect-all] end ${end} · ${days}영업일 · 품목 ${ids.length}개 · 시작 ${stamp()} (품목별 별도 프로세스)`);
  console.log("— 1) 청양 등급"); await runScript("collect-grades.js", ["cheongyang"], "청양 등급");
  console.log("— 2) 청양 산지공판장"); await runScript("collect-origin.js", [], "청양 산지공판장");
  const others = ids.filter((id) => id !== "cheongyang");
  console.log(`— 3) 기타 ${others.length}품목 등급`);
  for (const id of others) await runScript("collect-grades.js", [id], `${CROPS[id]?.name || id}(${id})`);
  console.log(`[collect-all] 전체 완료 · ${stamp()}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
