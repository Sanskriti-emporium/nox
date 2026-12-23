import fs from 'fs';
import path from 'path';
import os from 'os';
import { appendAudit, getDb, isAuthClaimed, listBackups, makeId, saveDb } from './store.ts';
import { computePredictionAccuracy } from './oracle.ts';
import { getSandboxStatus } from './evolution.ts';
import { isGeminiConfigured } from './gemini.ts';
import { resolveSafePath } from './workspace.ts';
import type { AuditIncident, AuditRunReport } from '../src/types/machina.ts';

function scanSourceFilesForIssues(): { filesScanned: number; findings: string[] } {
  const roots = ['src', 'server'];
  const findings: string[] = [];
  let filesScanned = 0;

  const walk = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(ts|tsx|js)$/.test(entry.name)) {
        filesScanned += 1;
        const txt = fs.readFileSync(full, 'utf8');
        if (/dangerouslySetInnerHTML\s*=/.test(txt)) {
          findings.push(`${full}: contains dangerouslySetInnerHTML`);
        }
        if (/AIza[0-9A-Za-z_-]{30,}/.test(txt)) {
          findings.push(`${full}: potential hardcoded API key pattern`);
        }
      }
    }
  };

  for (const r of roots) walk(path.resolve(process.cwd(), r));
  return { filesScanned, findings };
}

function addIncidentIfNotOpen(
  partial: Omit<AuditIncident, 'id' | 'timestamp' | 'repairStatus'>
): boolean {
  const db = getDb();
  const duplicate = db.auditIncidents.find(
    (i) => i.title === partial.title && (i.repairStatus === 'open' || i.repairStatus === 'proposal_ready' || i.repairStatus === 'awaiting_approval')
  );
  if (duplicate) return false;
  db.auditIncidents.unshift({
    ...partial,
    id: `INC-${makeId('').slice(1, 7).toUpperCase()}`,
    timestamp: new Date().toISOString(),
    repairStatus: partial.riskTier === 'founder_approval_required' ? 'awaiting_approval' : 'proposal_ready',
  });
  return true;
}

