/* ── 정적 스냅샷 덤프 ────────────────────────────────────────────────────
   프론트가 부르는 /api/* 응답을 public/data/*.json 으로 뽑아낸다.
   → 배포 번들이 인증키·백엔드 없이 실데이터를 그대로 담아 나간다(보안·호스팅 0).
   route()를 인프로세스로 재사용하므로 라이브 응답과 형태 100% 일치.
   실행: node --use-system-ca server/dump-static.js [YYYY-MM-DD]
   (수집기 collect:* 로 .cache 를 먼저 채워둔 뒤 실행. 미수집 품목은 빈 응답→파일 생략) */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { route } from "./index.js";
import { CROPS } from "./crops.js";
import { FLOWER_IDS } from "./flower.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "public", "data");
const REF = process.argv[2] || new Date().toISOString().slice(0, 10); // 기준일(최신 영업일)

// 직전 영업일(주말 제외) — useLive.js 와 동일 규칙
function prevBusinessDay(iso) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  do { dt.setUTCDate(dt.getUTCDate() - 1); } while (dt.getUTCDay() === 0 || dt.getUTCDay() === 6);
  return dt.toISOString().slice(0, 10);
}

// route()를 인프로세스로 호출 → { status, data }
function call(pathWithQuery) {
  return new Promise((resolve) => {
    const req = { url: pathWithQuery, method: "GET", headers: { host: "localhost" } };
    let status = 0, body = "";
    const res = {
      writeHead(s) { status = s; },
      setHeader() {},
      end(b) { body = b || ""; resolve({ status: status || 200, data: body ? JSON.parse(body) : null }); },
    };
    route(req, res).catch((e) => resolve({ status: 500, data: { error: String(e) } }));
  });
}

let written = 0, skipped = 0, failed = 0;
async function write(rel, data) {
  const file = path.join(OUT, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data));
  written += 1;
}
// data가 있으면 저장, 없으면(미수집) 생략 → 번들에 실데이터만 남고 프론트는 목업 폴백
async function writeIf(rel, res, hasData) {
  if (res.status !== 200 || !hasData(res.data)) { skipped += 1; return false; }
  await write(rel, res.data);
  return true;
}

async function main() {
  await fs.rm(OUT, { recursive: true, force: true });
  await fs.mkdir(OUT, { recursive: true });
  const cropAsOf = {};

  // 다품목 헤드라인(홈/목록) — 항상 저장
  const board = await call("/api/kamis/board");
  if (board.status === 200) await write("kamis-board.json", board.data); else failed += 1;

  const board2 = await call("/api/board2");
  if (board2.status === 200) await write("board2.json", board2.data); else failed += 1;

  // 청양고추 전용(useCheongyang) ---------------------------------------------
  const k = await call("/api/kamis/cheongyang");
  if (k.status === 200 && k.data?.asOf) {
    await write("kamis-cheongyang.json", k.data);
    const asOf = k.data.asOf;                    // YYYY-MM-DD
    const compact = asOf.replaceAll("-", "");
    cropAsOf.cheongyang = asOf;
    await writeIf("kamis-cheongyang-year.json", await call("/api/kamis/cheongyang/year"), (d) => d?.series?.length);
    await writeIf("origin-cheongyang-latest.json", await call(`/api/origin/cheongyang?date=${compact}&latest=1`), (d) => d?.markets?.length);
    await writeIf("origin-cheongyang.json", await call(`/api/origin/cheongyang?date=${compact}`), (d) => d?.markets?.length);
    await writeIf("wholesale/cheongyang.json", await call(`/api/wholesale/cheongyang?date=${asOf}&cacheOnly=1`), (d) => d?.markets?.length);
    await writeIf("wholesale/cheongyang.prev.json", await call(`/api/wholesale/cheongyang?date=${prevBusinessDay(asOf)}&cacheOnly=1`), (d) => d?.markets?.length);
    await writeIf("grades/cheongyang.json", await call(`/api/grades/cheongyang?end=${asOf}&days=1300`), (d) => d?.tradedDays);
    await writeIf("history/cheongyang.json", await call(`/api/history/cheongyang?end=${asOf}&days=30&cacheOnly=1`), (d) => d?.series?.length);
    await writeIf("markets/cheongyang.json", await call(`/api/markets/cheongyang`), (d) => d?.markets?.length);
  } else { failed += 1; }

  // 나머지 품목(useCropLive) --------------------------------------------------
  for (const id of Object.keys(CROPS)) {
    if (id === "cheongyang") continue;
    const gradesOk = await writeIf(`grades/${id}.json`, await call(`/api/grades/${id}?end=${REF}&days=1300`), (d) => d?.tradedDays);
    const hist = await call(`/api/history/${id}?end=${REF}&days=30&cacheOnly=1`);
    const histOk = await writeIf(`history/${id}.json`, hist, (d) => d?.series?.length);
    // 시장별·등급별은 마지막 거래일 기준(프론트 로직과 동일)
    const asOf = hist.data?.series?.at(-1)?.date || REF;
    cropAsOf[id] = asOf;
    const whOk = await writeIf(`wholesale/${id}.json`, await call(`/api/wholesale/${id}?date=${asOf}&cacheOnly=1`), (d) => d?.markets?.length);
    const mkOk = await writeIf(`markets/${id}.json`, await call(`/api/markets/${id}`), (d) => d?.markets?.length);
    if (gradesOk || histOk || whOk || mkOk) process.stdout.write(`  ✓ ${id}\n`);
  }

  // 화훼(장미·국화) — useFlowers/useCropLive 상세(원/속) --------------------
  const flowerBoard = await call("/api/flower/board");
  if (flowerBoard.status === 200) await write("flower/board.json", flowerBoard.data); else failed += 1;
  for (const id of FLOWER_IDS) {
    if (await writeIf(`flower/${id}.json`, await call(`/api/flower/${id}`), (d) => d?.series?.length)) process.stdout.write(`  ✓ flower/${id}\n`);
  }

  // KAMIS 소매(소비자가 탭, KAMIS 버전) — retail 코드 있는 품목만, 값 있을 때만 -------------
  for (const id of Object.keys(CROPS).filter((k) => CROPS[k].retail)) {
    if (await writeIf(`retail/${id}.json`, await call(`/api/retail/${id}?today=${REF}`), (d) => d?.price != null)) process.stdout.write(`  ✓ retail/${id}\n`);
  }

  await write("manifest.json", { generatedAt: new Date().toISOString(), ref: REF, cropAsOf });
  console.log(`\n정적 스냅샷 완료 → ${path.relative(ROOT, OUT)}  (저장 ${written} · 생략 ${skipped} · 실패 ${failed})`);
}

main().catch((e) => { console.error(e); process.exit(1); });
