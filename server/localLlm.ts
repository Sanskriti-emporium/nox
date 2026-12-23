import dns from 'dns/promises';
import net from 'net';
import type { LocalApiFormat } from '../src/types/machina.ts';

export interface LocalChatResult {
  text: string;
  model: string;
  latencyMs: number;
  estimatedTokens: number;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
const BLOCKED_HOSTS = new Set(['metadata.google.internal', 'metadata.goog', 'instance-data']);

function isPrivateOrMetadataIp(ip: string): boolean {
  const clean = ip.replace(/^\[|\]$/g, '').toLowerCase();
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    if (parts[0] === 169 && parts[1] === 254) return true; // link-local / cloud metadata
    if (parts[0] === 10) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] === 0) return true;
    if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true; // CGNAT
  }
  if (net.isIPv6(clean)) {
    if (clean.startsWith('fe80:')) return true; // link-local
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true; // ULA private
    if (clean.startsWith('::ffff:169.254.')) return true;
  }
  return false;
}

/**
 * Synchronous structural validation for local loopback or public HTTPS custom endpoints.
 * Permits:
 *  - Loopback hosts (127.0.0.1, localhost, ::1) over http/https
 *  - Exact operator-configured LOCAL_LLM_BASE_URL
 *  - Public custom https:// endpoints (blocks private LAN CIDRs and cloud metadata hosts)
 */
export function validateLocalEndpoint(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    throw new Error('Model endpoint URL is required (e.g. http://127.0.0.1:11434 or https://your-endpoint.example.com).');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid endpoint URL format.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// or https:// endpoints are permitted.');
  }
  if (parsed.username || parsed.password) {
    throw new Error('Embedded credentials in endpoint URLs are not permitted. Use CUSTOM_LLM_API_KEY in server secrets instead.');
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTS.has(host)) {
    throw new Error('This endpoint hostname is blocked by security policy.');
  }

  const envBase = (process.env.LOCAL_LLM_BASE_URL || '').trim().replace(/\/+$/, '');
  const isEnvExactMatch = envBase.length > 0 && trimmed === envBase;
  const isLoopback = LOOPBACK_HOSTS.has(host);

  if (isEnvExactMatch || isLoopback) {
    return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Remote custom endpoints must use https:// (use http:// only for localhost / 127.0.0.1).');
  }
  if (net.isIP(host) && isPrivateOrMetadataIp(host)) {
    throw new Error('Private LAN and link-local metadata IP addresses are blocked by security policy.');
  }

  return parsed.origin + (parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, ''));
}

