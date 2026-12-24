import test from "node:test";
import assert from "node:assert/strict";
import { splashPhase, splashProgress } from "./splash.js";

// 기본값 delayMs=150, minMs=4000
const p = (o) => splashPhase({ shownAt: null, ...o });

test("splashPhase: 150ms 안에 준비되면 아예 안 띄운다 — 80ms 번쩍임은 없느니만 못하다", () => {
  assert.equal(p({ ready: true, t: 0 }), "done");
  assert.equal(p({ ready: true, t: 80 }), "done");
  assert.equal(p({ ready: true, t: 149 }), "done");
});

test("splashPhase: 준비 안 됐어도 150ms 전엔 안 띄운다", () => {
  assert.equal(p({ ready: false, t: 0 }), "hidden");
  assert.equal(p({ ready: false, t: 149 }), "hidden");
});

test("splashPhase: 150ms를 넘겨도 준비가 안 됐으면 띄운다", () => {
  assert.equal(p({ ready: false, t: 150 }), "showing");
  assert.equal(p({ ready: false, t: 3000 }), "showing");
});

test("splashPhase: 한 번 띄우면 최소 4초는 유지한다(준비돼도 즉시 안 걷는다)", () => {
  // 150ms에 띄웠고 200ms에 데이터가 왔다 → 4150ms까지는 유지
  assert.equal(splashPhase({ ready: true, t: 200, shownAt: 150 }), "showing");
  assert.equal(splashPhase({ ready: true, t: 4149, shownAt: 150 }), "showing");
  assert.equal(splashPhase({ ready: true, t: 4150, shownAt: 150 }), "done");
});

test("splashPhase: 최소 유지시간이 지나도 준비 전이면 계속 띄운다", () => {
  assert.equal(splashPhase({ ready: false, t: 9000, shownAt: 150 }), "showing");
});

test("splashPhase: 인위적 지연은 최소 유지시간뿐 — 늦게 오면 그만큼만 더 기다린다", () => {
  // 데이터가 2초 걸렸다 → 아직 4초가 안 됐으니 남은 시간만큼 더 유지한다
  assert.equal(splashPhase({ ready: true, t: 2000, shownAt: 150 }), "showing");
  // 5초 걸렸다 → 이미 4초를 넘겼으므로 도착 즉시 걷힌다(느린 망에서 8초로 늘어나지 않는다)
  assert.equal(splashPhase({ ready: true, t: 5000, shownAt: 150 }), "done");
});

test("splashPhase: force — 데모처럼 데이터가 즉시 와도 한 번은 띄운다", () => {
  // 단일 HTML 데모는 데이터가 인라인이라 150ms 안에 ready → 평소엔 아예 안 뜬다.
  // force는 그 '조기 생략'만 끈다. 등장 지연·최소 유지 규칙은 그대로다.
  assert.equal(p({ ready: true, t: 0, force: true }), "hidden");
  assert.equal(p({ ready: true, t: 149, force: true }), "hidden");
  assert.equal(p({ ready: true, t: 150, force: true }), "showing");
  // 띄운 뒤에는 평소와 동일 — 4초 유지 후 걷힌다
  assert.equal(splashPhase({ ready: true, t: 4149, shownAt: 150, force: true }), "showing");
  assert.equal(splashPhase({ ready: true, t: 4150, shownAt: 150, force: true }), "done");
});

test("splashPhase: 임계값을 바꿀 수 있다", () => {
  assert.equal(splashPhase({ ready: false, t: 60, shownAt: null, delayMs: 50 }), "showing");
  assert.equal(splashPhase({ ready: true, t: 100, shownAt: 50, delayMs: 50, minMs: 0 }), "done");
});

test("splashPhase: 이상 입력 방어 — 못 믿을 값이면 걷어낸다(진입 화면에 갇히지 않게)", () => {
  assert.equal(splashPhase({ ready: true, t: Number.NaN, shownAt: null }), "done");
  assert.equal(splashPhase(null), "done");
  assert.equal(splashPhase(undefined), "done");
});

// ── 진행률 ────────────────────────────────────────────────────────────────
// 기본값 minMs=4000, tailMs=400 → 3600ms에 100%, holdAt=92
const g = (o) => splashProgress({ shownAt: 150, ...o });

test("splashProgress: 준비됐으면 걷히기 400ms 전에 100%에 닿는다(완료 표시를 볼 시간)", () => {
  assert.equal(g({ ready: true, t: 150 }), 0);
  assert.equal(g({ ready: true, t: 150 + 1800 }), 50);
  assert.equal(g({ ready: true, t: 150 + 3600 }), 100);
  // 100%를 넘겨도 100에서 멈춘다 — 걷히는 건 4000ms이므로 그 사이 400ms는 "준비되었습니다"
  assert.equal(g({ ready: true, t: 150 + 4000 }), 100);
});

test("splashProgress: 데이터가 늦으면 92%에서 붙잡는다 — 다 됐다고 해놓고 안 끝나면 안 된다", () => {
  assert.equal(g({ ready: false, t: 150 + 1800 }), 50);   // 92 아래는 그대로 간다
  assert.equal(g({ ready: false, t: 150 + 3600 }), 92);   // 시계는 100인데 92에서 멎는다
  assert.equal(g({ ready: false, t: 150 + 30000 }), 92);  // 아무리 오래 걸려도 92
});

test("splashProgress: 아직 안 띄웠으면 0", () => {
  assert.equal(splashProgress({ ready: false, t: 100, shownAt: null }), 0);
});

test("splashProgress: 이상 입력 방어 — 0을 준다(NaN 폭이 바에 새지 않게)", () => {
  assert.equal(splashProgress({ ready: true, t: Number.NaN, shownAt: 150 }), 0);
  assert.equal(splashProgress(null), 0);
  assert.equal(splashProgress(undefined), 0);
});

test("splashProgress: 임계값을 바꿀 수 있다", () => {
  assert.equal(splashProgress({ ready: true, t: 1000, shownAt: 0, minMs: 1000, tailMs: 0 }), 100);
  assert.equal(splashProgress({ ready: false, t: 1000, shownAt: 0, minMs: 1000, tailMs: 0, holdAt: 80 }), 80);
});
