import { useEffect, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import type { AuditLogEntry } from '../types/machina.ts';
import { Play } from 'lucide-react';

interface DiagCheck {
  name: string;
  status: 'PASSED' | 'FAILED' | 'BLOCKED';
  details: string;
  durationMs: number;
}

export function LogsDiagnosticsView() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [checks, setChecks] = useState<DiagCheck[]>([]);
  const [running, setRunning] = useState(false);
  const [filter, setFilter] = useState('');

  const loadLogs = async () => {
    const data = await apiFetch<{ auditLogs: AuditLogEntry[] }>('/api/logs');
    setLogs(data.auditLogs);
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const runDiagnostics = async () => {
    setRunning(true);
    try {
      const res = await apiFetch<{ checks: DiagCheck[] }>('/api/diagnostics/run', { method: 'POST' });
      setChecks(res.checks);
      await loadLogs();
    } finally {
      setRunning(false);
    }
  };

  const filtered = filter.trim()
    ? logs.filter(
        (l) =>
          l.action.toLowerCase().includes(filter.toLowerCase()) ||
          l.subsystem.toLowerCase().includes(filter.toLowerCase()) ||
          l.actor.toLowerCase().includes(filter.toLowerCase())
      )
    : logs;

  return (
    <div className="space-y-8">
      <div className="border border-[#23262E] bg-[#101114]">
        <div className="px-6 py-4 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-[#EAE7E0]">Automated Diagnostic Suite</h2>
            <p className="text-xs text-[#8C8E96] mt-0.5">
              Executes live checks against persistent storage, sandbox traversal guards, memory conflict detection, SHA-256 backups, and Gemini connectivity.
            </p>
          </div>
          <button
            onClick={runDiagnostics}
            disabled={running}
            className="px-4 py-2 bg-[#C5A059] hover:bg-[#DFC080] disabled:opacity-50 text-[#09090B] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Checks...' : 'Run Diagnostic Suite'}
          </button>
        </div>

        {checks.length > 0 && (
          <div className="divide-y divide-[#23262E] text-xs">
            {checks.map((c) => (
              <div key={c.name} className="px-6 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-[#EAE7E0] font-medium">{c.name}</div>
                  <div className="text-[#8C8E96] mt-0.5">{c.details}</div>
                </div>
                <div className="font-mono tabular-nums shrink-0 flex items-center gap-3">
                  <span className="text-[#8C8E96]">{c.durationMs}ms</span>
                  <span
                    className={
                      c.status === 'PASSED'
                        ? 'text-emerald-400'
                        : c.status === 'FAILED'
                          ? 'text-red-400'
                          : 'text-[#C5A059]'
                    }
                  >
                    {c.status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border border-[#23262E] bg-[#101114]">
        <div className="px-6 py-4 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#EAE7E0]">Append-Only Audit Log ({filtered.length})</h3>
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by action, subsystem, actor..."
            className="bg-[#09090B] border border-[#2A2E38] px-3 py-1.5 text-xs text-[#EAE7E0] w-64"
          />
        </div>
        <div className="overflow-x-auto max-h-[480px]">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#23262E] text-[#8C8E96] sticky top-0 bg-[#101114]">
              <tr>
                <th className="py-2.5 px-6 font-medium">Timestamp</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Subsystem</th>
                <th className="py-2.5 px-4 font-medium">Action & Details</th>
                <th className="py-2.5 px-4 font-medium">Level</th>
                <th className="py-2.5 px-6 font-medium text-right">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23262E]">
              {filtered.map((l) => (
                <tr key={l.id} className="hover:bg-[#15171C]">
                  <td className="py-2.5 px-6 font-mono tabular-nums text-[#8C8E96] whitespace-nowrap">
                    {formatTime(l.timestamp)}
                  </td>
                  <td className="py-2.5 px-4 text-[#EAE7E0] whitespace-nowrap">{l.actor}</td>
                  <td className="py-2.5 px-4 text-[#8C8E96]">{l.subsystem}</td>
                  <td className="py-2.5 px-4">
                    <div className="text-[#EAE7E0]">{l.action}</div>
                    {l.details && <div className="text-[11px] text-[#8C8E96] mt-0.5">{l.details}</div>}
                  </td>
                  <td className="py-2.5 px-4 font-mono tabular-nums text-[#8C8E96]">L{l.level}</td>
                  <td className="py-2.5 px-6 text-right font-mono text-[11px]">
                    <span
                      className={
                        l.outcome === 'allowed' || l.outcome === 'approved'
                          ? 'text-emerald-400'
                          : l.outcome === 'queued'
                            ? 'text-[#C5A059]'
                            : 'text-red-400'
                      }
                    >
                      {l.outcome}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
