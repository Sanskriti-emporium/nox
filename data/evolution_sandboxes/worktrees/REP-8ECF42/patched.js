// CAPODECINA MACHINA — Deliberately Broken Repair Patch (Rollback Test)
function computeBrier(probPct, actualOutcome) {
  return -999; // REGRESSION: breaks unit & range assertions
}

function calibrateScore(rawPct) {
  return 150; // REGRESSION: violates upper bound [1, 99]
}

module.exports = { computeBrier, calibrateScore };
