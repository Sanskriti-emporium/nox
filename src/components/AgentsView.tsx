import { useEffect, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import type { AgentMission, AgentProfile } from '../types/machina.ts';
import { Play } from 'lucide-react';

interface Props {
  emergencyStop: boolean;
  onRefreshOverview: () => void;
}

export function AgentsView({ emergencyStop, onRefreshOverview }: Props) {
  const [agents, setAgents] = useState<AgentProfile[]>([]);
  const [missions, setMissions] = useState<AgentMission[]>([]);
  const [goal, setGoal] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeMissionId, setActiveMissionId] = useState<string>('');

  const loadData = async () => {
    try {
      const data = await apiFetch<{ agents: AgentProfile[]; missions: AgentMission[] }>('/api/agents');
      setAgents(data.agents);
      setMissions(data.missions);
      if (!activeMissionId && data.missions.length > 0) setActiveMissionId(data.missions[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load agents.');
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const toggleAgent = (id: string) => {
    if (id === 'orchestrator') return;
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goal.trim() || running) return;
    setError(null);
    setRunning(true);
    try {
      const data = await apiFetch<{ mission: AgentMission; agents: AgentProfile[] }>('/api/missions/run', {
        method: 'POST',
        body: JSON.stringify({ goal: goal.trim(), agentIds: selectedIds }),
      });
      setMissions((prev) => [data.mission, ...prev]);
      setAgents(data.agents);
      setActiveMissionId(data.mission.id);
      setGoal('');
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mission orchestration failed.');
    } finally {
      setRunning(false);
    }
  };

  const activeMission = missions.find((m) => m.id === activeMissionId) || missions[0];

  return (
    <div className="space-y-8">
      {/* Mission Dispatch */}
      <form onSubmit={handleDispatch} className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#EAE7E0]">Dispatch Multi-Agent Mission</h2>
            <p className="text-xs text-[#8C8E96] mt-0.5">
              Leave specialists unchecked for automatic selection by the CEO / Orchestrator, or select specific agents below.
            </p>
          </div>
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-[#C5A059] hover:text-[#DFC080] cursor-pointer"
            >
              Reset to Auto-Select
            </button>
          )}
        </div>

        <textarea
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          rows={2}
          disabled={emergencyStop || running}
          placeholder="Example: Design a safe local-cloud fallback policy for our 6 GB VRAM Lenovo LOQ workstation and assess security risks."
          className="w-full bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-4 py-3 text-sm text-[#EAE7E0] placeholder:text-[#6B6D75] resize-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-[#8C8E96]">
            Selected:{' '}
            {selectedIds.length === 0
              ? 'Automatic (CEO / Orchestrator chooses 2–3 specialists)'
              : selectedIds.join(', ')}
          </div>
          <button
            type="submit"
            disabled={emergencyStop || running || !goal.trim()}
            className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] disabled:text-[#6B6D75] text-[#09090B] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Mission...' : 'Run Mission'}
          </button>
        </div>

        {error && (
          <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
        )}
      </form>

      {/* Specialist Roster Table */}
      <div className="border border-[#23262E] bg-[#101114]">
        <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#EAE7E0]">Specialist Agent Roster ({agents.length})</h2>
          <span className="text-xs text-[#8C8E96]">Click a specialist row to include/exclude from next mission</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#23262E] text-[#8C8E96]">
              <tr>
                <th className="py-2.5 px-6 font-medium">Agent & Role</th>
                <th className="py-2.5 px-4 font-medium">Tools</th>
                <th className="py-2.5 px-4 font-medium">Max Level</th>
                <th className="py-2.5 px-4 font-medium">Status</th>
                <th className="py-2.5 px-6 font-medium text-right">Runs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23262E]">
              {agents.map((a) => {
                const isSelected = selectedIds.includes(a.id);
                return (
                  <tr
                    key={a.id}
                    onClick={() => toggleAgent(a.id)}
                    className={`transition-colors ${
                      a.id !== 'orchestrator' ? 'cursor-pointer' : ''
                    } ${isSelected ? 'bg-[#C5A059]/10' : 'hover:bg-[#15171C]'}`}
                  >
                    <td className="py-3.5 px-6">
                      <div className="text-[#EAE7E0] font-medium">
                        {a.name}
                        {isSelected && <span className="ml-2 text-[#C5A059] text-[11px]">· Selected</span>}
                      </div>
                      <div className="text-[#8C8E96] mt-0.5">{a.role}</div>
                    </td>
                    <td className="py-3.5 px-4 text-[#A3A5AD] font-mono text-[11px]">
                      {a.tools.join(', ')}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-[#8C8E96]">L{a.permissionCeiling}</td>
                    <td className="py-3.5 px-4 font-mono text-[11px]">
                      <span
                        className={
                          a.status === 'active'
                            ? 'text-[#38BDF8]'
                            : a.status === 'halted'
                              ? 'text-red-400'
                              : 'text-[#8C8E96]'
                        }
                      >
                        {a.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono tabular-nums text-[#EAE7E0]">
                      {a.runsCompleted}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mission History & Deliverables */}
      <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#23262E] bg-[#101114]">
        <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#23262E]">
          <div className="px-6 py-4 border-b border-[#23262E]">
            <h3 className="text-sm font-semibold text-[#EAE7E0]">Mission Log ({missions.length})</h3>
          </div>
          {missions.length === 0 ? (
            <div className="p-6 text-xs text-[#8C8E96]">
              No missions executed yet. Dispatch a directive above to coordinate the specialist team.
            </div>
          ) : (
            <div className="divide-y divide-[#23262E] max-h-[520px] overflow-y-auto">
              {missions.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setActiveMissionId(m.id)}
                  className={`w-full text-left px-6 py-4 transition-colors cursor-pointer ${
                    activeMission?.id === m.id ? 'bg-[#181B22]' : 'hover:bg-[#14161B]'
                  }`}
                >
                  <div className="text-xs font-medium text-[#EAE7E0] line-clamp-2">{m.goal}</div>
                  <div className="text-[11px] font-mono text-[#8C8E96] mt-1.5 tabular-nums">
                    {m.status.toUpperCase()} · {m.steps.length} step(s) · {formatTime(m.createdAt)}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-8 p-6 space-y-6">
          {!activeMission ? (
            <div className="text-xs text-[#8C8E96]">Select a mission to inspect specialist deliverables and synthesis.</div>
          ) : (
            <>
              <div className="space-y-1 border-b border-[#23262E] pb-4">
                <div className="text-xs font-mono text-[#C5A059] uppercase">
                  {activeMission.status} · Agents: {activeMission.selectedAgents.join(' / ')}
                </div>
                <h3 className="text-base font-medium text-[#EAE7E0]">{activeMission.goal}</h3>
              </div>

              {activeMission.steps.map((step, i) => (
                <div key={`${step.agentId}-${i}`} className="border border-[#23262E] bg-[#0C0D10] p-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-[#38BDF8]">
                      0{i + 1}. {step.agentName} · {step.role}
                    </span>
                    <span className="font-mono tabular-nums text-[#8C8E96]">
                      {step.model} · {step.durationMs}ms
                    </span>
                  </div>
                  <div className="text-xs text-[#DCD9D0] leading-relaxed whitespace-pre-wrap">{step.output}</div>
                </div>
              ))}

              {activeMission.finalSynthesis && (
                <div className="border border-[#C5A059]/40 bg-[#C5A059]/5 p-5 space-y-2">
                  <div className="text-xs font-semibold text-[#C5A059]">Executive Synthesis · CEO / Orchestrator</div>
                  <div className="text-sm text-[#EAE7E0] leading-relaxed whitespace-pre-wrap">
                    {activeMission.finalSynthesis}
                  </div>
                </div>
              )}

              {activeMission.error && (
                <div className="border border-red-500/40 bg-red-950/30 p-4 text-xs text-red-200">{activeMission.error}</div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
