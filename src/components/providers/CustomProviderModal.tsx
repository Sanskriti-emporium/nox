import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api.ts';
import { browserListLocalModels } from '../../lib/localLlmClient.ts';
import type {
  CustomHeaderEntry,
  CustomModelSpec,
  CustomProviderPreset,
  LocalApiFormat,
  LocalConnectionMode,
  ModelAcceptsType,
  ModelEffortLevel,
  ProviderConfig,
  ProviderRuntimeSecrets,
} from '../../types/machina.ts';
import { Plus, RefreshCw, SlidersHorizontal, Trash2, X } from 'lucide-react';

interface Props {
  open: boolean;
  editingProvider?: ProviderConfig | null;
  preset: CustomProviderPreset;
  initialRuntimeSecrets?: ProviderRuntimeSecrets;
  onClose: () => void;
  onSaved: (
    provider: ProviderConfig,
    runtimeSecrets: ProviderRuntimeSecrets | null,
    providers: ProviderConfig[]
  ) => void;
  onDeleted?: (deletedId: string) => void;
}

const PRESET_DEFAULTS: Record<
  CustomProviderPreset,
  { id: string; name: string; endpoint: string; apiFormat: LocalApiFormat; runsOn: LocalConnectionMode; subtitle: string }
> = {
  ollama: {
    id: 'ollama',
    name: 'Ollama',
    endpoint: 'http://127.0.0.1:11434/v1',
    apiFormat: 'openai',
    runsOn: 'browser',
    subtitle: 'Local Ollama server (OpenAI-compatible /v1 or native API).',
  },
  lmstudio: {
    id: 'lm-studio',
    name: 'LM Studio',
    endpoint: 'http://127.0.0.1:1234/v1',
    apiFormat: 'openai',
    runsOn: 'browser',
    subtitle: 'Local LM Studio server at 127.0.0.1:1234.',
  },
  openai_compatible: {
    id: '',
    name: '',
    endpoint: '',
    apiFormat: 'openai',
    runsOn: 'server',
    subtitle: 'Any OpenAI-compatible endpoint.',
  },
  gemini: {
    id: '',
    name: '',
    endpoint: '',
    apiFormat: 'openai',
    runsOn: 'server',
    subtitle: 'Any OpenAI-compatible endpoint.',
  },
};

const EMPTY_MODEL: CustomModelSpec = {
  id: '',
  displayName: '',
  contextWindow: undefined,
  maxOutput: undefined,
  efforts: 'default',
  accepts: 'images',
};

function isSensitiveHeader(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return (
    lower === 'authorization' ||
    lower === 'x-api-key' ||
    lower === 'api-key' ||
    lower.includes('token') ||
    lower.includes('secret') ||
    lower.includes('key')
  );
}

