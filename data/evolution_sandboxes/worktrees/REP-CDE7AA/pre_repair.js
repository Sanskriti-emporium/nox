// CAPODECINA MACHINA — Isolated Self-Healing Target Module (DEFECT INJECTED)
// Intentional defect: inverted sign and missing [0,100] clamp in computeBrier.
function computeBrier(probPct, actualOutcome) {
  const p = Number(probPct) / 100;
  const o = Number(actualOutcome);
  return Number((p + o).toFixed(4)); // BUG: adds instead of (p - o)^2
}

function calibrateScore(rawPct, biasOffset) {
  const val = Number(rawPct) + Number(biasOffset || 0); // BUG: adds bias instead of subtracting
  return Math.round(val); // BUG: missing [1,99] bounds
}

module.exports = { computeBrier, calibrateScore };
