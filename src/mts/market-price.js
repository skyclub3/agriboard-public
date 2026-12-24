/* ── 시장 행 표시가 — 품목 하나는 모든 시장을 '같은 포장단위'로 보여준다 ──────
   시장마다 지배 포장이 다르다(청양 2026-12-23: 10kg 상자 22곳·11.4kg 2곳·1kg 상자 2곳…).
   각자 포장으로 환산하면 포장 차이가 시세 차이로 둔갑한다 — 최고가 142,770원(10kg) vs
   최저가 6,750원(1kg)이 21배로 보였지만 kg당으론 2.1배였다.
   행의 packageUnit은 쓰지 않는다. 서버 averagePackagePrice도 지배 포장군만 반영해 불안정하다.
   값과 단위는 반드시 여기서 '같이' 받는다 — 따로 정하다가 공판장 10kg 값에 'kg'이 붙었다. */
export function marketQuote(pricePerKg, cropUnit) {
  const m = String(cropUnit || "").match(/([\d.]+)\s*kg/i);
  const kg = m ? Number(m[1]) : 1;
  return kg > 1 ? { price: Math.round(pricePerKg * kg), unit: cropUnit } : { price: pricePerKg, unit: cropUnit || "kg" };
}