export function runAutonomousAudit(trigger: AuditRunReport['trigger'] = 'manual'): {
  report: AuditRunReport;
  incidents: AuditIncident[];
} {
  const start = Date.now();
  const db = getDb();
  let passed = 0;
  let warned = 0;
  let failed = 0;
  let incidentsCreated = 0;

  // 1. Source code security scan
  const scan = scanSourceFilesForIssues();
  if (scan.findings.length === 0) {
    passed += 1;
  } else {
    failed += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'critical',
        category: 'source_code',
        component: 'Application Source',
        title: `Source security scan flagged ${scan.findings.length} finding(s)`,
        evidence: scan.findings.slice(0, 5).join('; '),
        reproductionSteps: 'Run Self-Audit Center source scanner.',
        rootCause: 'Unsafe HTML binding or credential pattern detected in source files.',
        proposedSolution: 'Review flagged files and remove hardcoded credentials or unsafe HTML sinks.',
        riskTier: 'founder_approval_required',
      })
    ) {
      incidentsCreated += 1;
    }
  }

  // 2. Dependencies manifest check
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
    };
    const depCount = Object.keys(pkg.dependencies ?? {}).length;
    if (depCount > 0) passed += 1;
    else warned += 1;
  } catch {
    failed += 1;
  }

  // 3. Security & Founder Auth posture
  if (isAuthClaimed()) {
    passed += 1;
  } else {
    warned += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'medium',
        category: 'security',
        component: 'Founder Authentication',
        title: 'Founder passcode has not yet been claimed',
        evidence: 'auth.isClaimed is false; privileged governance actions are unclaimed.',
        reproductionSteps: 'Inspect Security Monitor > Founder Authentication state.',
        rootCause: 'First-run passcode claim has not been completed.',
        proposedSolution: 'Click Claim Passcode in the top header to enable scrypt-protected Founder verification.',
        riskTier: 'founder_approval_required',
      })
    ) {
      incidentsCreated += 1;
    }
  }

  // 4. Sandbox path traversal check
  let traversalBlocked = false;
  try {
    resolveSafePath('../../etc/passwd');
  } catch {
    traversalBlocked = true;
  }
  if (traversalBlocked) passed += 1;
  else {
    failed += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'critical',
        category: 'permissions',
        component: 'Workspace Sandbox',
        title: 'Path traversal check failed to reject escape sequence',
        evidence: 'resolveSafePath("../../etc/passwd") did not throw.',
        reproductionSteps: 'Invoke resolveSafePath("../../etc/passwd").',
        rootCause: 'Boundary guard regression.',
        proposedSolution: 'Enforce path.resolve prefix + path.sep boundary check.',
        riskTier: 'founder_approval_required',
      })
    ) {
      incidentsCreated += 1;
    }
  }

  // 5. Database & Memory quality check
  const conflictCount = db.memories.filter((m) => m.episteme === 'conflicting').length;
  if (Array.isArray(db.agents) && db.agents.length >= 10 && Array.isArray(db.memories)) {
    passed += 1;
  } else {
    failed += 1;
  }
  if (conflictCount > 0) {
    warned += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'low',
        category: 'memory',
        component: 'Institutional Memory',
        title: `${conflictCount} conflicting memory entry/entries require review`,
        evidence: `Memory store contains ${conflictCount} record(s) tagged conflicting.`,
        reproductionSteps: 'Open Institutional Memory and filter by episteme = conflicting.',
        rootCause: 'New fact contradicted an existing record.',
        proposedSolution: 'Review conflicting entries and verify the authoritative version as Founder.',
        riskTier: 'low_reversible',
      })
    ) {
      incidentsCreated += 1;
    }
  } else {
    passed += 1;
  }

  // 6. AI Provider Health & Model Performance
  if (isGeminiConfigured()) passed += 1;
  else warned += 1;

  const recentUsage = db.modelUsage.slice(0, 50);
  const errorCount = recentUsage.filter((u) => u.status === 'error' || u.status === 'timeout').length;
  const errorRatePct = recentUsage.length > 0 ? Number(((errorCount / recentUsage.length) * 100).toFixed(1)) : 0;
  const avgLatencyMs =
    recentUsage.length > 0
      ? Math.round(recentUsage.reduce((a, u) => a + u.latencyMs, 0) / recentUsage.length)
      : 0;
  if (errorRatePct > 25 && recentUsage.length >= 4) {
    warned += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'medium',
        category: 'model_perf',
        component: 'Provider Routing',
        title: `Elevated model error rate (${errorRatePct}%) across last ${recentUsage.length} calls`,
        evidence: `${errorCount} error/timeout calls recorded.`,
        reproductionSteps: 'Inspect Models & Providers usage log.',
        rootCause: 'Unreachable endpoint, rate limit, or timeout threshold.',
        proposedSolution: 'Verify provider endpoint health and enable hybrid failover.',
        riskTier: 'low_reversible',
      })
    ) {
      incidentsCreated += 1;
    }
  } else {
    passed += 1;
  }

  // 7. System Resource Utilization
  const memTotal = os.totalmem();
  const memUsed = memTotal - os.freemem();
  const memUsedPct = Number(((memUsed / Math.max(1, memTotal)) * 100).toFixed(1));
  if (memUsedPct < 92) passed += 1;
  else warned += 1;

  // 8. Backup integrity check
  const backups = listBackups();
  if (backups.length > 0) passed += 1;
  else warned += 1;

  // 9. Prediction Accuracy check
  const acc = computePredictionAccuracy();
  if (acc.avgBrierScore !== null && acc.avgBrierScore > 0.3) {
    warned += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'medium',
        category: 'prediction',
        component: 'ORACLE Forecasting',
        title: `ORACLE Brier score (${acc.avgBrierScore}) indicates under-calibrated forecasts`,
        evidence: `Measured across ${acc.resolvedCount} resolved forecast(s).`,
        reproductionSteps: 'Open Prediction Accuracy module.',
        rootCause: 'Overconfident probability estimates or limited evidence.',
        proposedSolution: 'Widen confidence intervals and gather additional cited sources per forecast.',
        riskTier: 'low_reversible',
      })
    ) {
      incidentsCreated += 1;
    }
  } else {
    passed += 1;
  }

  // 10. Isolated Sandbox target module check
  const sandbox = getSandboxStatus();
  if (sandbox.healthy) {
    passed += 1;
  } else {
    failed += 1;
    if (
      addIncidentIfNotOpen({
        severity: 'high',
        category: 'sandbox_bug',
        component: sandbox.path,
        title: 'Sandbox calibration module failing regression assertions',
        evidence: `${sandbox.tests.failed} failed test(s) detected in isolated sandbox.`,
        reproductionSteps: 'Inspect Bug Detection module and run sandbox tests.',
        rootCause: 'Logic regression in confidence_calibrator.js.',
        proposedSolution: 'Launch isolated self-healing repair from Autonomous Repair Center.',
        riskTier: 'low_reversible',
      })
    ) {
      incidentsCreated += 1;
    }
  }

  const report: AuditRunReport = {
    id: `AUD-${makeId('').slice(1, 7).toUpperCase()}`,
    ranAt: new Date().toISOString(),
    trigger,
    checksPassed: passed,
    checksWarned: warned,
    checksFailed: failed,
    incidentsCreated,
    durationMs: Date.now() - start,
    summary: `Scanned ${scan.filesScanned} source files. ${passed} passed, ${warned} warned, ${failed} failed. ${incidentsCreated} new incident(s) filed.`,
    metricsSnapshot: {
      memUsedPct,
      errorRatePct,
      avgLatencyMs,
      memoryTotal: db.memories.length,
      memoryConflicts: conflictCount,
      backupsCount: backups.length,
      avgBrierScore: acc.avgBrierScore,
    },
  };

  db.auditReports.unshift(report);
  if (db.auditReports.length > 100) db.auditReports = db.auditReports.slice(0, 100);
  saveDb();

  appendAudit({
    actor: 'Autonomous Audit Engine',
    subsystem: 'audit',
    action: `Completed ${trigger} audit (${report.id})`,
    level: 0,
    outcome: failed > 0 ? 'queued' : 'allowed',
    details: report.summary,
  });

  return { report, incidents: db.auditIncidents };
}
