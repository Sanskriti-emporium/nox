import type { ModuleId, OverviewPayload } from '../types/machina.ts';
import { formatBytes, formatTime, formatUptime } from '../lib/api.ts';
import { ArrowRight, AlertTriangle, ShieldAlert } from 'lucide-react';

interface Props {
  overview: OverviewPayload | null;
  loading: boolean;
  onNavigate: (module: ModuleId) => void;
  onOpenAuth: () => void;
}

const MEMORY_LABELS: Record<string, string> = {
  working: 'Working',
  short_term: 'Short-Term',
  long_term: 'Long-Term',
  episodic: 'Episodic',
  semantic: 'Semantic',
  procedural: 'Procedural',
  institutional: 'Institutional',
};

export function CommandCenter({ overview, loading, onNavigate, onOpenAuth }: Props) {
  if (loading && !overview) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-56 bg-[#101114] border border-[#23262E]" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-px bg-[#23262E]">
          {[1, 2, 3, 4].map((k) => (
            <div key={k} className="h-28 bg-[#101114]" />
          ))}
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="border border-[#23262E] bg-[#101114] p-8 text-sm text-[#8C8E96]">
        Unable to load command overview from server.
      </div>
    );
  }

  const memPct = Math.round((overview.metrics.memUsedBytes / Math.max(overview.metrics.memTotalBytes, 1)) * 100);
  const activeAgents = overview.agents.filter((a) => a.status === 'active').length;
  const haltedAgents = overview.agents.filter((a) => a.status === 'halted').length;
  const passedTasks = overview.tasks.filter((t) => t.status === 'PASSED').length;
  const blockedTasks = overview.tasks.filter((t) => t.status === 'BLOCKED').length;

  return (
    <div className="space-y-8">
      {/* Architectural Hero Focal Anchor */}
      <section className="relative overflow-hidden border border-[#23262E] bg-[#101114] min-h-[230px] flex items-center">
        <img
          src="/src/assets/images/command_backdrop_1798026735242.jpg"
          alt="ATLIERS architectural command slate"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#09090B]/95 via-[#09090B]/80 to-[#09090B]/40" />
        <div className="relative z-10 w-full p-8 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
          <div className="max-w-2xl space-y-3">
            <p className="text-xs tracking-[0.18em] text-[#C5A059] font-medium">
              ATLIERS · Institutional Intelligence Core · Founder {overview.settings.founderName}
            </p>
            <h1 className="font-display-serif text-3xl lg:text-4xl font-semibold tracking-wide text-[#F4F1EA] [text-wrap:balance]">
              Capodecina Machina
            </h1>
            <p className="text-sm text-[#B8B5AC] leading-relaxed max-w-xl">
              Unified command architecture coordinating persistent 7-category memory, multi-agent execution, grounded web research, voice control, and 5-level institutional governance.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => onNavigate('conversation')}
                className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] text-[#09090B] text-xs font-semibold tracking-wide transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Open Command Console
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onNavigate('agents')}
                className="px-5 py-2.5 border border-[#353944] hover:border-[#C5A059]/60 bg-[#09090B]/60 text-[#EAE7E0] text-xs font-medium tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Launch Agent Mission
              </button>
              {!overview.auth.authenticated && (
                <button
                  onClick={onOpenAuth}
                  className="px-4 py-2.5 text-xs text-[#C5A059] hover:text-[#DFC080] underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {overview.auth.isClaimed ? 'Founder Sign In' : 'Claim Founder Passcode'}
                </button>
              )}
            </div>
          </div>

          <div className="hidden lg:flex shrink-0 items-center justify-center w-40 h-40">
            <img
              src="/assets/aistudio/image_0936d4cb.png"
              alt="CAPODECINA MACHINA logo"
              className="w-full h-full object-contain"
            />
          </div>
        </div>
      </section>

      {/* Emergency Stop or Pending Alerts Banner */}
      {overview.emergencyStop && (
        <div className="border border-red-500/40 bg-red-950/30 p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-red-200">
            <ShieldAlert className="w-4 h-4 text-red-400 shrink-0" />
            <span>
              <strong>Emergency Stop Engaged.</strong> All AI calls, agent missions, and workspace writes are locked until disarmed by the Founder.
            </span>
          </div>
          <button
            onClick={() => onNavigate('security')}
            className="px-3 py-1.5 border border-red-400/50 text-xs text-red-100 hover:bg-red-900/40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Review Controls
          </button>
        </div>
      )}

      {(overview.pendingApprovals > 0 || overview.conflictingMemories > 0) && !overview.emergencyStop && (
        <div className="border border-[#C5A059]/35 bg-[#C5A059]/5 px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-3 text-[#EAE7E0]">
            <AlertTriangle className="w-4 h-4 text-[#C5A059] shrink-0" />
            <span>
              {overview.pendingApprovals > 0 && `${overview.pendingApprovals} sensitive approval request(s) awaiting Founder decision`}
              {overview.pendingApprovals > 0 && overview.conflictingMemories > 0 && ' · '}
              {overview.conflictingMemories > 0 && `${overview.conflictingMemories} conflicting memory record(s) flagged for review`}
            </span>
          </div>
          <div className="flex items-center gap-4">
            {overview.pendingApprovals > 0 && (
              <button onClick={() => onNavigate('security')} className="text-[#C5A059] hover:text-[#DFC080] font-medium cursor-pointer">
                Open Approvals
              </button>
            )}
            {overview.conflictingMemories > 0 && (
              <button onClick={() => onNavigate('memory')} className="text-[#38BDF8] hover:text-sky-300 font-medium cursor-pointer">
                Resolve Memory
              </button>
            )}
          </div>
        </div>
      )}

      {/* Primary Live Readout Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#23262E] bg-[#101114] divide-y lg:divide-y-0 lg:divide-x divide-[#23262E]">
        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#8C8E96]">Active Intelligence Model</p>
          <p className="font-mono text-base font-medium text-[#EAE7E0] truncate">{overview.activeModel}</p>
          <p className="text-xs text-[#8C8E96]">
            {overview.geminiConfigured ? 'Cloud key configured' : 'API key missing'}
          </p>
        </div>

        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#8C8E96]">Memory Records</p>
          <p className="font-mono text-2xl font-medium text-[#EAE7E0] tabular-nums">{overview.memoryTotal}</p>
          <p className="text-xs text-[#8C8E96] tabular-nums">
            7 categories · {overview.conflictingMemories} conflict(s)
          </p>
        </div>

        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#8C8E96]">Agent Roster</p>
          <p className="font-mono text-2xl font-medium text-[#EAE7E0] tabular-nums">
            {activeAgents} / {overview.agents.length}
          </p>
          <p className="text-xs text-[#8C8E96] tabular-nums">
            {haltedAgents > 0 ? `${haltedAgents} halted` : 'Active · rest nominal'}
          </p>
        </div>

        <div className="p-6 space-y-1.5">
          <p className="text-xs text-[#8C8E96]">Host Memory (Runtime)</p>
          <p className="font-mono text-2xl font-medium text-[#38BDF8] tabular-nums">{memPct}%</p>
          <p className="text-xs text-[#8C8E96] tabular-nums">
            {formatBytes(overview.metrics.memUsedBytes)} / {formatBytes(overview.metrics.memTotalBytes)}
          </p>
        </div>
      </section>

      {/* ORACLE & Autonomous Evolution Live Strip */}
      {overview.oracleSummary && (
        <section className="grid grid-cols-2 lg:grid-cols-4 border border-[#23262E] bg-[#101114] divide-y lg:divide-y-0 lg:divide-x divide-[#23262E]">
          <button
            onClick={() => onNavigate('world')}
            className="p-5 text-left hover:bg-[#15171C] transition-colors cursor-pointer space-y-1"
          >
            <p className="text-xs text-[#8C8E96]">ORACLE Signals</p>
            <p className="font-mono text-xl font-medium text-[#EAE7E0] tabular-nums">
              {overview.oracleSummary.eventCount}
            </p>
            <p className="text-[11px] text-[#38BDF8]">Open World Intelligence →</p>
          </button>

          <button
            onClick={() => onNavigate('oracle')}
            className="p-5 text-left hover:bg-[#15171C] transition-colors cursor-pointer space-y-1"
          >
            <p className="text-xs text-[#8C8E96]">Forecasts / Brier</p>
            <p className="font-mono text-xl font-medium text-[#C5A059] tabular-nums">
              {overview.oracleSummary.forecastCount}{' '}
              <span className="text-xs text-[#8C8E96]">
                · {overview.oracleSummary.avgBrierScore !== null ? overview.oracleSummary.avgBrierScore.toFixed(3) : '—'}
              </span>
            </p>
            <p className="text-[11px] text-[#8C8E96]">
              {overview.oracleSummary.pendingForecasts} pending outcome
            </p>
          </button>

          <button
            onClick={() => onNavigate('audit')}
            className="p-5 text-left hover:bg-[#15171C] transition-colors cursor-pointer space-y-1"
          >
            <p className="text-xs text-[#8C8E96]">Open Incidents</p>
            <p
              className={`font-mono text-xl font-medium tabular-nums ${
                overview.oracleSummary.openIncidents > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {overview.oracleSummary.openIncidents}
            </p>
            <p className="text-[11px] text-[#8C8E96]">Self-Audit Center →</p>
          </button>

          <button
            onClick={() => onNavigate('repairs')}
            className="p-5 text-left hover:bg-[#15171C] transition-colors cursor-pointer space-y-1"
          >
            <p className="text-xs text-[#8C8E96]">Isolated Repairs</p>
            <p className="font-mono text-xl font-medium text-[#EAE7E0] tabular-nums">
              {overview.oracleSummary.verifiedRepairs}{' '}
              <span className="text-xs text-[#8C8E96]">
                / {overview.oracleSummary.rolledBackRepairs} rolled back
              </span>
            </p>
            <p className="text-[11px] text-[#8C8E96]">
              Auto-cycle {overview.oracleSummary.cycleEnabled ? 'ON' : 'Manual'}
            </p>
          </button>
        </section>
      )}

      {/* Main Split: Providers + Runtime + Memory Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-7 space-y-6">
          {/* Provider Registry */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Model Provider Registry</h2>
              <button onClick={() => onNavigate('models')} className="text-xs text-[#C5A059] hover:text-[#DFC080] cursor-pointer">
                Manage
              </button>
            </div>
            <div className="divide-y divide-[#23262E]">
              {overview.providers.map((p) => (
                <div key={p.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-medium text-[#EAE7E0]">{p.name}</div>
                    <div className="text-xs text-[#8C8E96] mt-0.5">
                      {p.type === 'cloud' ? 'Cloud' : 'Local'} · {p.activeModel}
                      {p.lastLatencyMs ? ` · ${p.lastLatencyMs}ms` : ''}
                    </div>
                  </div>
                  <div className="text-xs font-mono tabular-nums">
                    <span
                      className={
                        p.status === 'healthy'
                          ? 'text-emerald-400'
                          : p.status === 'degraded'
                            ? 'text-amber-400'
                            : 'text-[#8C8E96]'
                      }
                    >
                      {p.status.toUpperCase()}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Governance & Execution Audit */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Recent Audit Activity</h2>
              <button onClick={() => onNavigate('logs')} className="text-xs text-[#C5A059] hover:text-[#DFC080] cursor-pointer">
                Full Log
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#23262E] text-[#8C8E96]">
                  <tr>
                    <th className="py-2.5 px-6 font-medium">Action</th>
                    <th className="py-2.5 px-4 font-medium">Subsystem</th>
                    <th className="py-2.5 px-4 font-medium">Level</th>
                    <th className="py-2.5 px-4 font-medium">Outcome</th>
                    <th className="py-2.5 px-6 font-medium text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23262E]">
                  {overview.recentAudit.slice(0, 6).map((a) => (
                    <tr key={a.id} className="hover:bg-[#15171C] transition-colors">
                      <td className="py-3 px-6 text-[#EAE7E0] max-w-[260px] truncate">{a.action}</td>
                      <td className="py-3 px-4 text-[#8C8E96]">{a.subsystem}</td>
                      <td className="py-3 px-4 font-mono tabular-nums text-[#8C8E96]">L{a.level}</td>
                      <td className="py-3 px-4 font-mono text-[11px]">
                        <span
                          className={
                            a.outcome === 'allowed' || a.outcome === 'approved'
                              ? 'text-emerald-400'
                              : a.outcome === 'queued'
                                ? 'text-[#C5A059]'
                                : 'text-red-400'
                          }
                        >
                          {a.outcome}
                        </span>
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-[#8C8E96] whitespace-nowrap">
                        {formatTime(a.timestamp)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5 space-y-6">
          {/* Memory Taxonomy Breakdown */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Memory Architecture</h2>
              <button onClick={() => onNavigate('memory')} className="text-xs text-[#C5A059] hover:text-[#DFC080] cursor-pointer">
                Explore
              </button>
            </div>
            <div className="p-6 space-y-3">
              {Object.entries(overview.memoryCounts).map(([cat, count]) => {
                const pct = Math.min(100, Math.round((count / Math.max(overview.memoryTotal, 1)) * 100));
                return (
                  <div key={cat} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[#C8C5BD]">{MEMORY_LABELS[cat] || cat}</span>
                      <span className="font-mono tabular-nums text-[#8C8E96]">{count}</span>
                    </div>
                    <div className="h-1 bg-[#1A1D24] overflow-hidden">
                      <div className="h-full bg-[#C5A059]/80" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Hardware & Milestone Snapshot */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Runtime & Hardware State</h2>
              <button onClick={() => onNavigate('monitoring')} className="text-xs text-[#C5A059] hover:text-[#DFC080] cursor-pointer">
                Telemetry
              </button>
            </div>
            <dl className="divide-y divide-[#23262E] text-xs">
              <div className="px-6 py-3 flex justify-between gap-4">
                <dt className="text-[#8C8E96]">Active Runtime</dt>
                <dd className="text-[#EAE7E0] text-right">{overview.metrics.runtimeMode}</dd>
              </div>
              <div className="px-6 py-3 flex justify-between gap-4">
                <dt className="text-[#8C8E96]">CPU / Uptime</dt>
                <dd className="font-mono tabular-nums text-[#EAE7E0] text-right">
                  {overview.metrics.cpuCores} cores · {formatUptime(overview.metrics.uptimeSeconds)}
                </dd>
              </div>
              <div className="px-6 py-3 flex justify-between gap-4">
                <dt className="text-[#8C8E96]">GPU / VRAM</dt>
                <dd className="text-[#8C8E96] text-right max-w-[210px]">{overview.metrics.gpuStatus}</dd>
              </div>
              <div className="px-6 py-3 flex justify-between gap-4">
                <dt className="text-[#8C8E96]">Milestone Matrix</dt>
                <dd className="font-mono tabular-nums text-[#EAE7E0] text-right">
                  {passedTasks} passed · {blockedTasks} blocked · {overview.tasks.length} total
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
}
