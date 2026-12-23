import type { CustomHeaderEntry, LocalApiFormat } from '../types/machina.ts';

const ALLOWED_LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const FORBIDDEN_HEADERS = new Set(['host', 'content-length', 'transfer-encoding', 'connection', 'cookie', 'origin', 'referer']);

export function normalizeBrowserLocalEndpoint(raw: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Enter your endpoint URL (e.g. http://127.0.0.1:11434/v1 or https://your-endpoint.example.com/v1).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// or https:// endpoints are allowed.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Do not embed credentials inside the endpoint URL.');
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = ALLOWED_LOOPBACK_HOSTS.has(host);
  if (!isLoopback && parsed.protocol !== 'https:') {
    throw new Error('Remote custom endpoints must use https:// (http:// is allowed only for 127.0.0.1 or localhost).');
  }
  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

function buildBrowserHeaders(
  isJson: boolean,
  options?: { apiKey?: string; headers?: CustomHeaderEntry[] }
): Record<string, string> {
  const out: Record<string, string> = {};
  if (isJson) out['Content-Type'] = 'application/json';
  if (options?.headers) {
    for (const h of options.headers) {
      const name = (h.name || '').trim();
      const value = (h.value || '').trim();
      if (!name || !value) continue;
      if (!/^[A-Za-z0-9-]+$/.test(name)) continue;
      if (FORBIDDEN_HEADERS.has(name.toLowerCase())) continue;
      out[name] = value;
    }
  }
  const hasAuth = Object.keys(out).some((k) => k.toLowerCase() === 'authorization');
  if (!hasAuth && options?.apiKey?.trim()) {
    out['Authorization'] = `Bearer ${options.apiKey.trim()}`;
  }
  return out;
}

export async function browserListLocalModels(
  endpoint: string,
  apiFormat: LocalApiFormat,
  authOptions?: { apiKey?: string; headers?: CustomHeaderEntry[] }
): Promise<{ ok: boolean; latencyMs: number; models: string[]; message: string }> {
  const start = Date.now();
  try {
    const base = normalizeBrowserLocalEndpoint(endpoint);
    const cleanOllamaBase = base.endsWith('/v1') ? base.slice(0, -3) : base;
    const url =
      apiFormat === 'ollama'
        ? `${cleanOllamaBase}/api/tags`
        : `${base}${base.endsWith('/v1') ? '/models' : '/v1/models'}`;
    const headers = buildBrowserHeaders(false, authOptions);
    const res = await fetch(url, { method: 'GET', headers });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} from ${url}`);
    }
    const json = (await res.json()) as {
      models?: Array<{ name?: string; model?: string }>;
      data?: Array<{ id?: string }>;
    };
    const models =
      apiFormat === 'ollama'
        ? (json.models ?? []).map((m) => m.name || m.model || '').filter(Boolean)
        : (json.data ?? []).map((m) => m.id || '').filter(Boolean);
    const latencyMs = Date.now() - start;
    return {
      ok: true,
      latencyMs,
      models,
      message:
        models.length > 0
          ? `Connected directly from browser · ${models.length} model(s) found (${models.slice(0, 4).join(', ')}).`
          : 'Connected directly from browser, but no models were listed.',
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const raw = err instanceof Error ? err.message : 'Network error';
    return {
      ok: false,
      latencyMs,
      models: [],
      message: `Could not reach endpoint from browser (${raw}). Confirm it is running, CORS is enabled (for Ollama: setx OLLAMA_ORIGINS "*"), or switch to Server-Side Bridge for authenticated https:// endpoints.`,
    };
  }
}

export async function browserRunLocalChat(options: {
  endpoint: string;
  apiFormat: LocalApiFormat;
  model: string;
  systemInstruction: string;
  prompt: string;
  apiKey?: string;
  headers?: CustomHeaderEntry[];
}): Promise<{ text: string; model: string; latencyMs: number; estimatedTokens: number }> {
  const base = normalizeBrowserLocalEndpoint(options.endpoint);
  const start = Date.now();
  const headers = buildBrowserHeaders(true, { apiKey: options.apiKey, headers: options.headers });
  const messages = [
    { role: 'system', content: options.systemInstruction },
    { role: 'user', content: options.prompt },
  ];

  if (options.apiFormat === 'ollama') {
    const cleanOllamaBase = base.endsWith('/v1') ? base.slice(0, -3) : base;
    const res = await fetch(`${cleanOllamaBase}/api/chat`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model: options.model, messages, stream: false }),
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Ollama endpoint error (${res.status}): ${errText.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const text = (data.message?.content ?? '').trim();
    return {
      text: text || 'Empty response from Ollama endpoint.',
      model: `custom:${options.model}`,
      latencyMs: Date.now() - start,
      estimatedTokens:
        (data.prompt_eval_count ?? 0) + (data.eval_count ?? 0) ||
        Math.max(1, Math.ceil((options.systemInstruction.length + options.prompt.length + text.length) / 4)),
    };
  }

  const suffix = base.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';
  const res = await fetch(`${base}${suffix}`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model: options.model, messages, stream: false }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`OpenAI-compatible endpoint error (${res.status}): ${errText.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
  };
  const text = (data.choices?.[0]?.message?.content ?? '').trim();
  return {
    text: text || 'Empty response from custom endpoint.',
    model: `custom:${options.model}`,
    latencyMs: Date.now() - start,
    estimatedTokens:
      data.usage?.total_tokens ||
      Math.max(1, Math.ceil((options.systemInstruction.length + options.prompt.length + text.length) / 4)),
  };
}
