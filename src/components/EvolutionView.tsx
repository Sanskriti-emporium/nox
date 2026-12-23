import { useEffect, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import type {
  AuditIncident,
  AuditRunReport,
  AutonomousCycleRun,
  CycleConfig,
  ImprovementProposal,
  RepairJob,
  TestSuiteResult,
} from '../types/machina.ts';
import {
  Bug,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';

export type EvolutionTab = 'audit' | 'bugs' | 'repairs' | 'improvement';

interface SandboxStatus {
  path: string;
  code: string;
  checksum: string;
  tests: TestSuiteResult;
  healthy: boolean;
}

interface Props {
  activeTab: EvolutionTab;
  emergencyStop: boolean;
  onSelectTab: (tab: EvolutionTab) => void;
  onRefreshOverview: () => void;
}

export function EvolutionView({ activeTab, emergencyStop, onSelectTab, onRefreshOverview }: Props) {
  const [incidents, setIncidents] = useState<AuditIncident[]>([]);
  const [reports, setReports] = useState<AuditRunReport[]>([]);
  const [repairs, setRepairs] = useState<RepairJob[]>([]);
  const [proposals, setProposals] = useState<ImprovementProposal[]>([]);
  const [sandbox, setSandbox] = useState<SandboxStatus | null>(null);
  const [cycleRuns, setCycleRuns] = useState<AutonomousCycleRun[]>([]);
  const [cycleConfig, setCycleConfig] = useState<CycleConfig | null>(null);

  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    try {
      const data = await apiFetch<{
        incidents: AuditIncident[];
        auditReports: AuditRunReport[];
        repairJobs: RepairJob[];
        proposals: ImprovementProposal[];
        sandbox: SandboxStatus;
        cycleRuns: AutonomousCycleRun[];
        cycleConfig: CycleConfig;
      }>('/api/evolution/state');
      setIncidents(data.incidents);
      setReports(data.auditReports);
      setRepairs(data.repairJobs);
      setProposals(data.proposals);
      setSandbox(data.sandbox);
      setCycleRuns(data.cycleRuns);
      setCycleConfig(data.cycleConfig);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load evolution subsystem state.');
    }
  };

  useEffect(() => {
    load();
  }, []);

  const runAction = async (label: string, fn: () => Promise<string>) => {
    setBusy(label);
    setError(null);
    setNotice(null);
    try {
      const msg = await fn();
      setNotice(msg);
      await load();
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : `${label} failed.`);
    } finally {
      setBusy(null);
    }
  };

  const handleRunAudit = () =>
    runAction('audit', async () => {
      const res = await apiFetch<{ report: AuditRunReport }>('/api/evolution/audit', { method: 'POST' });
      return `Audit ${res.report.id} complete: ${res.report.summary}`;
    });

  const handleInjectBug = () =>
    runAction('inject', async () => {
      const res = await apiFetch<{ incident: AuditIncident }>('/api/evolution/bug/inject', { method: 'POST' });
      return `Injected defect into isolated sandbox & filed ${res.incident.id}.`;
    });

  const handleRepair = (incidentId?: string, simulateBadPatch = false) =>
    runAction(simulateBadPatch ? 'rollback' : 'repair', async () => {
      const res = await apiFetch<{ job: RepairJob }>('/api/evolution/repair', {
        method: 'POST',
        body: JSON.stringify({ incidentId, simulateBadPatch }),
      });
      return res.job.rolledBack
        ? `Failed patch automatically rolled back (${res.job.id}). Pre-repair SHA-256 restored verbatim.`
        : `Repair ${res.job.id} verified: ${res.job.diffSummary}`;
    });

  const handleGenerateImprovements = () =>
    runAction('gen_imp', async () => {
      const res = await apiFetch<{ created: ImprovementProposal[] }>('/api/evolution/improvements/generate', {
        method: 'POST',
      });
      return `Ranked improvement backlog updated (${res.created.length} new proposal(s)).`;
    });

  const handleEvaluateProposal = (id: string) =>
    runAction(`eval_${id}`, async () => {
      const res = await apiFetch<{ proposal: ImprovementProposal }>(`/api/evolution/improvements/${id}/evaluate`, {
        method: 'POST',
      });
      return `Evaluated ${res.proposal.id}: ${res.proposal.status}`;
    });

  const handleRunCycle = () =>
    runAction('cycle', async () => {
      const res = await apiFetch<{ run: AutonomousCycleRun }>('/api/cycle/run', { method: 'POST' });
      return `Operating cycle ${res.run.id} completed (${res.run.status}, ${res.run.stages.length} stages).`;
    });

  const updateCycleConfig = async (patch: Partial<CycleConfig>) => {
    setError(null);
    try {
      const res = await apiFetch<{ cycleConfig: CycleConfig }>('/api/cycle/config', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      setCycleConfig(res.cycleConfig);
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update cycle configuration.');
    }
  };

  const openBug = incidents.find((i) => i.category === 'sandbox_bug' && i.repairStatus !== 'repaired_verified');

  const tabs: Array<{ id: EvolutionTab; label: string; icon: typeof ShieldCheck }> = [
    { id: 'audit', label: 'Self-Audit Center', icon: ShieldCheck },
    { id: 'bugs', label: 'Bug Detection', icon: Bug },
    { id: 'repairs', label: 'Autonomous Repair', icon: Wrench },
    { id: 'improvement', label: 'Self-Improvement & Cycle', icon: Sparkles },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#23262E] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#F2EEE4]">Autonomous Audit, Self-Healing & Evolution</h1>
          <p className="text-xs text-[#8C8E96] mt-1">
            All automated code repairs run inside an isolated SHA-256 snapshotted sandbox with automatic rollback on failure. Live production code requires Founder authorization.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#23262E]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`px-4 py-2.5 text-xs inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#C5A059] text-[#C5A059] font-medium'
                  : 'border-transparent text-[#8C8E96] hover:text-[#EAE7E0]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="px-4 py-3 border border-[#C5A059]/40 bg-[#C5A059]/5 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-3 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      {/* TAB: SELF-AUDIT CENTER */}
      {activeTab === 'audit' && (
        <div className="space-y-6">
          <div className="border border-[#23262E] bg-[#101114] p-6 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F2EEE4]">Continuous System Audit</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                Scans source security, dependencies, auth posture, traversal guards, memory conflicts, provider health, resources, backups, predictions, and sandbox integrity.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRunAudit}
              disabled={busy !== null}
              className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] text-[#09090B] text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {busy === 'audit' ? 'Auditing...' : 'Run Full Audit'}
            </button>
          </div>

          {/* Audit Reports */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-5 py-3.5 border-b border-[#23262E] text-sm font-semibold text-[#F2EEE4]">
              Audit Run History ({reports.length})
            </div>
            {reports.length === 0 ? (
              <div className="p-6 text-xs text-[#8C8E96]">No audits executed yet.</div>
            ) : (
              <div className="divide-y divide-[#23262E]">
                {reports.slice(0, 6).map((r) => (
                  <div key={r.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono text-[#C5A059]">{r.id}</span>
                      <span className="text-[#8C8E96] ml-2">({r.trigger})</span>
                      <div className="text-[#EAE7E0] mt-0.5">{r.summary}</div>
                    </div>
                    <div className="font-mono tabular-nums text-[11px] text-[#8C8E96]">
                      {r.checksPassed}P / {r.checksWarned}W / {r.checksFailed}F · {r.durationMs}ms · {formatTime(r.ranAt)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Incidents */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-5 py-3.5 border-b border-[#23262E] text-sm font-semibold text-[#F2EEE4]">
              Recorded Incidents ({incidents.length})
            </div>
            {incidents.length === 0 ? (
              <div className="p-6 text-xs text-[#8C8E96]">No incidents recorded.</div>
            ) : (
              <div className="divide-y divide-[#23262E]">
                {incidents.map((inc) => (
                  <div key={inc.id} className="p-5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[#C5A059]">{inc.id}</span>
                        <span
                          className={`font-mono uppercase ${
                            inc.severity === 'critical' || inc.severity === 'high'
                              ? 'text-red-400'
                              : inc.severity === 'medium'
                                ? 'text-amber-400'
                                : 'text-[#8C8E96]'
                          }`}
                        >
                          {inc.severity}
                        </span>
                        <span className="font-semibold text-[#F2EEE4]">{inc.title}</span>
                      </div>
                      <span className="font-mono text-[#38BDF8]">{inc.repairStatus}</span>
                    </div>
                    <div className="text-[#8C8E96]">Component: <span className="font-mono text-[#EAE7E0]">{inc.component}</span></div>
                    <div className="text-[#B8B5AC]">Evidence: {inc.evidence}</div>
                    <div className="text-[#9B9DA6]">Root cause: {inc.rootCause}</div>
                    <div className="text-[#9B9DA6]">Proposed solution: {inc.proposedSolution}</div>
                    {inc.validationResults && (
                      <div className="text-emerald-400 font-mono">Validation: {inc.validationResults}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: BUG DETECTION */}
      {activeTab === 'bugs' && (
        <div className="space-y-6">
          <div className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#F2EEE4]">Isolated Sandbox Target Monitor</h2>
                <p className="text-xs font-mono text-[#8C8E96] mt-0.5">
                  {sandbox?.path} · sha256:{sandbox?.checksum.slice(0, 16)}
                </p>
              </div>
              <span
                className={`font-mono text-xs uppercase ${sandbox?.healthy ? 'text-emerald-400' : 'text-red-400'}`}
              >
                {sandbox?.healthy ? 'Healthy' : `${sandbox?.tests.failed ?? 0} Failing`}
              </span>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleInjectBug}
                disabled={busy !== null}
                className="px-4 py-2 border border-amber-500/50 hover:bg-amber-950/30 text-xs text-amber-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Bug className="w-3.5 h-3.5" />
                {busy === 'inject' ? 'Injecting...' : 'Inject Deliberate Test Bug'}
              </button>
              <button
                type="button"
                onClick={() => onSelectTab('repairs')}
                className="px-4 py-2 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] cursor-pointer"
              >
                Open Autonomous Repair Center
              </button>
            </div>

            {sandbox && (
              <div className="border border-[#23262E] bg-[#09090B] divide-y divide-[#23262E] text-xs font-mono">
                {sandbox.tests.details.map((t) => (
                  <div key={t.name} className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[#EAE7E0]">{t.name}</span>
                    <span className={t.ok ? 'text-emerald-400' : 'text-red-400'}>
                      {t.ok ? 'PASS' : 'FAIL'} · {t.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: AUTONOMOUS REPAIR */}
      {activeTab === 'repairs' && (
        <div className="space-y-6">
          <div className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F2EEE4]">Isolated Self-Healing Pipeline</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                Creates an isolated worktree snapshot, applies candidate patch, runs unit + security checks, promotes only when all assertions pass, and auto-rolls back with SHA-256 verification on any failure.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => handleRepair(openBug?.id, false)}
                disabled={emergencyStop || busy !== null}
                className="px-4 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] disabled:text-[#6B6D75] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5" />
                {busy === 'repair' ? 'Repairing...' : 'Repair Sandbox Bug (Isolated)'}
              </button>
              <button
                type="button"
                onClick={() => handleRepair(openBug?.id, true)}
                disabled={emergencyStop || busy !== null}
                className="px-4 py-2.5 border border-red-500/40 hover:bg-red-950/30 disabled:opacity-50 text-xs text-red-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {busy === 'rollback' ? 'Testing Rollback...' : 'Test Failed Repair & Auto-Rollback'}
              </button>
            </div>
          </div>

          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-5 py-3.5 border-b border-[#23262E] text-sm font-semibold text-[#F2EEE4]">
              Repair & Rollback Ledger ({repairs.length})
            </div>
            {repairs.length === 0 ? (
              <div className="p-6 text-xs text-[#8C8E96]">
                No repair jobs executed yet. Inject a test bug in Bug Detection, then run Repair or Test Auto-Rollback.
              </div>
            ) : (
              <div className="divide-y divide-[#23262E]">
                {repairs.map((r) => (
                  <div key={r.id} className="p-5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[#C5A059]">{r.id}</span>
                        <span className="font-mono text-[#8C8E96] ml-2">branch: {r.branchLabel}</span>
                      </div>
                      <span
                        className={`font-mono uppercase ${
                          r.status === 'repaired_verified' ? 'text-emerald-400' : 'text-amber-400'
                        }`}
                      >
                        {r.status}
                      </span>
                    </div>
                    <div className="text-[#EAE7E0]">{r.diffSummary}</div>
                    <div className="text-[#8C8E96]">Root cause: {r.rootCause}</div>
                    <div className="font-mono text-[11px] text-[#8C8E96]">
                      pre: {r.preChecksum.slice(0, 12)} · post: {r.postChecksum.slice(0, 12)}
                      {r.restoredChecksum ? ` · restored: ${r.restoredChecksum.slice(0, 12)} (verified match)` : ''}
                    </div>
                    {r.rollbackReason && <div className="text-amber-300">{r.rollbackReason}</div>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: SELF-IMPROVEMENT & 11-STAGE AUTONOMOUS CYCLE */}
      {activeTab === 'improvement' && (
        <div className="space-y-6">
          {/* Controlled Operating Cycle */}
          <div className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#F2EEE4]">11-Stage Autonomous Operating Cycle</h2>
                <p className="text-xs text-[#8C8E96] mt-0.5 font-mono">
                  OBSERVE → COLLECT → UNDERSTAND → REMEMBER → ANALYZE → PREDICT → PLAN → ACT → AUDIT → EVALUATE → IMPROVE
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunCycle}
                disabled={emergencyStop || busy !== null}
                className="px-4 py-2 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {busy === 'cycle' ? 'Running Cycle...' : 'Run Operating Cycle Now'}
              </button>
            </div>

            {cycleConfig && (
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-[#23262E] text-xs">
                <label className="flex items-center gap-2 text-[#EAE7E0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cycleConfig.enabled}
                    onChange={(e) => updateCycleConfig({ enabled: e.target.checked })}
                    className="accent-[#C5A059]"
                  />
                  Scheduled auto-cycle
                </label>
                <label className="flex items-center gap-2 text-[#EAE7E0] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cycleConfig.autoRepairLowRisk}
                    onChange={(e) => updateCycleConfig({ autoRepairLowRisk: e.target.checked })}
                    className="accent-[#C5A059]"
                  />
                  Auto-repair low-risk sandbox
                </label>
                <label className="flex items-center gap-2 text-[#8C8E96]">
                  <span>Interval (min)</span>
                  <input
                    type="number"
                    min={5}
                    max={240}
                    value={cycleConfig.intervalMinutes}
                    onChange={(e) => updateCycleConfig({ intervalMinutes: Number(e.target.value) })}
                    className="w-16 bg-[#09090B] border border-[#2A2E38] px-2 py-1 font-mono text-[#EAE7E0]"
                  />
                </label>
                <div className="text-[#8C8E96] font-mono self-center">
                  Rate cap: {cycleConfig.runsInLastHour}/{cycleConfig.maxCyclesPerHour} per hr
                </div>
              </div>
            )}

            {cycleRuns[0] && (
              <div className="border border-[#23262E] bg-[#09090B] p-4 space-y-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-[#C5A059]">Latest Run: {cycleRuns[0].id} ({cycleRuns[0].trigger})</span>
                  <span className="text-emerald-400 uppercase">{cycleRuns[0].status}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11px] font-mono">
                  {cycleRuns[0].stages.map((st, idx) => (
                    <div key={`${st.stage}-${idx}`} className="flex items-start justify-between gap-2 text-[#B8B5AC]">
                      <span className="text-[#38BDF8] shrink-0">{st.stage}</span>
                      <span className="text-right truncate" title={st.summary}>{st.summary}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Ranked Improvement Proposals */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-5 py-4 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-[#F2EEE4]">Self-Improvement Backlog (Ranked by Benefit/Risk)</h3>
                <p className="text-xs text-[#8C8E96]">Changes count as successful only when measurable sandbox benchmarks confirm improvement.</p>
              </div>
              <button
                type="button"
                onClick={handleGenerateImprovements}
                disabled={busy !== null}
                className="px-3.5 py-1.5 border border-[#C5A059]/60 hover:bg-[#C5A059]/10 text-xs text-[#C5A059] cursor-pointer"
              >
                Generate Ranked Proposals
              </button>
            </div>
            {proposals.length === 0 ? (
              <div className="p-6 text-xs text-[#8C8E96]">Click Generate Ranked Proposals to analyze live system metrics.</div>
            ) : (
              <div className="divide-y divide-[#23262E]">
                {proposals.map((p) => (
                  <div key={p.id} className="p-5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <span className="font-mono text-[#C5A059]">{p.id}</span>
                        <span className="font-semibold text-[#F2EEE4] ml-2">{p.title}</span>
                      </div>
                      <div className="font-mono tabular-nums text-[#38BDF8]">
                        Rank {p.priorityScore} · {p.status}
                      </div>
                    </div>
                    <p className="text-[#B8B5AC]">{p.rationale}</p>
                    <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] font-mono text-[#8C8E96]">
                      <span>
                        Benefit {p.expectedBenefit}/10 · Conf {p.confidencePct}% · Cost {p.costScore}/10 · Risk {p.riskScore}/10 · Baseline: {p.baselineMetric}
                      </span>
                      {!p.requiresFounderApproval && p.status !== 'verified_improved' && (
                        <button
                          type="button"
                          onClick={() => handleEvaluateProposal(p.id)}
                          disabled={busy !== null}
                          className="text-[#C5A059] hover:text-[#DFC080] cursor-pointer"
                        >
                          Evaluate in Sandbox
                        </button>
                      )}
                      {p.requiresFounderApproval && (
                        <span className="text-amber-400">Founder approval required</span>
                      )}
                    </div>
                    {p.measuredResult && (
                      <div className="text-emerald-400 font-mono">{p.measuredResult}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
