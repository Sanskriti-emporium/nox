import { useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import type { AgentProfile, CustomProviderPreset } from '../../types/machina.ts';
import { Bot, ChevronRight, Globe, Plus, Server, X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
  onSelectPreset: (preset: CustomProviderPreset) => void;
  onAgentCreated: (agent: AgentProfile) => void;
}

const ACP_RUNTIME_PRESETS = ['Cursor', 'Copilot CLI', 'Qwen Code', 'Goose', 'Custom ACP'];

export function AddCustomModal({ open, onClose, onSelectPreset, onAgentCreated }: Props) {
  const [acpMode, setAcpMode] = useState(false);
  const [agentName, setAgentName] = useState('');
  const [agentId, setAgentId] = useState('');
  const [acpRuntime, setAcpRuntime] = useState('Cursor');
  const [acpCommand, setAcpCommand] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const resetAndClose = () => {
    setAcpMode(false);
    setError(null);
    onClose();
  };

  const handleCreateAcpAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!agentName.trim()) {
      setError('Agent display name is required.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch<{ agent: AgentProfile }>('/api/agents', {
        method: 'POST',
        body: JSON.stringify({
          id: agentId.trim() || undefined,
          name: agentName.trim(),
          role: `${acpRuntime} · Custom ACP Agent`,
          acpRuntime,
          acpCommand: acpCommand.trim() || undefined,
          description: description.trim() || undefined,
        }),
      });
      onAgentCreated(res.agent);
      setAgentName('');
      setAgentId('');
      setAcpCommand('');
      setDescription('');
      setAcpMode(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to register custom ACP agent.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-md border border-[#2A2E38] bg-[#101114] text-[#EAE7E0]">
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#23262E]">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 border border-[#38BDF8]/30 bg-[#38BDF8]/10 flex items-center justify-center text-[#38BDF8] shrink-0">
              {acpMode ? <Bot className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F2EEE4]">
                {acpMode ? 'Custom ACP agent' : 'Add custom'}
              </h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                {acpMode
                  ? 'Register an agent profile for mission orchestration.'
                  : 'Models for CAPODECINA MACHINA, or an agent of its own.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            className="p-1 text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {!acpMode ? (
          <div className="p-5 space-y-5">
            <div className="space-y-1">
              <div className="px-2 pb-1.5 text-xs font-medium text-[#8C8E96]">Models</div>
              <button
                type="button"
                onClick={() => onSelectPreset('ollama')}
                className="w-full flex items-center justify-between gap-3 px-2 py-3 hover:bg-[#171920] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 border border-[#2A2E38] bg-[#181A20] flex items-center justify-center text-[#EAE7E0] shrink-0">
                    <Server className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F2EEE4]">Ollama</div>
                    <div className="text-xs text-[#8C8E96] truncate">Local models at 127.0.0.1:11434.</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onSelectPreset('lmstudio')}
                className="w-full flex items-center justify-between gap-3 px-2 py-3 hover:bg-[#171920] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 border border-[#2A2E38] bg-[#181A20] flex items-center justify-center text-[#EAE7E0] shrink-0">
                    <Server className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F2EEE4]">LM Studio</div>
                    <div className="text-xs text-[#8C8E96] truncate">Local models at 127.0.0.1:1234.</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
              </button>

              <button
                type="button"
                onClick={() => onSelectPreset('openai_compatible')}
                className="w-full flex items-center justify-between gap-3 px-2 py-3 hover:bg-[#171920] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 border border-[#2A2E38] bg-[#181A20] flex items-center justify-center text-[#EAE7E0] shrink-0">
                    <Globe className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F2EEE4]">OpenAI-compatible endpoint</div>
                    <div className="text-xs text-[#8C8E96] truncate">Any server that has the OpenAI chat API.</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
              </button>
            </div>

            <div className="space-y-1 border-t border-[#23262E] pt-4">
              <div className="px-2 pb-1.5 text-xs font-medium text-[#8C8E96]">Agents</div>
              <button
                type="button"
                onClick={() => setAcpMode(true)}
                className="w-full flex items-center justify-between gap-3 px-2 py-3 hover:bg-[#171920] transition-colors text-left cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-9 h-9 border border-[#2A2E38] bg-[#181A20] flex items-center justify-center text-[#EAE7E0] shrink-0">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#F2EEE4]">Custom ACP agent</div>
                    <div className="text-xs text-[#8C8E96] truncate">Cursor, Copilot CLI, Qwen Code, Goose and others.</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateAcpAgent} className="p-6 space-y-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#EAE7E0]">Runtime preset</span>
              <select
                value={acpRuntime}
                onChange={(e) => setAcpRuntime(e.target.value)}
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs text-[#EAE7E0]"
              >
                {ACP_RUNTIME_PRESETS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#EAE7E0]">
                Display name <span className="text-red-400">*</span>
              </span>
              <input
                value={agentName}
                onChange={(e) => setAgentName(e.target.value)}
                placeholder={`e.g. ${acpRuntime} Specialist`}
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs text-[#EAE7E0]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#EAE7E0]">Agent ID (optional)</span>
              <input
                value={agentId}
                onChange={(e) => setAgentId(e.target.value.toLowerCase())}
                placeholder="e.g. goose-acp"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs font-mono text-[#EAE7E0]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#EAE7E0]">Local CLI command reference (optional)</span>
              <input
                value={acpCommand}
                onChange={(e) => setAcpCommand(e.target.value)}
                placeholder="e.g. goose acp --stdio"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs font-mono text-[#EAE7E0]"
              />
              <span className="block text-[11px] text-[#8C8E96]">
                Registered in Agent Operations for mission planning. Direct local CLI binary execution requires running on your Windows host.
              </span>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#EAE7E0]">Responsibilities</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe when the Orchestrator should delegate tasks to this agent..."
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs text-[#EAE7E0] resize-none"
              />
            </label>

            {error && (
              <div className="px-3.5 py-2 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setAcpMode(false);
                  setError(null);
                }}
                className="px-4 py-2 border border-[#353944] text-xs text-[#EAE7E0] hover:border-[#C5A059] cursor-pointer"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2 bg-[#EAE7E0] hover:bg-white text-[#09090B] text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {saving ? 'Registering...' : 'Add ACP Agent'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