export function CustomProviderModal({
  open,
  editingProvider,
  preset,
  initialRuntimeSecrets,
  onClose,
  onSaved,
  onDeleted,
}: Props) {
  const isEditing = Boolean(editingProvider);
  const defaults = PRESET_DEFAULTS[preset] || PRESET_DEFAULTS.openai_compatible;

  const [providerId, setProviderId] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [baseUrl, setBaseUrl] = useState('');
  const [runsOn, setRunsOn] = useState<LocalConnectionMode>('browser');
  const [apiFormat, setApiFormat] = useState<LocalApiFormat>('openai');
  const [apiKey, setApiKey] = useState('');
  const [models, setModels] = useState<CustomModelSpec[]>([{ ...EMPTY_MODEL }]);
  const [headers, setHeaders] = useState<CustomHeaderEntry[]>([{ name: '', value: '' }]);
  const [setAsDefault, setSetAsDefault] = useState(false);

  const [discovering, setDiscovering] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [discoverNote, setDiscoverNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setDiscoverNote(null);

    if (editingProvider) {
      setProviderId(editingProvider.id);
      setDisplayName(editingProvider.name);
      setBaseUrl(editingProvider.endpoint);
      setRunsOn(editingProvider.runsOn || 'browser');
      setApiFormat(editingProvider.apiFormat === 'ollama' ? 'ollama' : 'openai');
      setApiKey(initialRuntimeSecrets?.apiKey || '');
      const initialSpecs =
        editingProvider.modelSpecs && editingProvider.modelSpecs.length > 0
          ? editingProvider.modelSpecs.map((m) => ({ ...m }))
          : editingProvider.models.length > 0
            ? editingProvider.models.map((mid) => ({
                id: mid,
                displayName: mid,
                efforts: 'default' as ModelEffortLevel,
                accepts: 'images' as ModelAcceptsType,
              }))
            : [{ ...EMPTY_MODEL }];
      setModels(initialSpecs);

      const savedHeaders = editingProvider.headers ?? [];
      const secretHeaders = initialRuntimeSecrets?.headers ?? [];
      if (savedHeaders.length > 0) {
        setHeaders(
          savedHeaders.map((h) => {
            const match = secretHeaders.find((sh) => sh.name.toLowerCase() === h.name.toLowerCase());
            return {
              name: h.name,
              value: h.sensitive ? match?.value || '' : h.value,
              sensitive: h.sensitive,
            };
          })
        );
      } else {
        setHeaders([{ name: '', value: '' }]);
      }
      setSetAsDefault(false);
    } else {
      setProviderId(defaults.id);
      setDisplayName(defaults.name);
      setBaseUrl(defaults.endpoint);
      setRunsOn(defaults.runsOn);
      setApiFormat(defaults.apiFormat);
      setApiKey('');
      setModels([{ ...EMPTY_MODEL }]);
      setHeaders([{ name: '', value: '' }]);
      setSetAsDefault(true);
    }
  }, [open, editingProvider, preset]);

  if (!open) return null;

  const updateModelRow = (idx: number, patch: Partial<CustomModelSpec>) => {
    setModels((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const removeModelRow = (idx: number) => {
    setModels((prev) => (prev.length <= 1 ? [{ ...EMPTY_MODEL }] : prev.filter((_, i) => i !== idx)));
  };

  const updateHeaderRow = (idx: number, patch: Partial<CustomHeaderEntry>) => {
    setHeaders((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  };

  const removeHeaderRow = (idx: number) => {
    setHeaders((prev) => (prev.length <= 1 ? [{ name: '', value: '' }] : prev.filter((_, i) => i !== idx)));
  };

  const handleFindModels = async () => {
    if (!baseUrl.trim()) {
      setError('Enter a Base URL before discovering models.');
      return;
    }
    setDiscovering(true);
    setError(null);
    setDiscoverNote(null);
    const cleanedHeaders = headers.filter((h) => h.name.trim() && h.value.trim());

    try {
      if (runsOn === 'browser') {
        const res = await browserListLocalModels(baseUrl.trim(), apiFormat, {
          apiKey: apiKey.trim() || undefined,
          headers: cleanedHeaders,
        });
        if (!res.ok) {
          setError(res.message);
          return;
        }
        if (res.models.length === 0) {
          setDiscoverNote('Endpoint responded, but no models were listed. Add a model ID manually.');
          return;
        }
        setModels((prev) => {
          const existingIds = new Set(prev.map((m) => m.id.trim()).filter(Boolean));
          const discovered: CustomModelSpec[] = res.models
            .filter((id) => !existingIds.has(id))
            .map((id) => ({
              id,
              displayName: id,
              efforts: 'default',
              accepts: 'images',
            }));
          const nonEmptyExisting = prev.filter((m) => m.id.trim());
          return [...nonEmptyExisting, ...discovered];
        });
        setDiscoverNote(`Discovered ${res.models.length} model(s) in ${res.latencyMs}ms.`);
      } else {
        const res = await apiFetch<{ ok: boolean; models: string[]; error?: string }>('/api/providers/discover', {
          method: 'POST',
          body: JSON.stringify({
            endpoint: baseUrl.trim(),
            apiFormat,
            apiKey: apiKey.trim() || undefined,
            headers: cleanedHeaders,
          }),
        });
        if (!res.ok || res.models.length === 0) {
          setDiscoverNote('Endpoint responded via Server-Side Bridge, but returned no models.');
          return;
        }
        setModels((prev) => {
          const existingIds = new Set(prev.map((m) => m.id.trim()).filter(Boolean));
          const discovered: CustomModelSpec[] = res.models
            .filter((id) => !existingIds.has(id))
            .map((id) => ({
              id,
              displayName: id,
              efforts: 'default',
              accepts: 'images',
            }));
          const nonEmptyExisting = prev.filter((m) => m.id.trim());
          return [...nonEmptyExisting, ...discovered];
        });
        setDiscoverNote(`Discovered ${res.models.length} model(s) via Server-Side Bridge.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to discover models.');
    } finally {
      setDiscovering(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleanId = providerId.trim().toLowerCase();
    const cleanName = displayName.trim();
    const cleanUrl = baseUrl.trim();

    if (!/^[a-z0-9_-]{2,48}$/.test(cleanId)) {
      setError('Provider ID must be 2-48 lowercase letters, numbers, hyphens, or underscores.');
      return;
    }
    if (!cleanName) {
      setError('Display name is required.');
      return;
    }
    if (!cleanUrl) {
      setError('Base URL is required.');
      return;
    }

    const validModels = models
      .map((m) => ({
        ...m,
        id: m.id.trim(),
        displayName: (m.displayName || m.id).trim(),
      }))
      .filter((m) => m.id.length > 0);

    const activeHeaders = headers
      .map((h) => ({
        name: h.name.trim(),
        value: h.value.trim(),
        sensitive: isSensitiveHeader(h.name),
      }))
      .filter((h) => h.name.length > 0);

    // Strip secret header values before sending to disk persistence API
    const persistableHeaders = activeHeaders.map((h) => ({
      name: h.name,
      value: h.sensitive ? '' : h.value,
      sensitive: h.sensitive,
    }));

    setSaving(true);
    try {
      const res = await apiFetch<{ provider: ProviderConfig; providers: ProviderConfig[] }>(
        '/api/providers/custom',
        {
          method: 'POST',
          body: JSON.stringify({
            id: cleanId,
            name: cleanName,
            endpoint: cleanUrl,
            runsOn,
            apiFormat,
            preset,
            modelSpecs: validModels,
            activeModel: validModels[0]?.id || '',
            headers: persistableHeaders,
            setAsDefault,
          }),
        }
      );

      const secretHeaders = activeHeaders.filter((h) => h.sensitive && h.value.length > 0);
      const hasMemorySecrets = Boolean(apiKey.trim()) || secretHeaders.length > 0;
      onSaved(
        res.provider,
        hasMemorySecrets ? { apiKey: apiKey.trim() || undefined, headers: secretHeaders } : null,
        res.providers
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save custom provider.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingProvider || !onDeleted) return;
    setDeleting(true);
    setError(null);
    try {
      await apiFetch(`/api/providers/${editingProvider.id}`, { method: 'DELETE' });
      onDeleted(editingProvider.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete provider.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs">
      <div className="w-full max-w-4xl max-h-[90vh] overflow-y-auto border border-[#2A2E38] bg-[#101114] text-[#EAE7E0]">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-6 py-5 border-b border-[#23262E]">
          <div className="flex items-center gap-3.5">
            <div className="w-9 h-9 border border-[#38BDF8]/30 bg-[#38BDF8]/10 flex items-center justify-center text-[#38BDF8] shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-[#F2EEE4]">
                {isEditing ? `Edit ${editingProvider?.name}` : 'Custom provider'}
              </h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">{defaults.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-6 space-y-6">
          {/* Provider ID & Display name */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#EAE7E0]">
                Provider ID <span className="text-red-400">*</span>
              </span>
              <input
                value={providerId}
                onChange={(e) => setProviderId(e.target.value.toLowerCase())}
                disabled={isEditing}
                placeholder="my-provider"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#EAE7E0] placeholder:text-[#5F626B] disabled:opacity-60"
              />
              <span className="block text-[11px] text-[#8C8E96]">
                Lowercase letters, numbers, hyphens, or underscores.
              </span>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#EAE7E0]">
                Display name <span className="text-red-400">*</span>
              </span>
              <input
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="My Provider"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm text-[#EAE7E0] placeholder:text-[#5F626B]"
              />
            </label>
          </div>

          {/* Base URL & Runs on */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#EAE7E0]">
                Base URL <span className="text-red-400">*</span>
              </span>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://127.0.0.1:11434/v1"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#EAE7E0] placeholder:text-[#5F626B]"
              />
              <span className="block text-[11px] text-[#8C8E96]">
                Loopback http:// or public https:// endpoint.
              </span>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#EAE7E0]">Runs on</span>
              <select
                value={runsOn}
                onChange={(e) => setRunsOn(e.target.value as LocalConnectionMode)}
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm text-[#EAE7E0]"
              >
                <option value="browser">Browser-Direct (Your computer / CORS HTTPS)</option>
                <option value="server">Server-Side Bridge (Public HTTPS / Host server)</option>
              </select>
              <span className="block text-[11px] text-[#8C8E96]">
                The runtime that sends requests to this endpoint.
              </span>
            </label>
          </div>

          {/* API key & API Format */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
            <label className="space-y-1.5 block md:col-span-2">
              <span className="text-xs font-medium text-[#EAE7E0]">API key</span>
              <input
                type="password"
                autoComplete="off"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Optional"
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm font-mono text-[#EAE7E0] placeholder:text-[#5F626B]"
              />
              <span className="block text-[11px] text-[#8C8E96]">
                Optional. Kept strictly in session memory — never written to disk or localStorage. For persistent server auth, set <span className="font-mono text-[#C8C5BD]">CUSTOM_LLM_API_KEY</span> in server Secrets.
              </span>
            </label>

            <label className="space-y-1.5 block">
              <span className="text-xs font-medium text-[#EAE7E0]">API format</span>
              <select
                value={apiFormat}
                onChange={(e) => setApiFormat(e.target.value as LocalApiFormat)}
                className="w-full bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-sm text-[#EAE7E0]"
              >
                <option value="openai">OpenAI (/v1/chat/completions)</option>
                <option value="ollama">Ollama native (/api/chat)</option>
              </select>
            </label>
          </div>

          {/* Models Section */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-[#EAE7E0]">Models</span>
              <button
                type="button"
                onClick={handleFindModels}
                disabled={discovering}
                className="inline-flex items-center gap-1.5 text-xs text-[#9B9DA6] hover:text-[#EAE7E0] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`} />
                {discovering ? 'Finding...' : 'Find models'}
              </button>
            </div>

            {discoverNote && (
              <div className="px-3.5 py-2 border border-[#C5A059]/35 bg-[#C5A059]/5 text-xs text-[#EAE7E0]">
                {discoverNote}
              </div>
            )}

            {/* Desktop table headers */}
            <div className="hidden md:grid grid-cols-12 gap-2.5 text-[11px] text-[#8C8E96] px-0.5">
              <div className="col-span-3">Model ID</div>
              <div className="col-span-3">Display name</div>
              <div className="col-span-1">Context</div>
              <div className="col-span-1">Output</div>
              <div className="col-span-2">Efforts</div>
              <div className="col-span-2 pr-7">Accepts</div>
            </div>

            <div className="space-y-2.5">
              {models.map((m, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <input
                    value={m.id}
                    onChange={(e) => updateModelRow(idx, { id: e.target.value })}
                    placeholder="model-id"
                    aria-label="Model ID"
                    className="md:col-span-3 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs font-mono text-[#EAE7E0] placeholder:text-[#5F626B]"
                  />
                  <input
                    value={m.displayName}
                    onChange={(e) => updateModelRow(idx, { displayName: e.target.value })}
                    placeholder="Display Name"
                    aria-label="Display name"
                    className="md:col-span-3 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3 py-2 text-xs text-[#EAE7E0] placeholder:text-[#5F626B]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={m.contextWindow ?? ''}
                    onChange={(e) =>
                      updateModelRow(idx, {
                        contextWindow: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="Tokens"
                    aria-label="Context window tokens"
                    className="md:col-span-1 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-2.5 py-2 text-xs font-mono tabular-nums text-[#EAE7E0] placeholder:text-[#5F626B]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={m.maxOutput ?? ''}
                    onChange={(e) =>
                      updateModelRow(idx, {
                        maxOutput: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    placeholder="Tokens"
                    aria-label="Max output tokens"
                    className="md:col-span-1 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-2.5 py-2 text-xs font-mono tabular-nums text-[#EAE7E0] placeholder:text-[#5F626B]"
                  />
                  <select
                    value={m.efforts || 'default'}
                    onChange={(e) => updateModelRow(idx, { efforts: e.target.value as ModelEffortLevel })}
                    aria-label="Efforts"
                    className="md:col-span-2 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-2.5 py-2 text-xs text-[#EAE7E0]"
                  >
                    <option value="default">Default</option>
                    <option value="minimal">Minimal</option>
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                  </select>
                  <div className="md:col-span-2 flex items-center gap-1.5">
                    <select
                      value={m.accepts || 'images'}
                      onChange={(e) => updateModelRow(idx, { accepts: e.target.value as ModelAcceptsType })}
                      aria-label="Accepts"
                      className="flex-1 min-w-0 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-2.5 py-2 text-xs text-[#EAE7E0]"
                    >
                      <option value="text">Text</option>
                      <option value="images">Images</option>
                      <option value="multimodal">Multimodal</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => removeModelRow(idx)}
                      className="p-1.5 text-[#8C8E96] hover:text-red-300 shrink-0 cursor-pointer"
                      aria-label="Remove model"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setModels((prev) => [...prev, { ...EMPTY_MODEL }])}
              className="inline-flex items-center gap-1.5 text-xs text-[#9B9DA6] hover:text-[#EAE7E0] pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add model
            </button>
          </div>

          {/* Headers Section */}
          <div className="space-y-3 pt-1">
            <div className="text-xs font-semibold text-[#EAE7E0]">Headers</div>
            <div className="space-y-2.5">
              {headers.map((h, idx) => (
                <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <input
                    value={h.name}
                    onChange={(e) => updateHeaderRow(idx, { name: e.target.value })}
                    placeholder="Header-Name"
                    aria-label="Header name"
                    className="md:col-span-6 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#EAE7E0] placeholder:text-[#5F626B]"
                  />
                  <div className="md:col-span-6 flex items-center gap-2">
                    <input
                      type={isSensitiveHeader(h.name) ? 'password' : 'text'}
                      autoComplete="off"
                      value={h.value}
                      onChange={(e) => updateHeaderRow(idx, { value: e.target.value })}
                      placeholder={
                        h.sensitive && !h.value ? 'Sensitive — re-enter for session only' : 'value'
                      }
                      aria-label="Header value"
                      className="flex-1 bg-[#181A20] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2 text-xs font-mono text-[#EAE7E0] placeholder:text-[#5F626B]"
                    />
                    <button
                      type="button"
                      onClick={() => removeHeaderRow(idx)}
                      className="p-1.5 text-[#8C8E96] hover:text-red-300 shrink-0 cursor-pointer"
                      aria-label="Remove header"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setHeaders((prev) => [...prev, { name: '', value: '' }])}
              className="inline-flex items-center gap-1.5 text-xs text-[#9B9DA6] hover:text-[#EAE7E0] pt-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add header
            </button>
          </div>

          {!isEditing && (
            <label className="flex items-center gap-2 text-xs text-[#B8B5AC] pt-1 cursor-pointer">
              <input
                type="checkbox"
                checked={setAsDefault}
                onChange={(e) => setSetAsDefault(e.target.checked)}
                className="accent-[#C5A059]"
              />
              Set as default provider (routes with hybrid failover to Gemini Cloud)
            </label>
          )}

          {error && (
            <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
          )}

          {/* Footer */}
          <div className="space-y-2.5 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 bg-[#EAE7E0] hover:bg-white text-[#09090B] text-sm font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : 'Submit'}
            </button>

            {isEditing && onDeleted && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="w-full py-2 border border-red-500/35 hover:bg-red-950/30 text-xs text-red-300 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {deleting ? 'Removing...' : 'Delete custom provider'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
