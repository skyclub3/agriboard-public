/* ── kstYesterday 단위 테스트 (node --test, 의존성 0) ────────────────────
   스크래퍼 종료일은 실행 시각과 무관하게 '한국시간 어제'여야 한다. 오늘이 섞이면
   장중 부분 자료가 cache-first 캐시에 그대로 굳는다. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { kstYesterday } from "./wholesale.js";

const cases = [
  // UTC로는 아직 전날이라, UTC에서 하루를 빼면 이틀 전이 된다
  ["정시 실행 05:30 KST", "2026-11-09T20:30:00Z", "2026-11-09"],
  // PC가 꺼져 있다 늦게 시작된 경우 — UTC 날짜가 곧 한국 '오늘'이라 장중 자료를 긁게 된다
  ["밀린 실행 10:00 KST", "2026-11-10T01:00:00Z", "2026-11-09"],
  ["자정 직후 00:00 KST", "2026-11-09T15:00:00Z", "2026-11-09"],
  ["자정 직전 23:59 KST", "2026-11-09T14:59:00Z", "2026-11-08"],
  ["월 경계 12/01 07:00 KST", "2026-11-30T22:00:00Z", "2026-11-30"],
];

for (const [name, nowIso, want] of cases) {
  test(`kstYesterday: ${name}`, () => {
    assert.equal(kstYesterday(new Date(nowIso)), want);
  });
}
