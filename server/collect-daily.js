/* ── 매일 실데이터 증분 수집 드라이버 ─────────────────────────────────────
   전 품목의 가락(110001)·강서(110008) 등급을 최근 N영업일 증분 수집(캐시 우선).
   board2 대표가 + 상세 등급을 함께 신선화. 품목마다 별도 자식 프로세스(OOM 방지).
   사용:  node server/collect-daily.js [end=YYYY-MM-DD] [days=5]                */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CROPS } from "./crops.js";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : today;
const days = String(Math.min(30, Math.max(1, Number(process.argv[3]) || 5)));
const stamp = () => new Date().toISOString().slice(11, 19);

async function runScript(script, extraArgs, label) {
  try {
    const { stdout } = await run(
      "node",
      ["--use-system-ca", "--max-old-space-size=4096", path.join("server", script), end, days, ...extraArgs],
      { cwd: ROOT, maxBuffer: 128 * 1024 * 1024 },
    );
    const lines = stdout.trim().split("\n").filter(Boolean);
    const summary = lines.reverse().find((l) => l.includes("완료")) || lines[0] || "(no output)";
    console.log(`  [${stamp()}] ${label} → ${summary.trim()}`);
  } catch (error) {
    console.log(`  [${stamp()}] ${label} → 실패: ${String(error.message).slice(0, 120)}`);
  }
}

async function main() {
  const ids = Object.keys(CROPS);
  console.log(`[collect-daily] end ${end} · ${days}영업일 · 품목 ${ids.length} · 가락+강서 · 시작 ${stamp()}`);
  for (const id of ids) {
    await runScript("collect-grades.js", [id], `${CROPS[id]?.name || id} 가락`);
    await runScript("collect-grades.js", [id, "--market=110008"], `${CROPS[id]?.name || id} 강서`);
  }
  console.log("— 청양 산지공판장 ─");
  await runScript("collect-origin.js", [], "청양 산지공판장");
  // 청양 공영도매시장 실거래(.cache/wholesale) — 이게 빠지면 dump:static이 wholesale/cheongyang.json을 생략하고
  // 상세 헤더가 KAMIS 도매 조사가(51,300원/10kg)로 떨어져 홈·소비자가 탭의 가락 경락(원/kg)과 어긋난다(2026-09-11 실제 발생).
  await runScript("collect.js", [], "청양 실거래"); // 첫 인자가 날짜면 collect.js가 품목을 cheongyang으로 잡는다
  console.log("— 화훼 ─"); // 인자 없이 부르면 FLOWER_IDS 전체(장미·국화·거베라…)
  await runScript("collect-flower.js", [], "화훼");
  console.log("— KAMIS 소매 ─"); // 소비자가 탭(KAMIS 버전). [end, days]는 runScript가 넘긴다 — days=5면 5일치
  await runScript("collect-retail.js", [], "KAMIS 소매");
  console.log(`[collect-daily] 완료 · ${stamp()}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
