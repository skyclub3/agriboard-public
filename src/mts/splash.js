// 진입 화면(브랜드 스플래시) 표시 판정 — 시간이 아니라 '데이터 준비'에 물린다.
//
// 왜 진입 화면인가: 토스 안에서는 플랫폼이 브릿지에 파트너 로고를 띄워주지만, 토스 밖(독립
// 실행본·오프라인 시연본)에는 그게 없다. 그 빈 자리를 메운다.
//
// 왜 '데이터에 물리나': 준비가 늦으면 그만큼만 더 기다린다. 토스 안/밖 판별은 하지 않는다
// (판별은 async라 첫 프레임에 결과를 몰라 오히려 깜빡임을 만든다).
//
// 최소 노출 4초는 의도된 것이다(2026-08-10). 로딩화면이 브랜드 화면에서 공식 캐릭터
// 체크리스트형으로 바뀌면서, 데이터가 400ms에 끝나면 캐릭터가 스치지도 못했다.
// 대가는 분명하다 — 앱을 열 때마다 4초를 기다린다. 실행당 한 번이고(App은 미니앱
// 실행마다 한 번만 마운트된다) 탭 이동으론 다시 뜨지 않는다.
//
// 부수 효과: 실데이터 도착 전 홈이 "상승 0개 · 하락 0개 · 보합 0개"라고 단언하던 것이
// 사라진다 — realCrops가 빈 홈이 애초에 렌더되지 않기 때문이다. 그건 '불러오는 중'이 아니라
// "오늘 아무 일도 없었다"로 읽혀서 빈 화면보다 나빴다.
//
// (React·타이머를 안 물고 순수 함수로 둔 이유는 node --test로 검증하기 위해서다.)

// ready   : 데이터가 끝났나(성공·실패 무관 — 실패했는데 진입 화면에 갇히면 안 된다)
// t       : 마운트 후 경과 ms
// shownAt : 처음 보이기 시작한 t (아직이면 null)
// delayMs : 이 안에 준비되면 아예 안 띄운다 — 80ms짜리 번쩍임은 없느니만 못하다
// minMs   : 한 번 띄웠으면 이만큼은 유지한다. 유일한 인위적 지연이고, 지금은 깜빡임
//           방지가 아니라 로딩화면을 보여주기 위한 값이다(위 4초 항목 참고).
// force   : 위 '조기 생략'만 끈다 — 단일 HTML 데모는 데이터가 인라인이라 150ms 안에
//           ready가 돼 로딩화면이 영영 안 뜨는데, 시연에선 캐릭터를 보여줘야 한다.
export function splashPhase(opts) {
  // 못 믿을 입력이면 걷어낸다 — 판정이 애매하다고 사용자를 진입 화면에 가둘 수는 없다.
  // (기본값 `= {}`는 undefined만 막고 null은 못 막는다.)
  if (!opts) return "done";
  const { ready, t, shownAt, delayMs = 150, minMs = 4000, force = false } = opts;
  if (!Number.isFinite(t)) return "done";
  if (shownAt == null) {
    if (ready && !force) return "done";    // 한 번도 안 띄운 채 준비 완료 → 그냥 넘어간다
    return t >= delayMs ? "showing" : "hidden";
  }
  if (ready && t - shownAt >= minMs) return "done";
  return "showing";
}

// 진행률(0~100). 지어낸 숫자가 아니라 '진입까지 남은 시간'이다 — 데이터가 준비됐으면
// 화면이 걷히는 시점(shownAt + minMs)이 이미 정해져 있으므로 남은 시간은 알 수 있다.
//
// 모르는 건 하나뿐이다: 데이터가 minMs보다 늦을 때 언제 끝나는지. 그때는 100%를 주지
// 않고 holdAt에서 붙잡는다 — 다 됐다고 말해놓고 안 끝나는 게 진짜 거짓말이다.
//
// tailMs : 100%에 닿는 시점을 걷히기 이만큼 전으로 당긴다. 안 그러면 100%·"준비되었습니다"·
//          완료 포즈가 같은 프레임에 사라져 아무도 못 본다.
// holdAt : 데이터가 늦을 때 붙잡는 상한.
export function splashProgress(opts) {
  if (!opts) return 0;
  const { ready, t, shownAt, minMs = 4000, tailMs = 400, holdAt = 92 } = opts;
  if (!Number.isFinite(t) || shownAt == null) return 0;
  const elapsed = Math.max(0, t - shownAt);
  const span = Math.max(1, minMs - tailMs); // 여기에 닿으면 100%
  const clock = Math.min(100, (elapsed / span) * 100);
  return ready ? clock : Math.min(clock, holdAt);
}
