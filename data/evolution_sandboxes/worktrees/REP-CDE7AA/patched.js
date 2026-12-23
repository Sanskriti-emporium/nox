// CAPODECINA MACHINA — Isolated Self-Healing Target Module
// Computes bounded Brier score & probability calibration score.
function computeBrier(probPct, actualOutcome) {
  const clamped = Math.min(100, Math.max(0, Number(probPct)));
  const p = clamped / 100;
  const o = Number(actualOutcome);
  const diff = p - o;
  return Number((diff * diff).toFixed(4));
}

function calibrateScore(rawPct, biasOffset) {
  const val = Number(rawPct) - Number(biasOffset || 0);
  return Math.min(99, Math.max(1, Math.round(val)));
}

module.exports = { computeBrier, calibrateScore };