async function assertSafeOutboundUrl(rawUrl: string): Promise<string> {
  const base = validateLocalEndpoint(rawUrl);
  const parsed = new URL(base);
  const host = parsed.hostname.toLowerCase();
  const envBase = (process.env.LOCAL_LLM_BASE_URL || '').trim().replace(/\/+$/, '');

  if (LOOPBACK_HOSTS.has(host) || (envBase.length > 0 && base === envBase)) {
    return base;
  }

  // Resolve hostname DNS and reject any private/metadata/loopback resolution
  if (!net.isIP(host)) {
    try {
      const addresses = await dns.lookup(host, { all: true });
      for (const rec of addresses) {
        if (LOOPBACK_HOSTS.has(rec.address) || isPrivateOrMetadataIp(rec.address)) {
          throw new Error('Custom endpoint resolved to a restricted internal or metadata IP address.');
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('restricted')) throw err;
      throw new Error(`Unable to resolve custom endpoint host "${host}".`);
    }
  }
  return base;
}

const FORBIDDEN_CUSTOM_HEADERS = new Set([
  'host',
  'content-length',
  'transfer-encoding',
  'connection',
  'keep-alive',
  'upgrade',
  'proxy-authorization',
  'cookie',
  'origin',
  'referer',
]);

export function isSensitiveHeaderName(name: string): boolean {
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

export function sanitizeCustomHeaders(
  customHeaders?: Array<{ name?: string; value?: string }> | Record<string, string>
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!customHeaders) return out;
  const entries: Array<[string, string]> = Array.isArray(customHeaders)
    ? customHeaders.map((h) => [String(h?.name ?? ''), String(h?.value ?? '')])
    : Object.entries(customHeaders);
  for (const [rawName, rawValue] of entries) {
    const name = rawName.trim();
    const value = rawValue.trim();
    if (!name || !value) continue;
    if (!/^[A-Za-z0-9-]+$/.test(name)) continue;
    if (FORBIDDEN_CUSTOM_HEADERS.has(name.toLowerCase())) continue;
    if (/[\r\n]/.test(value)) continue;
    out[name] = value;
  }
  return out;
}

function buildAuthHeaders(
  isJson = false,
  options?: { apiKey?: string; headers?: Array<{ name?: string; value?: string }> | Record<string, string> }
): Record<string, string> {
  const headers: Record<string, string> = {};
  if (isJson) headers['Content-Type'] = 'application/json';
  const custom = sanitizeCustomHeaders(options?.headers);
  Object.assign(headers, custom);
  const hasAuth = Object.keys(headers).some((k) => k.toLowerCase() === 'authorization');
  const transientKey = (options?.apiKey || '').trim();
  const envKey = (process.env.CUSTOM_LLM_API_KEY || '').trim();
  if (!hasAuth && (transientKey || envKey)) {
    headers['Authorization'] = `Bearer ${transientKey || envKey}`;
  }
  return headers;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, redirect: 'manual', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function listLocalModels(
  endpoint: string,
  apiFormat: LocalApiFormat,
  timeoutMs = 8000,
  authOptions?: { apiKey?: string; headers?: Array<{ name?: string; value?: string }> | Record<string, string> }
): Promise<string[]> {
  const base = await assertSafeOutboundUrl(endpoint);
  const headers = buildAuthHeaders(false, authOptions);
  if (apiFormat === 'ollama') {
    const cleanBase = base.endsWith('/v1') ? base.slice(0, -3) : base;
    const res = await fetchWithTimeout(`${cleanBase}/api/tags`, { method: 'GET', headers }, timeoutMs);
    if (!res.ok) {
      throw new Error(`Ollama endpoint returned HTTP ${res.status} from ${cleanBase}/api/tags`);
    }
    const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    return (data.models ?? [])
      .map((m) => m.name || m.model || '')
      .filter(Boolean);
  }
  const pathSuffix = base.endsWith('/v1') ? '/models' : '/v1/models';
  const res = await fetchWithTimeout(`${base}${pathSuffix}`, { method: 'GET', headers }, timeoutMs);
  if (!res.ok) {
    throw new Error(`OpenAI-compatible endpoint returned HTTP ${res.status} from ${base}${pathSuffix}`);
  }
  const data = (await res.json()) as { data?: Array<{ id?: string }> };
  return (data.data ?? []).map((m) => m.id || '').filter(Boolean);
}

export async function checkLocalHealth(
  endpoint: string,
  apiFormat: LocalApiFormat,
  authOptions?: { apiKey?: string; headers?: Array<{ name?: string; value?: string }> | Record<string, string> }
): Promise<{ ok: boolean; latencyMs: number; models: string[]; message: string }> {
  const start = Date.now();
  try {
    const models = await listLocalModels(endpoint, apiFormat, 6000, authOptions);
    const latencyMs = Date.now() - start;
    if (models.length === 0) {
      return {
        ok: true,
        latencyMs,
        models: [],
        message: `Connected to ${apiFormat} endpoint, but no models were listed.`,
      };
    }
    return {
      ok: true,
      latencyMs,
      models,
      message: `Connected · ${models.length} model(s) detected: ${models.slice(0, 4).join(', ')}`,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to reach endpoint.';
    return {
      ok: false,
      latencyMs: Date.now() - start,
      models: [],
      message: `${msg} (Use a public https:// tunnel URL for Server-Side Bridge in cloud preview, or switch to Browser-Direct for localhost.)`,
    };
  }
}

export async function runLocalChat(options: {
  endpoint: string;
  apiFormat: LocalApiFormat;
  model: string;
  input: string;
  systemInstruction?: string;
  timeoutMs?: number;
  apiKey?: string;
  headers?: Array<{ name?: string; value?: string }> | Record<string, string>;
}): Promise<LocalChatResult> {
  const base = await assertSafeOutboundUrl(options.endpoint);
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 60000, 5000), 180000);
  const start = Date.now();
  const headers = buildAuthHeaders(true, { apiKey: options.apiKey, headers: options.headers });

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (options.systemInstruction) {
    messages.push({ role: 'system', content: options.systemInstruction });
  }
  messages.push({ role: 'user', content: options.input });

  if (options.apiFormat === 'ollama') {
    const cleanBase = base.endsWith('/v1') ? base.slice(0, -3) : base;
    const res = await fetchWithTimeout(
      `${cleanBase}/api/chat`,
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: options.model,
          messages,
          stream: false,
        }),
      },
      timeoutMs
    );
    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Ollama error (${res.status}): ${errBody.slice(0, 240)}`);
    }
    const data = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const text = (data.message?.content ?? '').trim();
    const latencyMs = Date.now() - start;
    const estimatedTokens =
      (data.prompt_eval_count ?? 0) + (data.eval_count ?? 0) ||
      Math.max(1, Math.ceil(((options.systemInstruction?.length ?? 0) + options.input.length + text.length) / 4));
    return { text: text || 'Empty response from Ollama endpoint.', model: options.model, latencyMs, estimatedTokens };
  }

  const pathSuffix = base.endsWith('/v1') ? '/chat/completions' : '/v1/chat/completions';
  const res = await fetchWithTimeout(
    `${base}${pathSuffix}`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: options.model,
        messages,
        stream: false,
      }),
    },
    timeoutMs
  );
  if (!res.ok) {
    const errBody = await res.text();
    throw new Error(`OpenAI-compatible error (${res.status}): ${errBody.slice(0, 240)}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { total_tokens?: number };
  };
  const text = (data.choices?.[0]?.message?.content ?? '').trim();
  const latencyMs = Date.now() - start;
  const estimatedTokens =
    data.usage?.total_tokens ||
    Math.max(1, Math.ceil(((options.systemInstruction?.length ?? 0) + options.input.length + text.length) / 4));
  return { text: text || 'Empty response from custom endpoint.', model: options.model, latencyMs, estimatedTokens };
}
