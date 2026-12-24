/* ── 전 품목 시장별 라운드형 백필 드라이버 ──────────────────────────────
   '라운드(깊이)' 우선: 1주 → 1달 → 3달 → 6달 → 1년 → 2년 → 3년 순으로,
   매 라운드마다 전 품목을 그 깊이까지 채운다. 뒤 품목이 오래 비지 않아 출시용으로
   전품목이 얕게라도 먼저 채워진다. 최종 목표는 3년치(계절성).
   품목마다 별도 자식 프로세스(OOM 방지) + 전부 캐시 우선이라 재개 가능.
   깊은 라운드는 이미 받은 최근 날짜는 캐시라 '새로 늘어난 날짜'만 API를 쓴다.
   우선순위: CSV로 못 채우는 품목(청양·애호박·상추·샤인머스켓, 소분류 필요)을 앞에.

   사용:  node server/collect-markets-all.js [end=YYYY-MM-DD] [stages=5,22,66,132,260,520,780]
     · stages = 영업일 깊이 목록(오름차순). 기본 = 1주,1달,3달,6달,1년,2년,3년.
     · 특정 깊이까지만: 예) node server/collect-markets-all.js 2026-07-15 5,22 (1주·1달만) */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CROPS } from "./crops.js";

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const today = new Date().toISOString().slice(0, 10);
const end = /^\d{4}-\d{2}-\d{2}$/.test(process.argv[2] || "") ? process.argv[2] : today;
// 라운드 깊이(영업일). 인자로 콤마목록 주면 그것으로. 기본 사다리.
const DEFAULT_STAGES = [5, 22, 66, 132, 260, 520, 780]; // 1주·1달·3달·6달·1년·2년·3년
const stages = (process.argv[3] || "")
  .split(",").map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0);
const STAGES = (stages.length ? stages : DEFAULT_STAGES).map((n) => Math.min(1600, n)).sort((a, b) => a - b);
const LABEL = { 5: "1주", 22: "1달", 66: "3달", 132: "6달", 260: "1년", 520: "2년", 780: "3년" };
const stamp = () => new Date().toISOString().slice(11, 19);

// CSV로 못 채우는 품목(소분류 필요) 먼저 — 이들은 API 외 대체 소스가 없음.
const IDS = Object.keys(CROPS).sort((a, b) => (CROPS[b].small ? 1 : 0) - (CROPS[a].small ? 1 : 0));

async function runCrop(id, days) {
  try {
    const { stdout } = await run(
      "node",
      ["--use-system-ca", "--max-old-space-size=6144", path.join("server", "collect-markets.js"), end, String(days), id],
      { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 },
    );
    const lines = stdout.trim().split("\n").filter(Boolean);
    const done = lines.reverse().find((l) => l.includes("완료")) || lines[0] || "(no output)";
    const stopped = stdout.includes("일일 한도 초과");
    console.log(`    [${stamp()}] ${CROPS[id]?.name || id}(${id}) → ${done.trim()}${stopped ? " ⚠ 한도중단" : ""}`);
    return stopped;
  } catch (error) {
    console.log(`    [${stamp()}] ${CROPS[id]?.name || id}(${id}) → 실패: ${String(error.message).slice(0, 100)}`);
    return false;
  }
}

async function main() {
  console.log(`[markets-all] end ${end} · 품목 ${IDS.length}개 · 라운드 ${STAGES.map((d) => LABEL[d] || d + "일").join("→")} · 시작 ${stamp()}`);
  for (const days of STAGES) {
    console.log(`— 라운드 ${LABEL[days] || days + "영업일"} (깊이 ${days}) —`);
    let stopped = false;
    for (const id of IDS) {
      if (await runCrop(id, days)) { stopped = true; break; }
    }
    if (stopped) {
      console.log(`[markets-all] 일일 한도 도달 (라운드 ${LABEL[days] || days}) — 중단. 자정(KST) 이후 같은 명령으로 재개(완료분은 캐시라 즉시 스킵).`);
      return;
    }
    console.log(`  ✓ 라운드 ${LABEL[days] || days} 전품목 완료 · ${stamp()}`);
  }
  console.log(`[markets-all] 전 라운드 완료 · ${stamp()}`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
