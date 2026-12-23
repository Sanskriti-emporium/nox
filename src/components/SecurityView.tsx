import { useEffect, useState } from 'react';
import { apiFetch, formatBytes, formatTime } from '../lib/api.ts';
import type { ApprovalRequest, AuthState, BackupSnapshot, PermissionLevel } from '../types/machina.ts';
import { Archive, Check, ShieldAlert, X } from 'lucide-react';

interface Props {
  auth: AuthState;
  emergencyStop: boolean;
  onOpenAuth: () => void;
  onLogout: () => void;
  onRefreshOverview: () => void;
}

const LEVELS: Array<{ level: PermissionLevel; title: string; rule: string }> = [
  { level: 0, title: 'Read-only operations', rule: 'Autonomous execution inside approved scope.' },
  { level: 1, title: 'Reversible operations', rule: 'Sandboxed writes, drafts, assumption memories.' },
  { level: 2, title: 'Controlled modifications', rule: 'Queued for approval unless Founder authenticated.' },
  { level: 3, title: 'Sensitive system operations', rule: 'Mandatory explicit Founder approval (e.g. deletes, restores).' },
  { level: 4, title: 'Destructive / external irreversible', rule: 'Blocked by policy; Emergency Stop or explicit manual sign-off.' },
];

export function SecurityView({ auth, emergencyStop, onOpenAuth, onLogout, onRefreshOverview }: Props) {
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [backups, setBackups] = useState<BackupSnapshot[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const [aData, bData] = await Promise.all([
      apiFetch<{ approvals: ApprovalRequest[] }>('/api/approvals'),
      apiFetch<{ backups: BackupSnapshot[] }>('/api/backups'),
    ]);
    setApprovals(aData.approvals);
    setBackups(bData.backups);
  };

  useEffect(() => {
    load();
  }, []);

  const handleToggleEmergency = async () => {
    setError(null);
    setNotice(null);
    if (!auth.authenticated) {
      onOpenAuth();
      return;
    }
    try {
      await apiFetch('/api/governance/emergency-stop', {
        method: 'POST',
        body: JSON.stringify({ engage: !emergencyStop }),
      });
      setNotice(!emergencyStop ? 'Emergency Stop engaged. All execution halted.' : 'Emergency Stop disarmed.');
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to toggle Emergency Stop.');
    }
  };

  const decide = async (id: string, decision: 'approve' | 'deny') => {
    setError(null);
    setNotice(null);
    if (!auth.authenticated) {
      onOpenAuth();
      return;
    }
    try {
      const res = await apiFetch<{ approval: ApprovalRequest }>(`/api/approvals/${id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      setNotice(`Request ${res.approval.status}: ${res.approval.executionResult || ''}`);
      await load();
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Decision failed.');
    }
  };

  const createTestRequest = async () => {
    await apiFetch('/api/approvals/simulate', {
      method: 'POST',
      body: JSON.stringify({ level: 3, title: 'Verify Level 3 Founder Approval Gate' }),
    });
    await load();
    onRefreshOverview();
  };

  const createBackup = async () => {
    setError(null);
    const res = await apiFetch<{ snapshot: BackupSnapshot; backups: BackupSnapshot[] }>('/api/backups', {
      method: 'POST',
    });
    setBackups(res.backups);
    setNotice(`Snapshot created: ${res.snapshot.filename} (sha256:${res.snapshot.checksum.slice(0, 12)})`);
    onRefreshOverview();
  };

  const restore = async (filename: string) => {
    setError(null);
    if (!auth.authenticated) {
      onOpenAuth();
      return;
    }
    try {
      await apiFetch('/api/backups/restore', {
        method: 'POST',
        body: JSON.stringify({ filename }),
      });
      setNotice(`Restored database from ${filename}.`);
      onRefreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Restore failed.');
    }
  };

  return (
    <div className="space-y-8">
      {/* Top Governance Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Founder Authentication</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                {auth.founderName} · {auth.organization}
              </p>
            </div>
            <span className={`font-mono text-xs ${auth.authenticated ? 'text-emerald-400' : 'text-[#C5A059]'}`}>
              {auth.authenticated ? 'AUTHENTICATED' : auth.isClaimed ? 'LOCKED' : 'UNCLAIMED'}
            </span>
          </div>
          <p className="text-xs text-[#B8B5AC] leading-relaxed">
            {auth.envPasscodeActive
              ? 'Server environment passcode override (MACHINA_FOUNDER_PASSCODE) is active.'
              : auth.isClaimed
                ? 'Passcode hashed server-side with scrypt and unique salt. Session token held strictly in memory.'
                : 'First-run setup available: claim the Founder passcode to lock Level 2–4 approvals, Emergency Stop, restores, and memory deletion.'}
          </p>
          <div className="flex items-center gap-3">
            {auth.authenticated ? (
              <button
                onClick={onLogout}
                className="px-4 py-2 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] cursor-pointer"
              >
                End Founder Session
              </button>
            ) : (
              <button
                onClick={onOpenAuth}
                className="px-4 py-2 bg-[#C5A059] text-[#09090B] text-xs font-semibold cursor-pointer"
              >
                {auth.isClaimed ? 'Sign In as Founder' : 'Claim Founder Passcode'}
              </button>
            )}
          </div>
        </div>

        <div className={`border p-6 space-y-4 ${emergencyStop ? 'border-red-500/50 bg-red-950/20' : 'border-[#23262E] bg-[#101114]'}`}>
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-semibold text-[#EAE7E0]">Emergency Stop Control</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">Immediately halts AI calls, agent missions, and workspace writes.</p>
            </div>
            <ShieldAlert className={`w-5 h-5 ${emergencyStop ? 'text-red-400' : 'text-[#8C8E96]'}`} />
          </div>
          <p className="text-xs text-[#B8B5AC]">
            Current state:{' '}
            <strong className={emergencyStop ? 'text-red-300' : 'text-emerald-400'}>
              {emergencyStop ? 'ENGAGED — All execution halted' : 'NOMINAL — Governed operations enabled'}
            </strong>
          </p>
          <button
            onClick={handleToggleEmergency}
            className={`px-4 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              emergencyStop
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'border border-red-500/60 text-red-300 hover:bg-red-950/50'
            }`}
          >
            {emergencyStop ? 'Disarm Emergency Stop' : 'Engage Emergency Stop'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 border border-[#C5A059]/40 bg-[#C5A059]/10 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      {/* Pending Approvals Queue */}
      <div className="border border-[#23262E] bg-[#101114]">
        <div className="px-6 py-4 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#EAE7E0]">Approval Workflow Queue ({approvals.length})</h3>
          <button
            onClick={createTestRequest}
            className="px-3 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] cursor-pointer"
          >
            Create Level 3 Test Request
          </button>
        </div>
        {approvals.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#8C8E96]">
            No approval requests queued. Attempt a file deletion in System Hands or click &ldquo;Create Level 3 Test Request&rdquo;.
          </div>
        ) : (
          <div className="divide-y divide-[#23262E]">
            {approvals.map((a) => (
              <div key={a.id} className="p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs font-mono text-[#8C8E96]">
                    L{a.permissionLevel} · {a.subsystem} ·{' '}
                    <span
                      className={
                        a.status === 'approved'
                          ? 'text-emerald-400'
                          : a.status === 'denied'
                            ? 'text-red-400'
                            : 'text-[#C5A059]'
                      }
                    >
                      {a.status}
                    </span>{' '}
                    · {formatTime(a.createdAt)}
                  </div>
                  <div className="text-sm font-medium text-[#EAE7E0]">{a.title}</div>
                  <div className="text-xs text-[#B8B5AC]">Risk: {a.riskNote}</div>
                  <div className="text-xs text-[#8C8E96]">Alternative: {a.alternatives}</div>
                  {a.executionResult && (
                    <div className="text-xs font-mono text-[#38BDF8] pt-1">{a.executionResult}</div>
                  )}
                </div>
                {a.status === 'pending' && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      onClick={() => decide(a.id, 'approve')}
                      className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      onClick={() => decide(a.id, 'deny')}
                      className="px-4 py-2 border border-red-500/50 text-red-300 hover:bg-red-950/40 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      Deny
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 5-Level Permission Matrix + Backups */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 border border-[#23262E] bg-[#101114]">
          <div className="px-6 py-4 border-b border-[#23262E]">
            <h3 className="text-sm font-semibold text-[#EAE7E0]">5-Level Permission Matrix</h3>
          </div>
          <div className="divide-y divide-[#23262E] text-xs">
            {LEVELS.map((l) => (
              <div key={l.level} className="px-6 py-3.5 flex items-start gap-4">
                <span className="font-mono text-[#C5A059] shrink-0">L{l.level}</span>
                <div>
                  <div className="font-medium text-[#EAE7E0]">{l.title}</div>
                  <div className="text-[#8C8E96] mt-0.5">{l.rule}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-6 border border-[#23262E] bg-[#101114]">
          <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#EAE7E0]">Database Backup & Recovery</h3>
            <button
              onClick={createBackup}
              className="px-3 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5" />
              Create Snapshot
            </button>
          </div>
          {backups.length === 0 ? (
            <div className="p-6 text-xs text-[#8C8E96]">No snapshots created yet.</div>
          ) : (
            <div className="divide-y divide-[#23262E] max-h-[280px] overflow-y-auto text-xs">
              {backups.map((b) => (
                <div key={b.filename} className="px-6 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[#EAE7E0] truncate">{b.filename}</div>
                    <div className="font-mono text-[11px] text-[#8C8E96] tabular-nums">
                      {formatBytes(b.sizeBytes)} · sha256:{b.checksum.slice(0, 12)}
                    </div>
                  </div>
                  <button
                    onClick={() => restore(b.filename)}
                    className="text-xs text-[#C5A059] hover:text-[#DFC080] shrink-0 cursor-pointer"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
