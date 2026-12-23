import { useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import type { GovernanceSettings, PermissionLevel, RoutingMode } from '../types/machina.ts';

interface Props {
  settings: GovernanceSettings;
  authenticated: boolean;
  onOpenAuth: () => void;
  onRefreshOverview: () => void;
}

export function SettingsView({ settings, authenticated, onOpenAuth, onRefreshOverview }: Props) {
  const [activeProvider, setActiveProvider] = useState<RoutingMode>(settings.activeProvider || 'gemini_cloud');
  const [preferredModel, setPreferredModel] = useState(settings.preferredModel);
  const [fallbackModel, setFallbackModel] = useState(settings.fallbackModel);
  const [localEndpoint, setLocalEndpoint] = useState(settings.localEndpoint || 'http://127.0.0.1:11434');
  const [localApiFormat, setLocalApiFormat] = useState<'ollama' | 'openai'>(settings.localApiFormat || 'ollama');
  const [localConnectionMode, setLocalConnectionMode] = useState<'browser' | 'server'>(settings.localConnectionMode || 'browser');
  const [localModel, setLocalModel] = useState(settings.localModel || 'qwen2.5:7b-instruct-q4_K_M');
  const [autoSpeak, setAutoSpeak] = useState(settings.voiceAutoSpeak);
  const [approvalLevel, setApprovalLevel] = useState<PermissionLevel>(settings.autoRequireApprovalFromLevel);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          activeProvider,
          preferredModel,
          fallbackModel,
          localEndpoint,
          localApiFormat,
          localConnectionMode,
          localModel,
          voiceAutoSpeak: autoSpeak,
          autoRequireApprovalFromLevel: approvalLevel,
        }),
      });
      setNotice('System configuration saved.');
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Save failed.');
      if ((err as { status?: number })?.status === 401) onOpenAuth();
    }
  };

  return (
    <form onSubmit={save} className="max-w-2xl border border-[#23262E] bg-[#101114] p-8 space-y-6">
      <div className="border-b border-[#23262E] pb-4">
        <h2 className="text-sm font-semibold text-[#EAE7E0]">System & Governance Settings</h2>
        <p className="text-xs text-[#8C8E96] mt-0.5">
          {settings.organization} · Project Owner: {settings.founderName}
        </p>
      </div>

      <div className="space-y-4 text-xs">
        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">Active Provider Routing Mode</span>
          <select
            value={activeProvider}
            onChange={(e) => setActiveProvider(e.target.value as RoutingMode)}
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
          >
            <option value="gemini_cloud">Gemini Cloud Only</option>
            <option value="ollama_local">Custom / Local Endpoint Only</option>
            <option value="hybrid_local_first">Hybrid · Custom / Local First → Gemini Cloud</option>
            <option value="hybrid_cloud_first">Hybrid · Gemini Cloud First → Custom / Local</option>
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">Custom / Local Endpoint URL</span>
          <input
            value={localEndpoint}
            onChange={(e) => setLocalEndpoint(e.target.value)}
            placeholder="https://your-endpoint.example.com or http://127.0.0.1:11434"
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0] font-mono"
          />
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="text-[#8C8E96]">Endpoint Format</span>
            <select
              value={localApiFormat}
              onChange={(e) => setLocalApiFormat(e.target.value as 'ollama' | 'openai')}
              className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
            >
              <option value="ollama">Ollama (/api/chat)</option>
              <option value="openai">OpenAI-Compatible (/v1/chat/completions)</option>
            </select>
          </label>
          <label className="block space-y-1.5">
            <span className="text-[#8C8E96]">Connection Mode</span>
            <select
              value={localConnectionMode}
              onChange={(e) => setLocalConnectionMode(e.target.value as 'browser' | 'server')}
              className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
            >
              <option value="browser">Browser-Direct</option>
              <option value="server">Server-Side Bridge</option>
            </select>
          </label>
        </div>

        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">Primary Cloud Model</span>
          <select
            value={preferredModel}
            onChange={(e) => setPreferredModel(e.target.value)}
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0] font-mono"
          >
            <option value="gemini-helium">gemini-helium (Recommended default)</option>
            <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Fast lightweight)</option>
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">Custom / Local Model Tag</span>
          <input
            value={localModel}
            onChange={(e) => setLocalModel(e.target.value)}
            placeholder="qwen2.5:7b-instruct-q4_K_M"
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0] font-mono"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">Cloud Fallback Model</span>
          <select
            value={fallbackModel}
            onChange={(e) => setFallbackModel(e.target.value)}
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0] font-mono"
          >
            <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite</option>
            <option value="gemini-helium">gemini-helium</option>
          </select>
        </label>

        <label className="block space-y-1.5">
          <span className="text-[#8C8E96]">
            Require Explicit Founder Approval Starting At {!authenticated && '(Founder auth required to modify)'}
          </span>
          <select
            value={approvalLevel}
            onChange={(e) => setApprovalLevel(Number(e.target.value) as PermissionLevel)}
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
          >
            <option value={1}>Level 1 — Reversible operations</option>
            <option value={2}>Level 2 — Controlled modifications (Default)</option>
            <option value={3}>Level 3 — Sensitive system operations</option>
            <option value={4}>Level 4 — Destructive / irreversible only</option>
          </select>
        </label>

        <label className="flex items-center gap-3 pt-2 cursor-pointer">
          <input
            type="checkbox"
            checked={autoSpeak}
            onChange={(e) => setAutoSpeak(e.target.checked)}
            className="accent-[#C5A059]"
          />
          <span className="text-[#EAE7E0]">Automatically speak assistant replies inside AI Conversation</span>
        </label>
      </div>

      {notice && <div className="text-xs text-[#C5A059]">{notice}</div>}
      {error && <div className="text-xs text-red-300">{error}</div>}

      <button
        type="submit"
        className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] text-[#09090B] text-xs font-semibold cursor-pointer"
      >
        Save Settings
      </button>
    </form>
  );
}
