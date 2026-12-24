/* ── 화훼 상세 응답 → crop patch ──────────────────────────────────────────
   /api/flower/<id>(원/속)를 상세화면이 이미 쓰는 청과와 같은 shape으로 옮긴다.
   훅(useLive) 안이 아니라 별도 순수 모듈인 이유: api.js가 import.meta.env를 써서
   node --test 로 임포트가 안 되기 때문. 매핑 규칙만 여기서 테스트로 고정한다.
   ※ 잔여거래일(극소물량) 제외는 서버(flower.js representativeFlowerDays)가 이미 처리한다. */

// "2026-07-29" → "7/29" (청과 realSeries.labels와 같은 표기)
function label(iso) {
  const [, m, d] = String(iso).split("-");
  return `${+m}/${+d}`;
}

export function flowerDetailPatch(fd) {
  if (!fd) return null;
  const patch = {
    real: true,
    unit: fd.unit || "속",
    marketName: fd.marketName,
    pricePerKg: fd.pricePerBunch, // 상세 렌더가 원/kg 슬롯을 재사용 — 화훼는 원/속을 담는다
    price: fd.pricePerBunch,
  };
  if (fd.grades && Object.keys(fd.grades).length) {
    patch.gradeSeries = fd.grades;
    patch.gradeToday = fd.today;
  }
  const series = (fd.series || []).filter((b) => b?.v != null);
  if (series.length) {
    patch.realSeries = { cur: series.map((b) => b.v), py: null, labels: series.map((b) => label(b.d)) };
    patch.dailyBars = series.map((b) => ({ date: b.d, vwap: b.v, volumeKg: b.q }));
    const last = series.at(-1), prev = series.at(-2);
    // 거래일이 하나뿐이면 전일대비는 만들지 않는다(0으로 채우면 '보합'으로 오인된다).
    if (prev?.v) {
      patch.d1 = +(((last.v - prev.v) / prev.v) * 100).toFixed(1);
      patch.dir = patch.d1 >= 0 ? "up" : "down";
    }
  }
  return patch;
}
