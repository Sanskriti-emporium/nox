import os from 'os';
import { appendAudit, getDb, makeId, saveDb, searchMemories } from './store.ts';
import { computePredictionAccuracy, detectCorrelations } from './oracle.ts';
import { runAutonomousAudit } from './auditEngine.ts';
import {
  executeIsolatedRepair,
  generateImprovementProposals,
  getSandboxStatus,
} from './evolution.ts';
import type { AutonomousCycleRun, CycleStage, CycleStageLog } from '../src/types/machina.ts';

function countRunsLastHour(): number {
  const cutoff = Date.now() - 3600 * 1000;
  return getDb().cycleRuns.filter((r) => Date.parse(r.startedAt) >= cutoff).length;
}

export async function runAutonomousCycle(options: {
  trigger: 'manual' | 'scheduled' | 'event';
  goal?: string;
}): Promise<AutonomousCycleRun> {
  const db = getDb();
  const cfg = db.cycleConfig;
  const runsLastHour = countRunsLastHour();
  cfg.runsInLastHour = runsLastHour;

  const run: AutonomousCycleRun = {
    id: `CYC-${makeId('').slice(1, 7).toUpperCase()}`,
    trigger: options.trigger,
    goal: (options.goal || 'Continuous institutional intelligence, audit, and calibration cycle').slice(0, 180),
    status: 'running',
    stages: [],
    startedAt: new Date().toISOString(),
  };

  if (db.settings.emergencyStop) {
    run.status = 'halted';
    run.stages.push({
      stage: 'OBSERVE',
      status: 'halted',
      summary: 'Emergency Stop is engaged. Cycle halted immediately.',
      durationMs: 0,
    });
    run.completedAt = new Date().toISOString();
    db.cycleRuns.unshift(run);
    saveDb();
    return run;
  }

  if (runsLastHour >= cfg.maxCyclesPerHour && options.trigger !== 'manual') {
    run.status = 'rate_limited';
    run.stages.push({
      stage: 'OBSERVE',
      status: 'skipped',
      summary: `Rate limit reached (${runsLastHour}/${cfg.maxCyclesPerHour} cycles in past hour).`,
      durationMs: 0,
    });
    run.completedAt = new Date().toISOString();
    db.cycleRuns.unshift(run);
    saveDb();
    return run;
  }

  const pushStage = (stage: CycleStage, status: CycleStageLog['status'], summary: string, startedAt: number) => {
    run.stages.push({ stage, status, summary, durationMs: Date.now() - startedAt });
  };

  const checkStop = (stage: CycleStage): boolean => {
    if (getDb().settings.emergencyStop) {
      pushStage(stage, 'halted', 'Halted mid-cycle by Emergency Stop.', Date.now());
      run.status = 'halted';
      return true;
    }
    return false;
  };

  try {
    // 1. OBSERVE
    let t = Date.now();
    const memPct = (((os.totalmem() - os.freemem()) / Math.max(1, os.totalmem())) * 100).toFixed(1);
    pushStage(
      'OBSERVE',
      'ok',
      `Host RAM ${memPct}% · ${db.providers.length} providers · ${db.agents.length} agents · ${db.oracleEvents.length} ORACLE events.`,
      t
    );
    if (checkStop('COLLECT')) throw new Error('HALTED');

    // 2. COLLECT
    t = Date.now();
    const freshSignals = db.oracleEvents.filter((e) => Date.now() - Date.parse(e.ingestedAt) < 86400 * 1000).length;
    pushStage('COLLECT', 'ok', `${freshSignals} intelligence signal(s) collected in last 24h; ${db.research.length} research brief(s).`, t);
    if (checkStop('UNDERSTAND')) throw new Error('HALTED');

    // 3. UNDERSTAND
    t = Date.now();
    const anomalies = db.oracleEvents.filter((e) => e.anomalyDetected).length;
    const correlations = detectCorrelations().slice(0, 3);
    pushStage(
      'UNDERSTAND',
      'ok',
      `Identified ${anomalies} anomaly signal(s); top correlation tags: ${correlations.map((c) => c.tag).join(', ') || 'none yet'}.`,
      t
    );
    if (checkStop('REMEMBER')) throw new Error('HALTED');

    // 4. REMEMBER
    t = Date.now();
    const relMem = searchMemories(run.goal).slice(0, 5);
    const conflicts = db.memories.filter((m) => m.episteme === 'conflicting').length;
    pushStage('REMEMBER', 'ok', `Retrieved ${relMem.length} relevant memories (${db.memories.length} total, ${conflicts} conflicting).`, t);
    if (checkStop('ANALYZE')) throw new Error('HALTED');

    // 5. ANALYZE
    t = Date.now();
    const sandbox = getSandboxStatus();
    const pendingApprovals = db.approvals.filter((a) => a.status === 'pending').length;
    pushStage(
      'ANALYZE',
      'ok',
      `Sandbox health: ${sandbox.healthy ? 'NOMINAL' : `${sandbox.tests.failed} FAILING`}; ${pendingApprovals} pending Founder approval(s).`,
      t
    );
    if (checkStop('PREDICT')) throw new Error('HALTED');

    // 6. PREDICT
    t = Date.now();
    const acc = computePredictionAccuracy();
    pushStage(
      'PREDICT',
      'ok',
      `${acc.totalForecasts} forecasts (${acc.pendingCount} pending, ${acc.resolvedCount} resolved, Brier=${acc.avgBrierScore ?? 'N/A'}).`,
      t
    );
    if (checkStop('PLAN')) throw new Error('HALTED');

    // 7. PLAN
    t = Date.now();
    const shouldAutoRepair = !sandbox.healthy && cfg.autoRepairLowRisk;
    pushStage(
      'PLAN',
      'ok',
      shouldAutoRepair
        ? 'Planned low-risk isolated sandbox repair for failing calibration assertions.'
        : 'No autonomous low-risk code repair required; proceed to audit & evaluation.',
      t
    );
    if (checkStop('ACT')) throw new Error('HALTED');

    // 8. ACT
    t = Date.now();
    if (shouldAutoRepair) {
      const openBug = db.auditIncidents.find((i) => i.category === 'sandbox_bug' && i.repairStatus !== 'repaired_verified');
      const repair = executeIsolatedRepair({ incidentId: openBug?.id, simulateBadPatch: false });
      pushStage('ACT', 'ok', `Executed isolated repair ${repair.id}: ${repair.status} (${repair.diffSummary}).`, t);
    } else {
      pushStage('ACT', 'skipped', 'No unauthorized or unnecessary mutation performed (permission ceiling respected).', t);
    }
    if (checkStop('AUDIT')) throw new Error('HALTED');

    // 9. AUDIT
    t = Date.now();
    const audit = runAutonomousAudit('cycle');
    pushStage('AUDIT', 'ok', `${audit.report.id}: ${audit.report.checksPassed} passed, ${audit.report.checksWarned} warned, ${audit.report.checksFailed} failed.`, t);
    if (checkStop('EVALUATE')) throw new Error('HALTED');

    // 10. EVALUATE
    t = Date.now();
    const postSandbox = getSandboxStatus();
    pushStage(
      'EVALUATE',
      'ok',
      `Post-action verification: sandbox ${postSandbox.tests.passed}/${postSandbox.tests.details.length} passing; avg latency ${audit.report.metricsSnapshot.avgLatencyMs}ms.`,
      t
    );
    if (checkStop('IMPROVE')) throw new Error('HALTED');

    // 11. IMPROVE
    t = Date.now();
    const newProposals = generateImprovementProposals();
    pushStage(
      'IMPROVE',
      'ok',
      `Ranked ${db.improvementProposals.length} improvement proposal(s) (${newProposals.length} newly generated).`,
      t
    );

    run.status = 'completed';
  } catch (err) {
    if (run.status !== 'halted') {
      run.status = 'failed';
      run.stages.push({
        stage: 'AUDIT',
        status: 'error',
        summary: err instanceof Error ? err.message : 'Unexpected cycle failure.',
        durationMs: 0,
      });
    }
  }

  run.completedAt = new Date().toISOString();
  cfg.lastRunAt = run.completedAt;
  cfg.runsInLastHour = countRunsLastHour() + 1;
  db.cycleRuns.unshift(run);
  if (db.cycleRuns.length > 50) db.cycleRuns = db.cycleRuns.slice(0, 50);
  saveDb();

  appendAudit({
    actor: 'Autonomous Cycle',
    subsystem: 'cycle',
    action: `Cycle ${run.id} (${options.trigger}) finished: ${run.status}`,
    level: 1,
    outcome: run.status === 'completed' ? 'allowed' : 'blocked',
    details: `${run.stages.length} stages executed`,
  });

  return run;
}

let schedulerHandle: NodeJS.Timeout | null = null;

export function syncCycleScheduler(): void {
  if (schedulerHandle) {
    clearInterval(schedulerHandle);
    schedulerHandle = null;
  }
  const cfg = getDb().cycleConfig;
  if (!cfg.enabled) return;
  const intervalMs = Math.max(5, cfg.intervalMinutes || 30) * 60 * 1000;
  schedulerHandle = setInterval(() => {
    const db = getDb();
    if (!db.cycleConfig.enabled || db.settings.emergencyStop) return;
    runAutonomousCycle({ trigger: 'scheduled' }).catch(() => {});
  }, intervalMs);
}
