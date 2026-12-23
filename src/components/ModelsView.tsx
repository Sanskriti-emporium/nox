import { useEffect, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import { browserListLocalModels } from '../lib/localLlmClient.ts';
import type {
  AgentProfile,
  CustomProviderPreset,
  GovernanceSettings,
  ModelUsageEntry,
  ProviderConfig,
  ProviderRuntimeSecrets,
  RoutingMode,
} from '../types/machina.ts';
import {
  Activity,
  ChevronRight,
  Copy,
  Globe,
  Search,
  Server,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import { AddCustomModal } from './providers/AddCustomModal.tsx';
import { CustomProviderModal } from './providers/CustomProviderModal.tsx';

interface Props {
  settings: GovernanceSettings;
  runtimeSecrets: Record<string, ProviderRuntimeSecrets>;
  onUpdateRuntimeSecrets: (providerId: string, secrets: ProviderRuntimeSecrets | null) => void;
  onRefreshOverview: () => void;
}

const ROUTING_OPTIONS: Array<{ id: RoutingMode; label: string; description: string }> = [
  { id: 'gemini_cloud', label: 'Gemini Cloud', description: 'Always routes via server-side Gemini API.' },
  { id: 'ollama_local', label: 'Default Provider Only', description: 'Strictly routes to the selected default provider.' },
  { id: 'hybrid_local_first', label: 'Hybrid · Custom First', description: 'Tries selected provider first; falls back to Gemini Cloud.' },
  { id: 'hybrid_cloud_first', label: 'Hybrid · Cloud First', description: 'Uses Gemini Cloud first; falls back to selected provider.' },
];

export function ModelsView({ settings, runtimeSecrets, onUpdateRuntimeSecrets, onRefreshOverview }: Props) {
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [usage, setUsage] = useState<ModelUsageEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<string | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  // Modals matching attached screenshots
  const [addCustomOpen, setAddCustomOpen] = useState(false);
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [customPreset, setCustomPreset] = useState<CustomProviderPreset>('openai_compatible');
  const [editingProvider, setEditingProvider] = useState<ProviderConfig | null>(null);
  const [detailProvider, setDetailProvider] = useState<ProviderConfig | null>(null);

  const load = async () => {
    const data = await apiFetch<{ providers: ProviderConfig[]; usage: ModelUsageEntry[] }>('/api/providers');
    setProviders(data.providers);
    setUsage(data.usage);
  };

  useEffect(() => {
    load();
  }, []);

  const defaultProviderId = settings.defaultProviderId || 'gemini_cloud';

  const handleDefaultProviderChange = async (providerId: string) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ defaultProviderId: providerId }),
      });
      const chosen = providers.find((p) => p.id === providerId);
      setNotice(`Default provider set to ${chosen?.name || providerId}.`);
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update default provider.');
    }
  };

  const handleRoutingModeChange = async (mode: RoutingMode) => {
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ activeProvider: mode }),
      });
      setNotice(`Routing mode updated.`);
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update routing mode.');
    }
  };

  const runHealth = async (p: ProviderConfig) => {
    setCheckingId(p.id);
    setNotice(null);
    setError(null);
    try {
      const secrets = runtimeSecrets[p.id];
      const useBrowser = (p.id === 'ollama_local' ? settings.localConnectionMode : p.runsOn) === 'browser';
      if ((p.id === 'ollama_local' || p.isCustom) && useBrowser) {
        const format =
          p.isCustom && (p.apiFormat === 'ollama' || p.apiFormat === 'openai')
            ? p.apiFormat
            : settings.localApiFormat;
        const res = await browserListLocalModels(p.endpoint, format, {
          apiKey: secrets?.apiKey,
          headers: [...(p.headers ?? []).filter((h) => !h.sensitive), ...(secrets?.headers ?? [])],
        });
        if (res.ok) {
          if (res.models.length > 0) {
            await apiFetch(`/api/providers/${p.id}`, {
              method: 'PATCH',
              body: JSON.stringify({ discoveredModels: res.models }),
            });
          }
          setNotice(`${p.name}: ${res.message} (${res.latencyMs}ms)`);
        } else {
          setError(`${p.name}: ${res.message}`);
        }
      } else {
        const res = await apiFetch<{ provider: ProviderConfig; ok: boolean; message: string }>(
          `/api/providers/${p.id}/check`,
          {
            method: 'POST',
            body:
              p.id === 'ollama_local' || p.isCustom
                ? JSON.stringify({
                    endpoint: p.endpoint,
                    apiFormat: p.apiFormat === 'ollama' ? 'ollama' : 'openai',
                    apiKey: secrets?.apiKey,
                    headers: secrets?.headers,
                  })
                : undefined,
          }
        );
        if (res.ok) {
          setNotice(`${res.provider.name}: ${res.message}`);
        } else {
          setError(`${res.provider.name}: ${res.message}`);
        }
      }
      await load();
      onRefreshOverview();
    } finally {
      setCheckingId(null);
    }
  };

  const updateBuiltInModel = async (providerId: string, activeModel: string) => {
    try {
      await apiFetch(`/api/providers/${providerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ activeModel }),
      });
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update active model.');
    }
  };

  const copyCommand = async (cmd: string) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleOpenPreset = (preset: CustomProviderPreset) => {
    setAddCustomOpen(false);
    setEditingProvider(null);
    setCustomPreset(preset);
    setCustomModalOpen(true);
  };

  const handleRowClick = (p: ProviderConfig) => {
    if (p.isCustom) {
      setEditingProvider(p);
      setCustomPreset(p.preset || 'openai_compatible');
      setCustomModalOpen(true);
    } else {
      setDetailProvider(p);
    }
  };

  const customProviders = providers.filter((p) => p.isCustom);
  const query = searchQuery.trim().toLowerCase();
  const visibleProviders = providers.filter((p) => {
    if (!query) return true;
    return (
      p.name.toLowerCase().includes(query) ||
      p.id.toLowerCase().includes(query) ||
      p.endpoint.toLowerCase().includes(query) ||
      p.models.some((m) => m.toLowerCase().includes(query))
    );
  });

  const customSummary =
    customProviders.length > 0
      ? `${customProviders.map((c) => c.name).join(', ')} — or add Ollama, LM Studio, OpenAI-compatible`
      : 'Ollama, LM Studio, OpenAI-compatible endpoints, or custom ACP agent';

  const totalTokens = usage.reduce((acc, u) => acc + u.estimatedTokens, 0);

  const renderProviderIcon = (p: ProviderConfig) => {
    if (p.id === 'gemini_cloud') {
      return (
        <div className="w-8 h-8 flex items-center justify-center text-[#A78BFA] shrink-0">
          <Sparkles className="w-4 h-4" />
        </div>
      );
    }
    if (p.preset === 'openai_compatible') {
      return (
        <div className="w-8 h-8 flex items-center justify-center text-[#38BDF8] shrink-0">
          <Globe className="w-4 h-4" />
        </div>
      );
    }
    return (
      <div className="w-8 h-8 flex items-center justify-center text-[#C5A059] shrink-0">
        <Server className="w-4 h-4" />
      </div>
    );
  };

  const renderProviderSubtitle = (p: ProviderConfig) => {
    if (p.id === 'gemini_cloud') {
      return p.status === 'unconfigured'
        ? 'Server API key not configured'
        : `Server-side cloud API · ${p.activeModel}`;
    }
    if (p.isCustom) {
      const transport = p.runsOn === 'server' ? 'Server-Side Bridge' : 'Browser-Direct';
      const modelCount = p.models.length;
      const secretNote = runtimeSecrets[p.id]?.apiKey ? ' · Session key active' : '';
      return `${p.endpoint} · ${modelCount} model${modelCount === 1 ? '' : 's'} · ${transport}${secretNote}`;
    }
    return `${p.endpoint} · ${p.models.length} models · ${settings.localConnectionMode === 'server' ? 'Server-Side Bridge' : 'Browser-Direct'}`;
  };

  return (
    <div className="max-w-4xl space-y-8">
      {/* Header matching screenshot 2 */}
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight text-[#F2EEE4]">Providers</h1>
      </div>

      {/* Default provider card matching screenshot 2 */}
      <section className="border border-[#23262E] bg-[#101114] px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-sm font-semibold text-[#F2EEE4]">Default provider</div>
          <div className="text-xs text-[#8C8E96] mt-0.5">New agents and conversations start with this provider.</div>
        </div>
        <select
          value={defaultProviderId}
          onChange={(e) => handleDefaultProviderChange(e.target.value)}
          aria-label="Default provider"
          className="bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2 text-xs font-medium text-[#EAE7E0] min-w-[210px] cursor-pointer"
        >
          {providers.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </section>

      {notice && (
        <div className="px-4 py-3 border border-[#C5A059]/40 bg-[#C5A059]/5 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-3 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      {/* Connected list matching screenshot 2 */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-[#F2EEE4]">Connected</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8C8E96] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search providers"
              className="w-full bg-[#101114] border border-[#23262E] focus:border-[#C5A059] focus:outline-none pl-9 pr-3 py-1.5 text-xs text-[#EAE7E0] placeholder:text-[#6B6D75]"
            />
          </div>
        </div>

        <div className="border border-[#23262E] bg-[#101114] divide-y divide-[#23262E]">
          {visibleProviders.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleRowClick(p)}
              className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#16181E] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                {renderProviderIcon(p)}
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#F2EEE4] flex items-center gap-2.5 truncate">
                    <span>{p.name}</span>
                    {defaultProviderId === p.id && (
                      <span className="text-[11px] font-mono text-[#C5A059]">default</span>
                    )}
                    {p.status === 'healthy' && (
                      <span className="text-[11px] font-mono text-emerald-400">healthy</span>
                    )}
                  </div>
                  <div className="text-xs text-[#8C8E96] mt-0.5 truncate">{renderProviderSubtitle(p)}</div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
            </button>
          ))}

          {/* Custom provider launcher row matching screenshot 2 */}
          <button
            type="button"
            onClick={() => setAddCustomOpen(true)}
            className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-[#16181E] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-8 h-8 flex items-center justify-center text-[#9B9DA6] shrink-0">
                <SlidersHorizontal className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[#F2EEE4]">Custom provider</div>
                <div className="text-xs text-[#8C8E96] mt-0.5 truncate">{customSummary}</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[#8C8E96] shrink-0" />
          </button>
        </div>
      </section>

      {/* Compact Routing Strategy & Failover */}
      <section className="border border-[#23262E] bg-[#101114] p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[#EAE7E0]">Hybrid Routing Policy</h3>
          <p className="text-xs text-[#8C8E96] mt-0.5">
            Controls failover between your selected default provider and Gemini Cloud Core.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ROUTING_OPTIONS.map((opt) => {
            const active = settings.activeProvider === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleRoutingModeChange(opt.id)}
                className={`text-left p-3 border transition-colors cursor-pointer ${
                  active
                    ? 'border-[#C5A059] bg-[#C5A059]/10 text-[#EAE7E0]'
                    : 'border-[#23262E] bg-[#0B0C0F] text-[#9B9DA6] hover:border-[#3A3F4B]'
                }`}
              >
                <div className="text-xs font-semibold text-[#EAE7E0]">{opt.label}</div>
                <div className="text-[11px] text-[#8C8E96] mt-1 leading-snug">{opt.description}</div>
              </button>
            );
          })}
        </div>

        <div className="border-t border-[#23262E] pt-4 grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[11px] font-mono">
          {[
            { label: 'RTX 4050 recommended pull (6 GB VRAM)', cmd: 'ollama pull qwen2.5:7b-instruct-q4_K_M' },
            { label: 'Allow Browser-Direct CORS (Windows)', cmd: 'setx OLLAMA_ORIGINS "*"' },
          ].map((item) => (
            <div key={item.cmd} className="bg-[#09090B] border border-[#23262E] px-3 py-2.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[#8C8E96] font-sans mb-0.5">{item.label}</div>
                <div className="text-[#38BDF8] truncate">{item.cmd}</div>
              </div>
              <button
                type="button"
                onClick={() => copyCommand(item.cmd)}
                className="text-[#8C8E96] hover:text-[#EAE7E0] shrink-0 cursor-pointer inline-flex items-center gap-1"
                title="Copy command"
              >
                <Copy className="w-3.5 h-3.5" />
                {copiedCmd === item.cmd ? 'Copied' : ''}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Live Token & Latency Log */}
      <section className="border border-[#23262E] bg-[#101114]">
        <div className="px-5 py-3.5 border-b border-[#23262E] flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#EAE7E0]">Model Usage & Latency Log</h3>
          <span className="text-xs font-mono tabular-nums text-[#8C8E96]">
            {usage.length} calls · ~{totalTokens.toLocaleString()} est. tokens
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#23262E] text-[#8C8E96]">
              <tr>
                <th className="py-2.5 px-5 font-medium">Provider</th>
                <th className="py-2.5 px-3 font-medium">Subsystem</th>
                <th className="py-2.5 px-3 font-medium">Model</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Latency</th>
                <th className="py-2.5 px-3 font-medium text-right">Tokens</th>
                <th className="py-2.5 px-5 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#23262E]">
              {usage.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-7 text-center text-[#8C8E96]">
                    No model calls logged yet.
                  </td>
                </tr>
              ) : (
                usage.map((u) => (
                  <tr key={u.id} className="hover:bg-[#15171C]">
                    <td className="py-2 px-5 font-mono text-[11px] text-[#C5A059]">{u.providerId}</td>
                    <td className="py-2 px-3 text-[#EAE7E0]">{u.subsystem}</td>
                    <td className="py-2 px-3 font-mono text-[#A3A5AD]">{u.model}</td>
                    <td className="py-2 px-3 font-mono text-[11px]">
                      <span
                        className={
                          u.status === 'ok'
                            ? 'text-emerald-400'
                            : u.status === 'fallback'
                              ? 'text-[#C5A059]'
                              : 'text-red-400'
                        }
                      >
                        {u.status}
                      </span>
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#EAE7E0]">{u.latencyMs}ms</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums text-[#8C8E96]">{u.estimatedTokens}</td>
                    <td className="py-2 px-5 text-right font-mono tabular-nums text-[#8C8E96] whitespace-nowrap">
                      {formatTime(u.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Built-in Provider Detail Drawer/Modal */}
      {detailProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
          <div className="w-full max-w-lg border border-[#2A2E38] bg-[#101114] text-[#EAE7E0]">
            <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#23262E]">
              <div className="flex items-center gap-3">
                {renderProviderIcon(detailProvider)}
                <div>
                  <h2 className="text-base font-semibold text-[#F2EEE4]">{detailProvider.name}</h2>
                  <p className="text-xs font-mono text-[#8C8E96] mt-0.5">{detailProvider.endpoint}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailProvider(null)}
                className="p-1 text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
                aria-label="Close details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 space-y-5 text-xs">
              <p className="text-[#B8B5AC] leading-relaxed">{detailProvider.notes}</p>
              <label className="block space-y-1.5">
                <span className="text-[#8C8E96]">Active Model</span>
                <select
                  value={detailProvider.activeModel}
                  onChange={async (e) => {
                    const nextModel = e.target.value;
                    await updateBuiltInModel(detailProvider.id, nextModel);
                    setDetailProvider((prev) => (prev ? { ...prev, activeModel: nextModel } : null));
                  }}
                  className="w-full bg-[#181A20] border border-[#2A2E38] px-3 py-2 font-mono text-[#EAE7E0]"
                >
                  {detailProvider.models.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-between pt-3 border-t border-[#23262E]">
                <span className="font-mono text-[#8C8E96]">
                  {detailProvider.lastCheckedAt ? `Checked ${formatTime(detailProvider.lastCheckedAt)}` : 'Not checked'}
                  {detailProvider.lastLatencyMs ? ` · ${detailProvider.lastLatencyMs}ms` : ''}
                </span>
                <button
                  type="button"
                  disabled={checkingId === detailProvider.id}
                  onClick={() => runHealth(detailProvider)}
                  className="px-3.5 py-1.5 border border-[#353944] hover:border-[#C5A059] text-[#EAE7E0] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Activity className="w-3.5 h-3.5" />
                  {checkingId === detailProvider.id ? 'Checking...' : 'Run Health Check'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add custom chooser modal (Screenshot 3) */}
      <AddCustomModal
        open={addCustomOpen}
        onClose={() => setAddCustomOpen(false)}
        onSelectPreset={handleOpenPreset}
        onAgentCreated={(agent: AgentProfile) => {
          setNotice(`Registered custom ACP agent "${agent.name}" in Agent Operations.`);
          onRefreshOverview();
        }}
      />

      {/* Custom provider configuration modal (Screenshot 1) */}
      <CustomProviderModal
        open={customModalOpen}
        editingProvider={editingProvider}
        preset={customPreset}
        initialRuntimeSecrets={editingProvider ? runtimeSecrets[editingProvider.id] : undefined}
        onClose={() => {
          setCustomModalOpen(false);
          setEditingProvider(null);
        }}
        onSaved={(savedProvider, secrets, updatedProviders) => {
          setProviders(updatedProviders);
          onUpdateRuntimeSecrets(savedProvider.id, secrets);
          setNotice(
            `Saved custom provider "${savedProvider.name}" (${savedProvider.models.length} model${savedProvider.models.length === 1 ? '' : 's'}).`
          );
          onRefreshOverview();
        }}
        onDeleted={async (deletedId) => {
          onUpdateRuntimeSecrets(deletedId, null);
          setNotice(`Deleted custom provider "${deletedId}".`);
          await load();
          onRefreshOverview();
        }}
      />
    </div>
  );
}
