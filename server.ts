import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import fs from 'fs';
import {
  addMemoryEntry,
  appendAudit,
  createBackupSnapshot,
  detectMemoryConflict,
  getDb,
  getMemoryCounts,
  hashPasscode,
  isAuthClaimed,
  isEnvPasscodeActive,
  listBackups,
  makeId,
  restoreBackup,
  saveDb,
  searchMemories,
  verifyPasscode,
} from './server/store.ts';
import { checkGeminiHealth, isGeminiConfigured, runGeminiInteraction } from './server/gemini.ts';
import {
  checkLocalHealth,
  isSensitiveHeaderName,
  listLocalModels,
  runLocalChat,
  validateLocalEndpoint,
} from './server/localLlm.ts';
import {
  deleteWorkspaceFile,
  ensureWorkspaceSeeded,
  listWorkspace,
  readWorkspaceFile,
  resolveSafePath,
  runAllowlistedTool,
  writeWorkspaceFile,
} from './server/workspace.ts';
import {
  buildOracleContextForCore,
  computePredictionAccuracy,
  detectCorrelations,
  generateOracleForecast,
  ingestWorldIntelligence,
  resolveOracleForecast,
} from './server/oracle.ts';
import {
  ensureSandboxInitialized,
  evaluateImprovementInSandbox,
  executeIsolatedRepair,
  generateImprovementProposals,
  getSandboxStatus,
  injectTestBug,
} from './server/evolution.ts';
import { runAutonomousAudit } from './server/auditEngine.ts';
import { runAutonomousCycle, syncCycleScheduler } from './server/cycleEngine.ts';
import type {
  AcceptanceStatus,
  AgentMission,
  ApprovalRequest,
  CustomHeaderEntry,
  CustomModelSpec,
  CustomProviderPreset,
  EpistemeStatus,
  ForecastHorizon,
  LocalApiFormat,
  LocalConnectionMode,
  MemoryCategory,
  ModelAcceptsType,
  ModelEffortLevel,
  OracleDomain,
  PermissionLevel,
  ProviderConfig,
  RoutingMode,
  SystemMetrics,
} from './src/types/machina.ts';

ensureWorkspaceSeeded();
ensureSandboxInitialized();
getDb();
syncCycleScheduler();

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// In-memory Founder session tokens (never stored in browser localStorage)
interface SessionRecord {
  actor: string;
  createdAt: number;
  expiresAt: number;
}
const activeSessions = new Map<string, SessionRecord>();
const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

function extractBearer(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function isAuthenticated(req: Request): boolean {
  const token = extractBearer(req);
  if (!token) return false;
  const session = activeSessions.get(token);
  if (!session) return false;
  if (Date.now() > session.expiresAt) {
    activeSessions.delete(token);
    return false;
  }
  return true;
}

function requireFounderAuth(req: Request, res: Response, next: NextFunction): void {
  if (!isAuthenticated(req)) {
    res.status(401).json({
      error: 'Founder authentication required for this protected action.',
      code: 'FOUNDER_AUTH_REQUIRED',
    });
    return;
  }
  next();
}

function safeCompareString(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function collectSystemMetrics(): SystemMetrics {
  const cpus = os.cpus();
  const total = os.totalmem();
  const free = os.freemem();
  const procMem = process.memoryUsage();
  return {
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    nodeVersion: process.version,
    cpuModel: cpus[0]?.model ?? 'Virtual CPU',
    cpuCores: cpus.length,
    loadAvg1m: Number((os.loadavg()[0] ?? 0).toFixed(2)),
    memTotalBytes: total,
    memFreeBytes: free,
    memUsedBytes: total - free,
    processRssBytes: procMem.rss,
    processHeapUsedBytes: procMem.heapUsed,
    uptimeSeconds: Math.floor(process.uptime()),
    gpuStatus: 'Not exposed in cloud container (Target: RTX 4050 · 6 GB VRAM)',
    targetHardwareProfile: 'Lenovo LOQ · Intel Core i7-13th Gen · RTX 4050 6 GB · 16 GB RAM · Windows 11',
    runtimeMode: 'Cloud Web Runtime (Sandboxed)',
    timestamp: new Date().toISOString(),
  };
}

function resolveActiveCustomOrLocalProvider(): ProviderConfig | undefined {
  const db = getDb();
  const defId = db.settings.defaultProviderId;
  if (defId && defId !== 'gemini_cloud') {
    const found = db.providers.find((p) => p.id === defId);
    if (found) return found;
  }
  return db.providers.find((p) => p.id === 'ollama_local');
}

function recordUsage(entry: {
  providerId?: string;
  model: string;
  subsystem: string;
  latencyMs: number;
  inputChars: number;
  outputChars: number;
  estimatedTokens: number;
  status: 'ok' | 'error' | 'timeout' | 'fallback';
  errorMessage?: string;
}): void {
  const db = getDb();
  const providerId = entry.providerId || 'gemini_cloud';
  db.modelUsage.unshift({
    id: makeId('use'),
    providerId,
    createdAt: new Date().toISOString(),
    model: entry.model,
    subsystem: entry.subsystem,
    latencyMs: entry.latencyMs,
    inputChars: entry.inputChars,
    outputChars: entry.outputChars,
    estimatedTokens: entry.estimatedTokens,
    status: entry.status,
    errorMessage: entry.errorMessage,
  });
  if (db.modelUsage.length > 200) db.modelUsage = db.modelUsage.slice(0, 200);
  const prov = db.providers.find((p) => p.id === providerId);
  if (prov) {
    prov.lastCheckedAt = new Date().toISOString();
    prov.lastLatencyMs = entry.latencyMs;
    prov.status = entry.status === 'error' ? 'degraded' : 'healthy';
  }
  saveDb();
}

async function runRoutedIntelligence(options: {
  input: string;
  systemInstruction?: string;
  timeoutMs?: number;
  retries?: number;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  transientApiKey?: string;
  transientHeaders?: CustomHeaderEntry[];
}): Promise<{
  providerId: string;
  text: string;
  model: string;
  latencyMs: number;
  estimatedTokens: number;
  usedFallback: boolean;
}> {
  const db = getDb();
  const mode = db.settings.activeProvider || 'gemini_cloud';
  const targetLocal = resolveActiveCustomOrLocalProvider();
  const cloudProvider = db.providers.find((p) => p.id === 'gemini_cloud');

  const callCloud = async (usedFallback: boolean) => {
    const r = await runGeminiInteraction({
      model: db.settings.preferredModel,
      fallbackModel: db.settings.fallbackModel,
      systemInstruction: options.systemInstruction,
      input: options.input,
      timeoutMs: options.timeoutMs ?? cloudProvider?.maxTimeoutMs ?? 45000,
      retries: options.retries ?? cloudProvider?.retries ?? 1,
      thinkingLevel: options.thinkingLevel ?? 'low',
    });
    return {
      providerId: 'gemini_cloud',
      text: r.text,
      model: r.model,
      latencyMs: r.latencyMs,
      estimatedTokens: r.estimatedTokens,
      usedFallback: usedFallback || r.usedFallback,
    };
  };

  const callLocal = async (usedFallback: boolean) => {
    const endpoint = targetLocal?.isCustom ? targetLocal.endpoint : db.settings.localEndpoint;
    const apiFormat: LocalApiFormat =
      targetLocal?.isCustom && (targetLocal.apiFormat === 'ollama' || targetLocal.apiFormat === 'openai')
        ? targetLocal.apiFormat
        : db.settings.localApiFormat;
    const model = targetLocal?.isCustom ? targetLocal.activeModel : db.settings.localModel;
    const persistedHeaders = (targetLocal?.headers ?? []).filter((h) => !h.sensitive);
    const mergedHeaders = [...persistedHeaders, ...(options.transientHeaders ?? [])];
    const r = await runLocalChat({
      endpoint,
      apiFormat,
      model,
      systemInstruction: options.systemInstruction,
      input: options.input,
      timeoutMs: targetLocal?.maxTimeoutMs ?? 60000,
      apiKey: options.transientApiKey,
      headers: mergedHeaders,
    });
    const pid = targetLocal?.id || 'ollama_local';
    return {
      providerId: pid,
      text: r.text,
      model: targetLocal?.isCustom ? `${pid}:${r.model}` : `local:${r.model}`,
      latencyMs: r.latencyMs,
      estimatedTokens: r.estimatedTokens,
      usedFallback,
    };
  };

  if (mode === 'ollama_local') {
    return callLocal(false);
  }
  if (mode === 'hybrid_local_first') {
    try {
      return await callLocal(false);
    } catch {
      return callCloud(true);
    }
  }
  if (mode === 'hybrid_cloud_first') {
    try {
      return await callCloud(false);
    } catch {
      return callLocal(true);
    }
  }
  return callCloud(false);
}

function getAuthPayload(req: Request) {
  const db = getDb();
  return {
    isClaimed: isAuthClaimed(),
    envPasscodeActive: isEnvPasscodeActive(),
    authenticated: isAuthenticated(req),
    founderName: db.settings.founderName,
    organization: db.settings.organization,
  };
}

// =========================================================================
// AUTH ROUTES
// =========================================================================
app.get('/api/auth/status', (req, res) => {
  res.json(getAuthPayload(req));
});

app.post('/api/auth/claim', (req, res) => {
  if (isEnvPasscodeActive()) {
    res.status(409).json({ error: 'Server environment passcode is active; first-run claim is disabled.' });
    return;
  }
  if (isAuthClaimed()) {
    res.status(409).json({ error: 'Founder passcode has already been claimed. Sign in instead.' });
    return;
  }
  const passcode = String(req.body?.passcode ?? '');
  if (passcode.trim().length < 6) {
    res.status(400).json({ error: 'Founder passcode must be at least 6 characters.' });
    return;
  }
  const { salt, hash } = hashPasscode(passcode.trim());
  const db = getDb();
  db.founderAuth = { salt, hash, claimedAt: new Date().toISOString() };
  saveDb();

  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, {
    actor: db.settings.founderName,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'security',
    action: 'Founder passcode claimed and session initialized',
    level: 3,
    outcome: 'allowed',
    details: 'Passcode hashed with scrypt and unique 16-byte random salt.',
  });

  res.json({ token, auth: getAuthPayload({ ...req, headers: { ...req.headers, authorization: `Bearer ${token}` } } as Request) });
});

app.post('/api/auth/login', (req, res) => {
  const passcode = String(req.body?.passcode ?? '').trim();
  if (!passcode) {
    res.status(400).json({ error: 'Passcode is required.' });
    return;
  }
  const db = getDb();
  let valid = false;
  if (isEnvPasscodeActive()) {
    valid = safeCompareString(passcode, process.env.MACHINA_FOUNDER_PASSCODE!.trim());
  } else if (db.founderAuth.salt && db.founderAuth.hash) {
    valid = verifyPasscode(passcode, db.founderAuth.salt, db.founderAuth.hash);
  } else {
    res.status(409).json({ error: 'Founder passcode has not been claimed yet. Complete first-run setup.' });
    return;
  }

  if (!valid) {
    appendAudit({
      actor: 'Unknown Caller',
      subsystem: 'security',
      action: 'Failed Founder sign-in attempt',
      level: 3,
      outcome: 'denied',
      details: 'Invalid passcode rejected by server-side scrypt/timingSafeEqual check.',
    });
    res.status(401).json({ error: 'Invalid Founder passcode.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  activeSessions.set(token, {
    actor: db.settings.founderName,
    createdAt: Date.now(),
    expiresAt: Date.now() + SESSION_TTL_MS,
  });

  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'security',
    action: 'Founder session authenticated',
    level: 3,
    outcome: 'allowed',
    details: 'Issued in-memory bearer session token.',
  });

  res.json({ token, auth: getAuthPayload({ ...req, headers: { ...req.headers, authorization: `Bearer ${token}` } } as Request) });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractBearer(req);
  if (token) activeSessions.delete(token);
  res.json({ ok: true });
});

// =========================================================================
// OVERVIEW & SYSTEM METRICS
// =========================================================================
app.get('/api/overview', (req, res) => {
  const db = getDb();
  const cloudProvider = db.providers.find((p) => p.id === 'gemini_cloud');
  if (cloudProvider && !isGeminiConfigured()) {
    cloudProvider.status = 'unconfigured';
  }
  const counts = getMemoryCounts();
  const conflictingMemories = db.memories.filter((m) => m.episteme === 'conflicting').length;
  const targetLocal = resolveActiveCustomOrLocalProvider();
  const localLabel = targetLocal?.isCustom
    ? `${targetLocal.id}:${targetLocal.activeModel}`
    : `local:${db.settings.localModel}`;
  const activeModelDisplay =
    db.settings.activeProvider === 'ollama_local'
      ? localLabel
      : db.settings.activeProvider === 'hybrid_local_first'
        ? `${localLabel} → ${db.settings.preferredModel}`
        : db.settings.activeProvider === 'hybrid_cloud_first'
          ? `${db.settings.preferredModel} → ${localLabel}`
          : db.settings.preferredModel;
  res.json({
    activeModel: activeModelDisplay,
    activeProvider: db.settings.activeProvider,
    providers: db.providers,
    agents: db.agents,
    tasks: db.tasks,
    pendingApprovals: db.approvals.filter((a) => a.status === 'pending').length,
    memoryCounts: counts,
    memoryTotal: db.memories.length,
    conflictingMemories,
    recentAudit: db.auditLogs.slice(0, 12),
    recentUsage: db.modelUsage.slice(0, 12),
    emergencyStop: db.settings.emergencyStop,
    auth: getAuthPayload(req),
    settings: db.settings,
    geminiConfigured: isGeminiConfigured(),
    metrics: collectSystemMetrics(),
    oracleSummary: {
      eventCount: db.oracleEvents.length,
      forecastCount: db.oracleForecasts.length,
      pendingForecasts: db.oracleForecasts.filter((f) => f.status === 'pending').length,
      avgBrierScore: computePredictionAccuracy().avgBrierScore,
      openIncidents: db.auditIncidents.filter(
        (i) => i.repairStatus !== 'repaired_verified' && i.repairStatus !== 'wont_fix'
      ).length,
      verifiedRepairs: db.repairJobs.filter((r) => r.status === 'repaired_verified').length,
      rolledBackRepairs: db.repairJobs.filter((r) => r.status === 'rolled_back').length,
      cycleEnabled: Boolean(db.cycleConfig?.enabled),
    },
  });
});

app.get('/api/system/metrics', (_req, res) => {
  res.json(collectSystemMetrics());
});

// =========================================================================
// PROVIDERS & USAGE
// =========================================================================
app.get('/api/providers', (_req, res) => {
  const db = getDb();
  res.json({ providers: db.providers, usage: db.modelUsage.slice(0, 50) });
});

app.post('/api/providers/discover', async (req, res) => {
  const rawEndpoint = String(req.body?.endpoint || '');
  const apiFormat = (req.body?.apiFormat === 'ollama' ? 'ollama' : 'openai') as LocalApiFormat;
  const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;
  const headers = Array.isArray(req.body?.headers) ? req.body.headers : undefined;
  try {
    const models = await listLocalModels(rawEndpoint, apiFormat, 8000, { apiKey, headers });
    res.json({ ok: true, models, endpoint: rawEndpoint, apiFormat });
  } catch (err) {
    res.status(502).json({
      ok: false,
      models: [],
      error: err instanceof Error ? err.message : 'Unable to discover models from endpoint.',
    });
  }
});

app.post('/api/providers/custom', (req, res) => {
  const db = getDb();
  const id = String(req.body?.id ?? '').trim().toLowerCase();
  const name = String(req.body?.name ?? '').trim();
  const rawEndpoint = String(req.body?.endpoint ?? '').trim();
  const runsOn: LocalConnectionMode = req.body?.runsOn === 'server' ? 'server' : 'browser';
  const presetRaw = String(req.body?.preset || 'openai_compatible');
  const preset: CustomProviderPreset =
    presetRaw === 'ollama' || presetRaw === 'lmstudio' || presetRaw === 'openai_compatible'
      ? presetRaw
      : 'openai_compatible';
  const apiFormat: LocalApiFormat = req.body?.apiFormat === 'ollama' ? 'ollama' : 'openai';

  if (!/^[a-z0-9_-]{2,48}$/.test(id)) {
    res.status(400).json({ error: 'Provider ID must be 2-48 lowercase letters, numbers, hyphens, or underscores.' });
    return;
  }
  if (id === 'gemini_cloud' || id === 'ollama_local') {
    res.status(400).json({ error: 'This Provider ID is reserved for a built-in provider.' });
    return;
  }
  if (!name) {
    res.status(400).json({ error: 'Display name is required.' });
    return;
  }

  let validatedEndpoint: string;
  try {
    validatedEndpoint = validateLocalEndpoint(rawEndpoint);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid Base URL.' });
    return;
  }

  const rawSpecs: unknown[] = Array.isArray(req.body?.modelSpecs) ? req.body.modelSpecs : [];
  const modelSpecs: CustomModelSpec[] = [];
  const seenModelIds = new Set<string>();
  const validEfforts = new Set<ModelEffortLevel>(['default', 'minimal', 'low', 'medium', 'high']);
  const validAccepts = new Set<ModelAcceptsType>(['text', 'images', 'multimodal']);
  for (const s of rawSpecs) {
    const obj = (s || {}) as Record<string, unknown>;
    const mid = String(obj.id ?? '').trim();
    if (!mid || seenModelIds.has(mid)) continue;
    seenModelIds.add(mid);
    const contextNum = Number(obj.contextWindow);
    const maxOutNum = Number(obj.maxOutput);
    const eff = String(obj.efforts || 'default') as ModelEffortLevel;
    const acc = String(obj.accepts || 'text') as ModelAcceptsType;
    modelSpecs.push({
      id: mid,
      displayName: String(obj.displayName || mid).trim() || mid,
      contextWindow: Number.isFinite(contextNum) && contextNum > 0 ? Math.round(contextNum) : undefined,
      maxOutput: Number.isFinite(maxOutNum) && maxOutNum > 0 ? Math.round(maxOutNum) : undefined,
      efforts: validEfforts.has(eff) ? eff : 'default',
      accepts: validAccepts.has(acc) ? acc : 'text',
    });
  }

  const models = modelSpecs.map((m) => m.id);
  const requestedActive = String(req.body?.activeModel ?? '').trim();
  const activeModel = requestedActive && models.includes(requestedActive) ? requestedActive : models[0] || '';

  // Never persist secret header values (Authorization, x-api-key, token, secret, etc.) or raw apiKey to disk
  const rawHeaders: unknown[] = Array.isArray(req.body?.headers) ? req.body.headers : [];
  const sanitizedStoredHeaders: CustomHeaderEntry[] = [];
  for (const h of rawHeaders) {
    const obj = (h || {}) as Record<string, unknown>;
    const hName = String(obj.name ?? '').trim();
    const hVal = String(obj.value ?? '').trim();
    if (!hName || !/^[A-Za-z0-9-]+$/.test(hName)) continue;
    const sensitive = isSensitiveHeaderName(hName) || Boolean(obj.sensitive);
    sanitizedStoredHeaders.push({
      name: hName,
      value: sensitive ? '' : hVal,
      sensitive,
    });
  }

  const apiKeyEnvRef =
    typeof req.body?.apiKeyEnvRef === 'string' && /^[A-Z0-9_]{0,64}$/.test(req.body.apiKeyEnvRef.trim())
      ? req.body.apiKeyEnvRef.trim()
      : 'CUSTOM_LLM_API_KEY';

  const existing = db.providers.find((p) => p.id === id);
  const nextProvider: ProviderConfig = {
    id,
    name: name.slice(0, 80),
    type: 'local',
    endpoint: validatedEndpoint,
    models,
    activeModel,
    status: existing?.status || 'unconfigured',
    priority: existing?.priority ?? db.providers.length + 1,
    maxTimeoutMs: Number(req.body?.maxTimeoutMs) || existing?.maxTimeoutMs || 60000,
    retries: typeof req.body?.retries === 'number' ? Math.min(3, Math.max(0, req.body.retries)) : (existing?.retries ?? 0),
    notes:
      typeof req.body?.notes === 'string' && req.body.notes.trim()
        ? req.body.notes.trim().slice(0, 300)
        : `Custom ${apiFormat === 'ollama' ? 'Ollama' : 'OpenAI-compatible'} endpoint (${runsOn === 'browser' ? 'Browser-Direct' : 'Server-Side Bridge'}).`,
    lastCheckedAt: existing?.lastCheckedAt,
    lastLatencyMs: existing?.lastLatencyMs,
    isCustom: true,
    preset,
    apiFormat,
    runsOn,
    modelSpecs,
    headers: sanitizedStoredHeaders,
    apiKeyEnvRef,
  };

  if (existing) {
    Object.assign(existing, nextProvider);
  } else {
    db.providers.push(nextProvider);
  }

  if (req.body?.setAsDefault === true) {
    db.settings.defaultProviderId = id;
    if (db.settings.activeProvider === 'gemini_cloud') {
      db.settings.activeProvider = 'hybrid_local_first';
    }
  }
  saveDb();

  appendAudit({
    actor: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
    subsystem: 'providers',
    action: `${existing ? 'Updated' : 'Added'} custom provider: ${nextProvider.name} (${id})`,
    level: 1,
    outcome: 'allowed',
    details: `${validatedEndpoint} · ${models.length} model(s) · runsOn=${runsOn} (secrets excluded from disk)`,
  });

  res.json({ provider: nextProvider, providers: db.providers, settings: db.settings });
});

app.delete('/api/providers/:id', (req, res) => {
  const db = getDb();
  const id = req.params.id;
  if (id === 'gemini_cloud' || id === 'ollama_local') {
    res.status(400).json({ error: 'Built-in providers cannot be deleted.' });
    return;
  }
  const idx = db.providers.findIndex((p) => p.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Custom provider not found.' });
    return;
  }
  const [removed] = db.providers.splice(idx, 1);
  if (db.settings.defaultProviderId === id) {
    db.settings.defaultProviderId = 'gemini_cloud';
    db.settings.activeProvider = 'gemini_cloud';
  }
  saveDb();
  appendAudit({
    actor: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
    subsystem: 'providers',
    action: `Removed custom provider: ${removed.name} (${id})`,
    level: 1,
    outcome: 'allowed',
    details: removed.endpoint,
  });
  res.json({ ok: true, deletedId: id, settings: db.settings });
});

app.post('/api/providers/:id/check', async (req, res) => {
  const db = getDb();
  const provider = db.providers.find((p) => p.id === req.params.id);
  if (!provider) {
    res.status(404).json({ error: 'Provider not found.' });
    return;
  }
  if (provider.id === 'ollama_local' || provider.isCustom) {
    const endpoint = String(
      req.body?.endpoint || (provider.isCustom ? provider.endpoint : db.settings.localEndpoint) || provider.endpoint
    );
    const apiFormat = (
      req.body?.apiFormat ||
      (provider.isCustom && (provider.apiFormat === 'ollama' || provider.apiFormat === 'openai')
        ? provider.apiFormat
        : db.settings.localApiFormat) ||
      'openai'
    ) as LocalApiFormat;
    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey : undefined;
    const transientHeaders = Array.isArray(req.body?.headers) ? req.body.headers : [];
    const storedSafeHeaders = (provider.headers ?? []).filter((h) => !h.sensitive);
    const health = await checkLocalHealth(endpoint, apiFormat, {
      apiKey,
      headers: [...storedSafeHeaders, ...transientHeaders],
    });
    provider.endpoint = endpoint;
    provider.status = health.ok ? 'healthy' : 'offline';
    provider.lastCheckedAt = new Date().toISOString();
    provider.lastLatencyMs = health.latencyMs;
    if (health.models.length > 0) {
      const merged = Array.from(new Set([...health.models, ...provider.models]));
      provider.models = merged;
      if (!merged.includes(provider.activeModel)) {
        provider.activeModel = health.models[0];
        if (provider.id === 'ollama_local') db.settings.localModel = health.models[0];
      }
    }
    saveDb();
    appendAudit({
      actor: 'MACHINA Core',
      subsystem: 'providers',
      action: `Health check on ${provider.name}`,
      level: 0,
      outcome: health.ok ? 'allowed' : 'error',
      details: health.message,
    });
    res.json({ provider, ...health });
    return;
  }
  const health = await checkGeminiHealth(provider.activeModel);
  provider.status = health.ok ? 'healthy' : isGeminiConfigured() ? 'degraded' : 'unconfigured';
  provider.lastCheckedAt = new Date().toISOString();
  provider.lastLatencyMs = health.latencyMs;
  saveDb();
  appendAudit({
    actor: 'MACHINA Core',
    subsystem: 'providers',
    action: `Health check on ${provider.name}`,
    level: 0,
    outcome: health.ok ? 'allowed' : 'error',
    details: health.message,
  });
  res.json({ provider, ...health });
});

app.post('/api/providers/ollama_local/discover', async (req, res) => {
  const db = getDb();
  const endpoint = String(req.body?.endpoint || db.settings.localEndpoint || 'http://127.0.0.1:11434');
  const apiFormat = (req.body?.apiFormat || db.settings.localApiFormat || 'ollama') as LocalApiFormat;
  try {
    const models = await listLocalModels(endpoint, apiFormat, 8000);
    const provider = db.providers.find((p) => p.id === 'ollama_local');
    if (provider && models.length > 0) {
      provider.models = Array.from(new Set([...models, ...provider.models]));
      provider.endpoint = endpoint;
      provider.status = 'healthy';
      provider.lastCheckedAt = new Date().toISOString();
      saveDb();
    }
    res.json({ ok: true, models, endpoint, apiFormat });
  } catch (err) {
    res.status(502).json({
      ok: false,
      models: [],
      error: err instanceof Error ? err.message : 'Unable to discover local models.',
    });
  }
});

app.patch('/api/providers/:id', (req, res) => {
  const db = getDb();
  const provider = db.providers.find((p) => p.id === req.params.id);
  if (!provider) {
    res.status(404).json({ error: 'Provider not found.' });
    return;
  }
  if (typeof req.body?.endpoint === 'string' && (provider.id === 'ollama_local' || provider.isCustom)) {
    try {
      const validated = validateLocalEndpoint(req.body.endpoint);
      provider.endpoint = validated;
      if (provider.id === 'ollama_local') db.settings.localEndpoint = validated;
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid endpoint.' });
      return;
    }
  }
  if (typeof req.body?.activeModel === 'string' && req.body.activeModel.trim()) {
    const chosen = req.body.activeModel.trim();
    if (provider.id === 'gemini_cloud' && provider.models.includes(chosen)) {
      provider.activeModel = chosen;
      db.settings.preferredModel = chosen;
    } else if (provider.id === 'ollama_local' || provider.isCustom) {
      if (!provider.models.includes(chosen)) {
        provider.models = [chosen, ...provider.models];
      }
      provider.activeModel = chosen;
      if (provider.id === 'ollama_local') db.settings.localModel = chosen;
    }
  }
  if (Array.isArray(req.body?.discoveredModels) && (provider.id === 'ollama_local' || provider.isCustom)) {
    const cleaned = req.body.discoveredModels.map(String).map((s: string) => s.trim()).filter(Boolean);
    if (cleaned.length > 0) {
      provider.models = Array.from(new Set([...cleaned, ...provider.models]));
      provider.status = 'healthy';
      provider.lastCheckedAt = new Date().toISOString();
    }
  }
  if (typeof req.body?.maxTimeoutMs === 'number') {
    provider.maxTimeoutMs = Math.min(180000, Math.max(5000, req.body.maxTimeoutMs));
  }
  if (typeof req.body?.retries === 'number') {
    provider.retries = Math.min(3, Math.max(0, Math.round(req.body.retries)));
  }
  saveDb();
  res.json({ provider, settings: db.settings });
});

// =========================================================================
// CONVERSATIONS (AI CORE)
// =========================================================================
app.get('/api/conversations', (_req, res) => {
  res.json({ conversations: getDb().conversations });
});

app.post('/api/conversations', (req, res) => {
  const db = getDb();
  const ts = new Date().toISOString();
  const title = String(req.body?.title || 'New Strategic Directive').slice(0, 80);
  const thread = {
    id: makeId('thr'),
    title,
    createdAt: ts,
    updatedAt: ts,
    messages: [],
  };
  db.conversations.unshift(thread);
  saveDb();
  res.json({ thread });
});

function buildConversationContext(thread: { messages: Array<{ role: string; content: string }> }, userText: string, voiceMode: boolean, locale: string) {
  const db = getDb();
  const relevantMemories = searchMemories(userText).slice(0, 5);
  const verifiedInst = db.memories.filter((m) => m.category === 'institutional' && m.episteme === 'verified').slice(0, 3);
  const memMap = new Map(verifiedInst.concat(relevantMemories).map((m) => [m.id, m]));
  const memoryBlock = Array.from(memMap.values())
    .map((m) => `[${m.category} | ${m.episteme}] ${m.subject}: ${m.content}`)
    .join('\n');

  const historyBlock = thread.messages
    .slice(-10)
    .map((m) => `${m.role === 'user' ? 'Founder' : 'MACHINA'}: ${m.content}`)
    .join('\n');

  const oracleContext = buildOracleContextForCore(userText);
  const openInc = db.auditIncidents.filter((i) => i.repairStatus !== 'repaired_verified' && i.repairStatus !== 'wont_fix').length;
  const memPct = (((os.totalmem() - os.freemem()) / Math.max(1, os.totalmem())) * 100).toFixed(1);

  const systemInstruction = `You are CAPODECINA MACHINA, the institutional AI intelligence core of ATLIERS serving Founder ${db.settings.founderName}.
Tone: Intelligent, calm, architectural, precise, concise, never sycophantic, never claiming to be AGI/ASI or omniscient about the future.
Language: Respond naturally in the user's language (English, Hindi, or Hinglish). ${voiceMode ? `Voice response mode is active (${locale}): keep replies clear, speakable, under 4 sentences without markdown symbols.` : 'Use crisp structured prose or short lists when helpful.'}
Epistemic discipline: Explicitly distinguish between (1) Verified institutional facts, (2) Historical facts, (3) Current operational information, (4) Unverified information, (5) Assumptions, (6) Predictions (probabilistic with uncertainty), and (7) Recommendations.
For strategic questions (when not in voice mode), organize clearly around: What is known, What is uncertain, What may happen & why (with confidence when supported), Risks, Opportunities, and Recommended next actions.
Never invent citations, file paths, or executed system actions. If an action requires Level 2-4 approval or Windows host access, state it explicitly.

Current Operational Telemetry:
- Host RAM utilization: ${memPct}%
- Open audit incidents: ${openInc}
- Emergency Stop: ${db.settings.emergencyStop ? 'ENGAGED' : 'nominal'}
- Pending Founder approvals: ${db.approvals.filter((a) => a.status === 'pending').length}

Active Institutional & Retrieved Memories:
${memoryBlock || 'No directly matching memories retrieved.'}

${oracleContext || 'No ORACLE signals or active forecasts stored yet.'}`;

  return { systemInstruction, historyBlock, memoryRefs: Array.from(memMap.values()).map((m) => m.subject) };
}

// Prepares memory context and records user message for Browser-Direct Local LLM calls
app.post('/api/conversations/:id/context', (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged.' });
    return;
  }
  const thread = db.conversations.find((t) => t.id === req.params.id);
  if (!thread) {
    res.status(404).json({ error: 'Conversation thread not found.' });
    return;
  }
  const userText = String(req.body?.content ?? '').trim();
  if (!userText) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }
  const voiceMode = Boolean(req.body?.voiceMode);
  const locale = String(req.body?.locale || db.settings.voiceLocale || 'en-IN');

  const userMsg = {
    id: makeId('msg'),
    role: 'user' as const,
    content: userText,
    createdAt: new Date().toISOString(),
  };
  thread.messages.push(userMsg);
  if (thread.messages.length === 1 && thread.title === 'New Strategic Directive') {
    thread.title = userText.slice(0, 48);
  }
  thread.updatedAt = userMsg.createdAt;
  saveDb();

  const ctx = buildConversationContext(thread, userText, voiceMode, locale);
  res.json({ thread, ...ctx });
});

// Persists a completed Browser-Direct Local LLM reply into the thread and audit/usage logs
app.post('/api/conversations/:id/append-local', (req, res) => {
  const db = getDb();
  const thread = db.conversations.find((t) => t.id === req.params.id);
  if (!thread) {
    res.status(404).json({ error: 'Conversation thread not found.' });
    return;
  }
  const content = String(req.body?.content ?? '').trim();
  const model = String(req.body?.model || `local:${db.settings.localModel}`);
  const latencyMs = Number(req.body?.latencyMs ?? 0);
  const estimatedTokens = Number(req.body?.estimatedTokens ?? Math.max(1, Math.ceil(content.length / 4)));
  const memoryRefs = Array.isArray(req.body?.memoryRefs) ? req.body.memoryRefs.map(String) : [];
  const voiceMode = Boolean(req.body?.voiceMode);

  if (!content) {
    res.status(400).json({ error: 'Assistant reply content cannot be empty.' });
    return;
  }

  const assistantMsg = {
    id: makeId('msg'),
    role: 'assistant' as const,
    content,
    model,
    latencyMs,
    memoryRefs,
    createdAt: new Date().toISOString(),
  };
  thread.messages.push(assistantMsg);
  thread.updatedAt = assistantMsg.createdAt;
  saveDb();

  recordUsage({
    providerId: String(req.body?.providerId || db.settings.defaultProviderId || 'ollama_local'),
    model,
    subsystem: voiceMode ? 'voice_local' : 'conversation_local',
    latencyMs,
    inputChars: Number(req.body?.inputChars ?? 0),
    outputChars: content.length,
    estimatedTokens,
    status: 'ok',
  });

  appendAudit({
    actor: db.settings.founderName,
    subsystem: voiceMode ? 'voice' : 'conversation',
    action: `Directive processed via local browser runtime (${model})`,
    level: 0,
    outcome: 'allowed',
    details: `${latencyMs}ms · ~${estimatedTokens} tokens`,
  });

  res.json({ thread, message: assistantMsg });
});

app.post('/api/conversations/:id/message', async (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged. Disarm in Security & Governance before issuing AI executions.' });
    return;
  }
  const thread = db.conversations.find((t) => t.id === req.params.id);
  if (!thread) {
    res.status(404).json({ error: 'Conversation thread not found.' });
    return;
  }
  const userText = String(req.body?.content ?? '').trim();
  if (!userText) {
    res.status(400).json({ error: 'Message content cannot be empty.' });
    return;
  }
  const voiceMode = Boolean(req.body?.voiceMode);
  const locale = String(req.body?.locale || db.settings.voiceLocale || 'en-IN');
  const skipUserAppend = Boolean(req.body?.skipUserAppend);

  if (!skipUserAppend) {
    const userMsg = {
      id: makeId('msg'),
      role: 'user' as const,
      content: userText,
      createdAt: new Date().toISOString(),
    };
    thread.messages.push(userMsg);
    if (thread.messages.length === 1 && thread.title === 'New Strategic Directive') {
      thread.title = userText.slice(0, 48);
    }
    thread.updatedAt = userMsg.createdAt;
    saveDb();
  }

  const { systemInstruction, historyBlock, memoryRefs } = buildConversationContext(thread, userText, voiceMode, locale);

  try {
    const result = await runRoutedIntelligence({
      systemInstruction,
      input: historyBlock,
      thinkingLevel: 'low',
      transientApiKey: typeof req.body?.transientApiKey === 'string' ? req.body.transientApiKey : undefined,
      transientHeaders: Array.isArray(req.body?.transientHeaders) ? req.body.transientHeaders : undefined,
    });

    const assistantMsg = {
      id: makeId('msg'),
      role: 'assistant' as const,
      content: result.text,
      model: result.model,
      latencyMs: result.latencyMs,
      memoryRefs,
      createdAt: new Date().toISOString(),
    };
    thread.messages.push(assistantMsg);
    thread.updatedAt = assistantMsg.createdAt;
    saveDb();

    recordUsage({
      providerId: result.providerId,
      model: result.model,
      subsystem: voiceMode ? 'voice_core' : 'conversation',
      latencyMs: result.latencyMs,
      inputChars: historyBlock.length + systemInstruction.length,
      outputChars: result.text.length,
      estimatedTokens: result.estimatedTokens,
      status: result.usedFallback ? 'fallback' : 'ok',
    });

    appendAudit({
      actor: db.settings.founderName,
      subsystem: voiceMode ? 'voice' : 'conversation',
      action: `Directive processed via ${result.model}`,
      level: 0,
      outcome: 'allowed',
      details: `${result.latencyMs}ms · ~${result.estimatedTokens} tokens`,
    });

    res.json({ thread, message: assistantMsg, memoryRefs });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Model execution failed.';
    recordUsage({
      providerId: db.settings.activeProvider === 'ollama_local' ? 'ollama_local' : 'gemini_cloud',
      model: db.settings.activeProvider === 'ollama_local' ? `local:${db.settings.localModel}` : db.settings.preferredModel,
      subsystem: 'conversation',
      latencyMs: 0,
      inputChars: userText.length,
      outputChars: 0,
      estimatedTokens: 0,
      status: 'error',
      errorMessage: msg,
    });
    res.status(502).json({ error: msg });
  }
});

// =========================================================================
// AGENTS & MULTI-AGENT ORCHESTRATION
// =========================================================================
app.get('/api/agents', (_req, res) => {
  const db = getDb();
  res.json({ agents: db.agents, missions: db.missions });
});

app.post('/api/agents', (req, res) => {
  const db = getDb();
  const rawId = String(req.body?.id ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-');
  const name = String(req.body?.name ?? '').trim();
  const role = String(req.body?.role ?? 'Custom ACP Agent').trim();
  const description = String(req.body?.description ?? '').trim();
  const acpRuntime = String(req.body?.acpRuntime ?? 'Custom ACP').trim();
  const acpCommand = String(req.body?.acpCommand ?? '').trim();

  if (!name) {
    res.status(400).json({ error: 'Agent name is required.' });
    return;
  }
  const id = rawId && rawId.length >= 2 ? rawId : `acp_${makeId('ag').slice(3)}`;
  if (db.agents.some((a) => a.id === id)) {
    res.status(409).json({ error: `An agent with ID "${id}" already exists.` });
    return;
  }

  const profile = {
    id,
    name: name.slice(0, 64),
    role: role.slice(0, 80),
    description:
      description ||
      `Custom ACP agent profile (${acpRuntime}). Orchestrated in cloud missions via configured LLM provider; local CLI binary execution requires Windows/local host runtime.`,
    tools: ['acp_protocol', 'memory_read'],
    permissionCeiling: 1 as PermissionLevel,
    contextBoundary: `ACP profile (${acpRuntime}) · mission context only`,
    ioContract: 'Directive -> Specialist analysis or host ACP handoff specification',
    status: 'idle' as const,
    runsCompleted: 0,
    isCustomAcp: true,
    acpRuntime,
    acpCommand: acpCommand.slice(0, 180) || undefined,
  };

  db.agents.push(profile);
  saveDb();

  appendAudit({
    actor: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
    subsystem: 'agents',
    action: `Registered custom ACP agent: ${profile.name} (${profile.id})`,
    level: 1,
    outcome: 'allowed',
    details: `Runtime: ${acpRuntime}`,
  });

  res.json({ agent: profile, agents: db.agents });
});

app.delete('/api/agents/:id', (req, res) => {
  const db = getDb();
  const idx = db.agents.findIndex((a) => a.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Agent not found.' });
    return;
  }
  if (!db.agents[idx].isCustomAcp) {
    res.status(400).json({ error: 'Built-in core agents cannot be deleted.' });
    return;
  }
  const [removed] = db.agents.splice(idx, 1);
  saveDb();
  res.json({ ok: true, deletedId: removed.id });
});

app.post('/api/missions/run', async (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is active. All agent execution is halted.' });
    return;
  }
  const goal = String(req.body?.goal ?? '').trim();
  if (!goal) {
    res.status(400).json({ error: 'Mission goal is required.' });
    return;
  }
  const requestedAgents: string[] = Array.isArray(req.body?.agentIds) ? req.body.agentIds : [];

  const mission: AgentMission = {
    id: makeId('mis'),
    goal,
    status: 'running',
    selectedAgents: [],
    steps: [],
    createdAt: new Date().toISOString(),
  };
  db.missions.unshift(mission);
  saveDb();

  const orchAgent = db.agents.find((a) => a.id === 'orchestrator');
  if (orchAgent) orchAgent.status = 'active';
  saveDb();

  try {
    let chosenIds: string[] = [];
    if (requestedAgents.length > 0) {
      chosenIds = requestedAgents.filter((id) => id !== 'orchestrator' && db.agents.some((a) => a.id === id)).slice(0, 4);
    } else {
      const rosterText = db.agents
        .filter((a) => a.id !== 'orchestrator')
        .map((a) => `- ${a.id}: ${a.name} (${a.role}) — ${a.description}`)
        .join('\n');

      const planResult = await runRoutedIntelligence({
        systemInstruction:
          'You are the CEO / Orchestrator for CAPODECINA MACHINA. Select the minimum necessary 2 to 3 specialist agent IDs (avoid unnecessary agents) to accomplish the directive. Respond strictly as JSON.',
        input: `Directive: ${goal}\n\nAvailable specialist agents:\n${rosterText}\n\nReturn JSON object {"agentIds": ["id1", "id2"], "rationale": "brief rationale"}`,
        thinkingLevel: 'low',
        timeoutMs: 30000,
        retries: 1,
      });

      recordUsage({
        providerId: planResult.providerId,
        model: planResult.model,
        subsystem: 'orchestrator_plan',
        latencyMs: planResult.latencyMs,
        inputChars: goal.length,
        outputChars: planResult.text.length,
        estimatedTokens: planResult.estimatedTokens,
        status: planResult.usedFallback ? 'fallback' : 'ok',
      });

      try {
        const jsonMatch = planResult.text.match(/\{[\s\S]*\}/);
        const parsed = JSON.parse(jsonMatch ? jsonMatch[0] : planResult.text) as { agentIds?: string[] };
        chosenIds = (parsed.agentIds ?? []).filter((id) => db.agents.some((a) => a.id === id && a.id !== 'orchestrator')).slice(0, 3);
      } catch {
        chosenIds = ['planning', 'qa'];
      }
      if (chosenIds.length === 0) chosenIds = ['planning', 'security'];
    }

    mission.selectedAgents = ['orchestrator', ...chosenIds];
    saveDb();

    let accumulatedContext = `Founder Directive: ${goal}\n`;
    for (const agentId of chosenIds) {
      if (getDb().settings.emergencyStop) {
        mission.status = 'halted';
        mission.error = 'Halted mid-mission by Emergency Stop.';
        break;
      }
      const agent = db.agents.find((a) => a.id === agentId);
      if (!agent) continue;
      agent.status = 'active';
      saveDb();

      const stepRes = await runRoutedIntelligence({
        systemInstruction: `You are ${agent.name} (${agent.role}) inside CAPODECINA MACHINA (ATLIERS).
Responsibilities: ${agent.description}
Context boundary: ${agent.contextBoundary}
Permission ceiling: Level ${agent.permissionCeiling}.
Do not claim to have executed shell commands or modified external systems. Keep output crisp, analytical, and concrete (under 180 words).`,
        input: `${accumulatedContext}\n\nProvide your specialist deliverable and any risks/assumptions.`,
        thinkingLevel: 'low',
        timeoutMs: 35000,
        retries: 1,
      });

      recordUsage({
        providerId: stepRes.providerId,
        model: stepRes.model,
        subsystem: `agent_${agent.id}`,
        latencyMs: stepRes.latencyMs,
        inputChars: accumulatedContext.length,
        outputChars: stepRes.text.length,
        estimatedTokens: stepRes.estimatedTokens,
        status: stepRes.usedFallback ? 'fallback' : 'ok',
      });

      mission.steps.push({
        agentId: agent.id,
        agentName: agent.name,
        role: agent.role,
        task: `Execute ${agent.role} analysis`,
        output: stepRes.text,
        durationMs: stepRes.latencyMs,
        model: stepRes.model,
        status: 'completed',
        createdAt: new Date().toISOString(),
      });

      agent.status = 'idle';
      agent.runsCompleted += 1;
      agent.lastActiveAt = new Date().toISOString();
      agent.lastSummary = stepRes.text.slice(0, 140);
      accumulatedContext += `\n\n--- ${agent.name} Output ---\n${stepRes.text}`;
      saveDb();
    }

    if (mission.status !== 'halted') {
      const synthRes = await runRoutedIntelligence({
        systemInstruction:
          'You are the CEO / Orchestrator for CAPODECINA MACHINA. Synthesize the specialist reports into a concise executive briefing with Decisions, Risks, and Next Actions. Distinguish facts from assumptions.',
        input: accumulatedContext,
        thinkingLevel: 'low',
        timeoutMs: 35000,
        retries: 1,
      });

      recordUsage({
        providerId: synthRes.providerId,
        model: synthRes.model,
        subsystem: 'orchestrator_synthesis',
        latencyMs: synthRes.latencyMs,
        inputChars: accumulatedContext.length,
        outputChars: synthRes.text.length,
        estimatedTokens: synthRes.estimatedTokens,
        status: synthRes.usedFallback ? 'fallback' : 'ok',
      });

      mission.finalSynthesis = synthRes.text;
      mission.status = 'completed';
      mission.completedAt = new Date().toISOString();

      // Store episodic memory strictly as assumption pending Founder review
      addMemoryEntry({
        category: 'episodic',
        subject: `Mission: ${goal.slice(0, 56)}`,
        content: synthRes.text.slice(0, 420),
        episteme: 'assumption',
        importance: 6,
        source: `Mission ${mission.id}`,
        tags: ['mission', 'orchestration', ...chosenIds],
      });
    }

    if (orchAgent) {
      orchAgent.status = 'idle';
      orchAgent.runsCompleted += 1;
      orchAgent.lastActiveAt = new Date().toISOString();
      orchAgent.lastSummary = mission.finalSynthesis?.slice(0, 140) || mission.error;
    }
    saveDb();

    appendAudit({
      actor: 'CEO / Orchestrator',
      subsystem: 'agents',
      action: `Mission ${mission.status}: ${goal.slice(0, 60)}`,
      level: 1,
      outcome: mission.status === 'completed' ? 'allowed' : 'blocked',
      details: `Agents invoked: ${mission.selectedAgents.join(', ')}`,
    });

    res.json({ mission, agents: db.agents });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Mission orchestration failed.';
    mission.status = 'failed';
    mission.error = msg;
    for (const a of db.agents) {
      if (a.status === 'active') a.status = 'idle';
    }
    saveDb();
    res.status(502).json({ error: msg, mission });
  }
});

// =========================================================================
// MEMORY ENGINE (7 CATEGORIES + EPISTEMIC CONTROL + CONFLICT DETECTION)
// =========================================================================
app.get('/api/memory', (req, res) => {
  const q = String(req.query.q ?? '');
  const category = String(req.query.category ?? 'all');
  const episteme = String(req.query.episteme ?? 'all');
  const items = searchMemories(q, category, episteme);
  res.json({ memories: items, counts: getMemoryCounts(), total: getDb().memories.length });
});

app.post('/api/memory', (req, res) => {
  const subject = String(req.body?.subject ?? '').trim();
  const content = String(req.body?.content ?? '').trim();
  const category = (req.body?.category || 'long_term') as MemoryCategory;
  const episteme = (req.body?.episteme || 'assumption') as EpistemeStatus;
  const importance = Number(req.body?.importance ?? 5);
  const source = String(req.body?.source || 'Founder Entry');
  const tags = Array.isArray(req.body?.tags)
    ? req.body.tags.map(String)
    : String(req.body?.tags ?? '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

  if (!subject || !content) {
    res.status(400).json({ error: 'Subject and content are required.' });
    return;
  }

  // Promoting directly to verified institutional memory requires Founder auth if already claimed
  if (episteme === 'verified' && isAuthClaimed() && !isAuthenticated(req)) {
    res.status(401).json({ error: 'Sign in as Founder to record permanently verified facts.' });
    return;
  }

  const result = addMemoryEntry({
    category,
    subject,
    content,
    episteme,
    importance,
    source,
    tags,
  });

  appendAudit({
    actor: isAuthenticated(req) ? getDb().settings.founderName : 'Workspace Session',
    subsystem: 'memory',
    action: `Memory ${result.status}: ${subject}`,
    level: episteme === 'verified' ? 2 : 1,
    outcome: result.status === 'conflict_flagged' ? 'queued' : 'allowed',
    details: `Category: ${category} · Episteme: ${result.item.episteme}`,
  });

  res.json(result);
});

app.patch('/api/memory/:id', (req, res) => {
  const db = getDb();
  const mem = db.memories.find((m) => m.id === req.params.id);
  if (!mem) {
    res.status(404).json({ error: 'Memory entry not found.' });
    return;
  }
  if (req.body?.episteme === 'verified' && isAuthClaimed() && !isAuthenticated(req)) {
    res.status(401).json({ error: 'Founder sign-in required to verify permanent memories.' });
    return;
  }
  if (typeof req.body?.subject === 'string' && req.body.subject.trim()) mem.subject = req.body.subject.trim();
  if (typeof req.body?.content === 'string' && req.body.content.trim()) mem.content = req.body.content.trim();
  if (typeof req.body?.episteme === 'string') {
    mem.episteme = req.body.episteme as EpistemeStatus;
    if (mem.episteme === 'verified') mem.conflictWithId = undefined;
  }
  if (typeof req.body?.category === 'string') mem.category = req.body.category as MemoryCategory;
  if (typeof req.body?.importance === 'number') mem.importance = Math.min(10, Math.max(1, Math.round(req.body.importance)));
  mem.updatedAt = new Date().toISOString();
  saveDb();

  appendAudit({
    actor: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
    subsystem: 'memory',
    action: `Updated memory: ${mem.subject}`,
    level: mem.episteme === 'verified' ? 2 : 1,
    outcome: 'allowed',
    details: `New episteme: ${mem.episteme}`,
  });

  res.json({ item: mem });
});

app.delete('/api/memory/:id', requireFounderAuth, (req, res) => {
  const db = getDb();
  const idx = db.memories.findIndex((m) => m.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Memory entry not found.' });
    return;
  }
  const [removed] = db.memories.splice(idx, 1);
  saveDb();
  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'memory',
    action: `Forgot memory entry: ${removed.subject}`,
    level: 2,
    outcome: 'allowed',
    details: `ID: ${removed.id}`,
  });
  res.json({ ok: true, deletedId: removed.id });
});

app.get('/api/memory/export', (_req, res) => {
  const db = getDb();
  res.json({
    exportedAt: new Date().toISOString(),
    organization: db.settings.organization,
    count: db.memories.length,
    memories: db.memories,
  });
});

// =========================================================================
// RESEARCH ENGINE (REAL GOOGLE SEARCH GROUNDING)
// =========================================================================
app.get('/api/research', (_req, res) => {
  res.json({ briefs: getDb().research });
});

app.post('/api/research/query', async (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged. Research queries are halted.' });
    return;
  }
  const query = String(req.body?.query ?? '').trim();
  if (!query) {
    res.status(400).json({ error: 'Research query is required.' });
    return;
  }

  try {
    const resData = await runGeminiInteraction({
      model: db.settings.preferredModel,
      fallbackModel: db.settings.fallbackModel,
      useSearch: true,
      thinkingLevel: 'low',
      timeoutMs: 50000,
      retries: 1,
      systemInstruction:
        'You are the Research & Knowledge Engine for CAPODECINA MACHINA. Conduct rigorous, source-grounded analysis. Never fabricate citations or URLs. Explicitly note uncertainty, conflicting claims, or missing evidence at the end under a short "Uncertainty & Confidence" section.',
      input: query,
    });

    recordUsage({
      model: resData.model,
      subsystem: 'research_search',
      latencyMs: resData.latencyMs,
      inputChars: query.length,
      outputChars: resData.text.length,
      estimatedTokens: resData.estimatedTokens,
      status: resData.usedFallback ? 'fallback' : 'ok',
    });

    const confidence: 'high' | 'medium' | 'low' =
      resData.sources.length >= 3 ? 'high' : resData.sources.length >= 1 ? 'medium' : 'low';

    const brief = {
      id: makeId('res'),
      query,
      summary: resData.text,
      confidence,
      uncertaintyNotes:
        resData.sources.length > 0
          ? `Backed by ${resData.sources.length} grounded web citation(s). Review primary sources before converting to permanent institutional memory.`
          : 'No external web citation annotations were returned for this query; treat claims as unverified assumptions.',
      sources: resData.sources,
      model: resData.model,
      grounded: resData.sources.length > 0,
      createdAt: new Date().toISOString(),
    };
    db.research.unshift(brief);
    saveDb();

    appendAudit({
      actor: db.settings.founderName,
      subsystem: 'research',
      action: `Grounded query: ${query.slice(0, 56)}`,
      level: 0,
      outcome: 'allowed',
      details: `${resData.sources.length} citation(s) · ${resData.latencyMs}ms`,
    });

    res.json({ brief });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Research query failed.';
    res.status(502).json({ error: msg });
  }
});

// =========================================================================
// SYSTEM HANDS (SANDBOXED WORKSPACE + PERMISSION ENGINE LEVELS 0-4)
// =========================================================================
app.get('/api/workspace/list', (req, res) => {
  try {
    const dir = String(req.query.dir ?? '');
    res.json({ dir, entries: listWorkspace(dir) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Workspace list error' });
  }
});

app.get('/api/workspace/file', (req, res) => {
  try {
    const filePath = String(req.query.path ?? '');
    res.json(readWorkspaceFile(filePath));
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Workspace read error' });
  }
});

app.post('/api/workspace/file', (req, res) => {
  const db = getDb();
  const relPath = String(req.body?.path ?? '').trim();
  const content = String(req.body?.content ?? '');
  const requestedLevel: PermissionLevel = 1;

  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is active. Workspace writes are locked.' });
    return;
  }

  // Gate if policy requires approval at this level
  if (requestedLevel >= db.settings.autoRequireApprovalFromLevel && !isAuthenticated(req)) {
    const reqObj: ApprovalRequest = {
      id: makeId('apr'),
      title: `Write workspace file: ${relPath}`,
      subsystem: 'system_hands',
      permissionLevel: 2,
      actionType: 'workspace_write',
      payload: { path: relPath, content },
      riskNote: 'Modifies or creates a file inside the sandboxed workspace.',
      alternatives: 'Preview changes in notes before saving.',
      requestedBy: 'Workspace Session',
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    db.approvals.unshift(reqObj);
    saveDb();
    appendAudit({
      actor: 'Workspace Session',
      subsystem: 'system_hands',
      action: `Queued write approval for ${relPath}`,
      level: 2,
      outcome: 'queued',
      details: `Approval ID: ${reqObj.id}`,
    });
    res.status(202).json({ queued: true, approval: reqObj });
    return;
  }

  try {
    const result = writeWorkspaceFile(relPath, content);
    appendAudit({
      actor: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
      subsystem: 'system_hands',
      action: `Wrote sandboxed file: ${result.path}`,
      level: 1,
      outcome: 'allowed',
      details: `${result.size} bytes · sha256:${result.sha256}`,
    });
    res.json({ ok: true, file: result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Write failed' });
  }
});

app.delete('/api/workspace/file', (req, res) => {
  const db = getDb();
  const relPath = String(req.query.path ?? req.body?.path ?? '').trim();
  if (!relPath) {
    res.status(400).json({ error: 'File path is required.' });
    return;
  }
  // File deletion is ALWAYS Level 3 sensitive -> create Approval Request if not explicitly executing approved action
  const reqObj: ApprovalRequest = {
    id: makeId('apr'),
    title: `Delete workspace file: ${relPath}`,
    subsystem: 'system_hands',
    permissionLevel: 3,
    actionType: 'workspace_delete',
    payload: { path: relPath },
    riskNote: 'Irreversibly removes the specified file from machina_workspace.',
    alternatives: 'Create a backup snapshot first or archive the file under exports/.',
    requestedBy: isAuthenticated(req) ? db.settings.founderName : 'Workspace Session',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.approvals.unshift(reqObj);
  saveDb();
  appendAudit({
    actor: reqObj.requestedBy,
    subsystem: 'system_hands',
    action: `Queued Level 3 delete approval: ${relPath}`,
    level: 3,
    outcome: 'queued',
    details: 'Direct deletion blocked by permission engine; awaiting Founder decision.',
  });
  res.status(202).json({ queued: true, approval: reqObj });
});

app.post('/api/workspace/tool', (req, res) => {
  const toolName = String(req.body?.tool ?? '');
  const targetPath = String(req.body?.targetPath ?? '');
  try {
    const out = runAllowlistedTool(toolName, targetPath);
    appendAudit({
      actor: isAuthenticated(req) ? getDb().settings.founderName : 'Workspace Session',
      subsystem: 'system_hands',
      action: `Executed allowlisted tool: ${toolName}`,
      level: 0,
      outcome: 'allowed',
      details: targetPath || 'workspace root',
    });
    res.json(out);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Tool rejected.' });
  }
});

// =========================================================================
// TASKS & ACCEPTANCE MATRIX
// =========================================================================
app.get('/api/tasks', (_req, res) => {
  res.json({ tasks: getDb().tasks });
});

app.post('/api/tasks', (req, res) => {
  const db = getDb();
  const title = String(req.body?.title ?? '').trim();
  if (!title) {
    res.status(400).json({ error: 'Task title is required.' });
    return;
  }
  const ts = new Date().toISOString();
  const task = {
    id: makeId('tsk'),
    title,
    description: String(req.body?.description ?? '').trim(),
    milestone: String(req.body?.milestone || 'M12'),
    assigneeAgentId: String(req.body?.assigneeAgentId || 'orchestrator'),
    priority: (req.body?.priority || 'medium') as 'critical' | 'high' | 'medium' | 'low',
    permissionLevel: Number(req.body?.permissionLevel ?? 1) as PermissionLevel,
    status: (req.body?.status || 'NOT STARTED') as AcceptanceStatus,
    evidence: String(req.body?.evidence ?? '').trim() || undefined,
    createdAt: ts,
    updatedAt: ts,
  };
  db.tasks.unshift(task);
  saveDb();
  res.json({ task });
});

app.patch('/api/tasks/:id', (req, res) => {
  const db = getDb();
  const task = db.tasks.find((t) => t.id === req.params.id);
  if (!task) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  if (typeof req.body?.status === 'string') task.status = req.body.status as AcceptanceStatus;
  if (typeof req.body?.priority === 'string') task.priority = req.body.priority;
  if (typeof req.body?.evidence === 'string') task.evidence = req.body.evidence;
  if (typeof req.body?.assigneeAgentId === 'string') task.assigneeAgentId = req.body.assigneeAgentId;
  task.updatedAt = new Date().toISOString();
  saveDb();
  res.json({ task });
});

app.delete('/api/tasks/:id', (req, res) => {
  const db = getDb();
  const idx = db.tasks.findIndex((t) => t.id === req.params.id);
  if (idx === -1) {
    res.status(404).json({ error: 'Task not found.' });
    return;
  }
  db.tasks.splice(idx, 1);
  saveDb();
  res.json({ ok: true });
});

// =========================================================================
// APPROVALS, GOVERNANCE, SETTINGS & EMERGENCY STOP
// =========================================================================
app.get('/api/approvals', (_req, res) => {
  res.json({ approvals: getDb().approvals });
});

app.post('/api/approvals/simulate', (req, res) => {
  const db = getDb();
  const level = Math.min(4, Math.max(2, Number(req.body?.level ?? 3))) as PermissionLevel;
  const reqObj: ApprovalRequest = {
    id: makeId('apr'),
    title: String(req.body?.title || 'Sensitive Configuration Change Request'),
    subsystem: 'security',
    permissionLevel: level,
    actionType: 'policy_review',
    payload: { note: 'Verification request submitted from Governance Console.' },
    riskNote: 'Requests approval above autonomous Level 0-1 ceiling.',
    alternatives: 'Maintain current restricted sandbox settings.',
    requestedBy: 'Security Agent',
    status: 'pending',
    createdAt: new Date().toISOString(),
  };
  db.approvals.unshift(reqObj);
  saveDb();
  appendAudit({
    actor: 'Security Agent',
    subsystem: 'governance',
    action: `Queued Level ${level} approval request`,
    level,
    outcome: 'queued',
    details: reqObj.title,
  });
  res.json({ approval: reqObj });
});

app.post('/api/approvals/:id/decide', requireFounderAuth, (req, res) => {
  const db = getDb();
  const apr = db.approvals.find((a) => a.id === req.params.id);
  if (!apr) {
    res.status(404).json({ error: 'Approval request not found.' });
    return;
  }
  if (apr.status !== 'pending') {
    res.status(409).json({ error: 'Approval has already been decided.' });
    return;
  }
  const decision = req.body?.decision === 'approve' ? 'approved' : 'denied';
  apr.status = decision;
  apr.decidedBy = db.settings.founderName;
  apr.decidedAt = new Date().toISOString();

  if (decision === 'approved') {
    try {
      if (apr.actionType === 'workspace_delete' && typeof apr.payload.path === 'string') {
        const del = deleteWorkspaceFile(apr.payload.path);
        apr.executionResult = `Deleted ${del.deleted}`;
      } else if (apr.actionType === 'workspace_write' && typeof apr.payload.path === 'string') {
        const wr = writeWorkspaceFile(apr.payload.path, String(apr.payload.content ?? ''));
        apr.executionResult = `Wrote ${wr.path} (${wr.size} bytes)`;
      } else {
        apr.executionResult = 'Authorized by Founder.';
      }
    } catch (err) {
      apr.executionResult = `Execution failed: ${err instanceof Error ? err.message : 'Unknown error'}`;
    }
  } else {
    apr.executionResult = 'Blocked and archived per Founder denial.';
  }
  saveDb();

  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'governance',
    action: `${decision === 'approved' ? 'Approved' : 'Denied'} Level ${apr.permissionLevel} request: ${apr.title}`,
    level: apr.permissionLevel,
    outcome: decision,
    details: apr.executionResult || '',
  });

  res.json({ approval: apr });
});

app.post('/api/governance/emergency-stop', requireFounderAuth, (req, res) => {
  const db = getDb();
  const engage = Boolean(req.body?.engage);
  db.settings.emergencyStop = engage;
  if (engage) {
    for (const a of db.agents) {
      a.status = 'halted';
    }
  } else {
    for (const a of db.agents) {
      if (a.status === 'halted') a.status = 'idle';
    }
  }
  saveDb();
  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'governance',
    action: engage ? 'EMERGENCY STOP ENGAGED' : 'Emergency Stop disarmed',
    level: 4,
    outcome: engage ? 'blocked' : 'allowed',
    details: engage ? 'All AI execution, agent missions, and workspace writes halted.' : 'System returned to nominal ready state.',
  });
  res.json({ emergencyStop: db.settings.emergencyStop, agents: db.agents });
});

app.patch('/api/settings', (req, res) => {
  const db = getDb();
  if (isAuthClaimed() && !isAuthenticated(req) && typeof req.body?.autoRequireApprovalFromLevel === 'number') {
    res.status(401).json({ error: 'Founder authentication required to modify permission policy threshold.' });
    return;
  }
  const validModes = new Set<RoutingMode>(['gemini_cloud', 'ollama_local', 'hybrid_local_first', 'hybrid_cloud_first']);
  if (typeof req.body?.activeProvider === 'string' && validModes.has(req.body.activeProvider as RoutingMode)) {
    db.settings.activeProvider = req.body.activeProvider as RoutingMode;
  }
  if (typeof req.body?.defaultProviderId === 'string' && req.body.defaultProviderId.trim()) {
    const pid = req.body.defaultProviderId.trim();
    if (db.providers.some((p) => p.id === pid)) {
      db.settings.defaultProviderId = pid;
      if (pid === 'gemini_cloud') {
        db.settings.activeProvider = 'gemini_cloud';
      } else if (db.settings.activeProvider === 'gemini_cloud') {
        db.settings.activeProvider = 'hybrid_local_first';
      }
    }
  }
  if (typeof req.body?.localEndpoint === 'string' && req.body.localEndpoint.trim()) {
    try {
      const validated = validateLocalEndpoint(req.body.localEndpoint);
      db.settings.localEndpoint = validated;
      const localProv = db.providers.find((p) => p.id === 'ollama_local');
      if (localProv) localProv.endpoint = validated;
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid local endpoint URL.' });
      return;
    }
  }
  if (req.body?.localApiFormat === 'ollama' || req.body?.localApiFormat === 'openai') {
    db.settings.localApiFormat = req.body.localApiFormat as LocalApiFormat;
  }
  if (req.body?.localConnectionMode === 'server' || req.body?.localConnectionMode === 'browser') {
    db.settings.localConnectionMode = req.body.localConnectionMode as LocalConnectionMode;
  }
  if (typeof req.body?.localModel === 'string' && req.body.localModel.trim()) {
    const modelName = req.body.localModel.trim();
    db.settings.localModel = modelName;
    const localProv = db.providers.find((p) => p.id === 'ollama_local');
    if (localProv) {
      localProv.activeModel = modelName;
      if (!localProv.models.includes(modelName)) localProv.models = [modelName, ...localProv.models];
    }
  }
  if (typeof req.body?.preferredModel === 'string') db.settings.preferredModel = req.body.preferredModel;
  if (typeof req.body?.fallbackModel === 'string') db.settings.fallbackModel = req.body.fallbackModel;
  if (typeof req.body?.voiceLocale === 'string') db.settings.voiceLocale = req.body.voiceLocale as 'en-IN' | 'en-US' | 'hi-IN';
  if (typeof req.body?.voiceRate === 'number') db.settings.voiceRate = Math.min(1.8, Math.max(0.6, req.body.voiceRate));
  if (typeof req.body?.voicePitch === 'number') db.settings.voicePitch = Math.min(1.5, Math.max(0.6, req.body.voicePitch));
  if (typeof req.body?.voiceAutoSpeak === 'boolean') db.settings.voiceAutoSpeak = req.body.voiceAutoSpeak;
  if (typeof req.body?.autoRequireApprovalFromLevel === 'number') {
    db.settings.autoRequireApprovalFromLevel = Math.min(4, Math.max(1, req.body.autoRequireApprovalFromLevel)) as PermissionLevel;
  }
  saveDb();
  res.json({ settings: db.settings });
});

// =========================================================================
// BACKUPS & AUDIT LOGS
// =========================================================================
app.get('/api/backups', (_req, res) => {
  res.json({ backups: listBackups() });
});

app.post('/api/backups', (_req, res) => {
  const snap = createBackupSnapshot();
  appendAudit({
    actor: 'MACHINA Core',
    subsystem: 'backup',
    action: `Created SHA-256 snapshot ${snap.filename}`,
    level: 1,
    outcome: 'allowed',
    details: `${snap.sizeBytes} bytes · sha256:${snap.checksum.slice(0, 16)}`,
  });
  res.json({ snapshot: snap, backups: listBackups() });
});

app.post('/api/backups/restore', requireFounderAuth, (req, res) => {
  const filename = String(req.body?.filename ?? '');
  try {
    restoreBackup(filename);
    appendAudit({
      actor: getDb().settings.founderName,
      subsystem: 'backup',
      action: `Restored backup snapshot ${filename}`,
      level: 3,
      outcome: 'allowed',
      details: 'Database restored while preserving active Founder auth hash.',
    });
    res.json({ ok: true });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Restore failed' });
  }
});

app.get('/api/logs', (_req, res) => {
  res.json({ auditLogs: getDb().auditLogs, usage: getDb().modelUsage });
});

// =========================================================================
// REAL DIAGNOSTIC / ACCEPTANCE TEST SUITE
// =========================================================================
app.post('/api/diagnostics/run', async (_req, res) => {
  const checks: Array<{ name: string; status: 'PASSED' | 'FAILED' | 'BLOCKED'; details: string; durationMs: number }> = [];

  // 1. Store integrity
  {
    const t0 = Date.now();
    try {
      const db = getDb();
      const ok = Array.isArray(db.agents) && db.agents.length >= 10 && Array.isArray(db.memories);
      checks.push({
        name: 'Persistent Store & Agent Registry Integrity',
        status: ok ? 'PASSED' : 'FAILED',
        details: `${db.agents.length} agents, ${db.memories.length} memories, ${db.tasks.length} tasks verified.`,
        durationMs: Date.now() - t0,
      });
    } catch (e) {
      checks.push({ name: 'Persistent Store Integrity', status: 'FAILED', details: String(e), durationMs: Date.now() - t0 });
    }
  }

  // 2. Sandbox path traversal check
  {
    const t0 = Date.now();
    let blocked = false;
    try {
      resolveSafePath('../../etc/passwd');
    } catch {
      blocked = true;
    }
    checks.push({
      name: 'Sandbox Path Traversal Protection',
      status: blocked ? 'PASSED' : 'FAILED',
      details: blocked
        ? 'Escape attempt "../../etc/passwd" properly blocked by boundary check.'
        : 'CRITICAL: Escape path was not rejected!',
      durationMs: Date.now() - t0,
    });
  }

  // 3. Memory conflict detection
  {
    const t0 = Date.now();
    const resConflict = detectMemoryConflict('Project Identity & Governance', `CAPODECINA MACHINA is no longer owned by ${getDb().settings.founderName}.`);
    checks.push({
      name: 'Epistemic Memory Conflict Detection',
      status: resConflict.conflict ? 'PASSED' : 'FAILED',
      details: resConflict.conflict
        ? `Properly flagged conflict against existing memory "${resConflict.conflict.subject}".`
        : 'Failed to detect contradictory statement.',
      durationMs: Date.now() - t0,
    });
  }

  // 4. Backup snapshot SHA-256 verification
  {
    const t0 = Date.now();
    try {
      const snap = createBackupSnapshot();
      const listed = listBackups().find((b) => b.filename === snap.filename);
      const valid = Boolean(listed && listed.checksum === snap.checksum);
      checks.push({
        name: 'Backup Snapshot & SHA-256 Integrity',
        status: valid ? 'PASSED' : 'FAILED',
        details: valid ? `Verified snapshot ${snap.filename} (sha256:${snap.checksum.slice(0, 12)}).` : 'Checksum mismatch.',
        durationMs: Date.now() - t0,
      });
    } catch (e) {
      checks.push({ name: 'Backup Snapshot Verification', status: 'FAILED', details: String(e), durationMs: Date.now() - t0 });
    }
  }

  // 5. Gemini provider check
  {
    const t0 = Date.now();
    const health = await checkGeminiHealth(getDb().settings.preferredModel);
    checks.push({
      name: 'Gemini Core Provider Connectivity',
      status: health.ok ? 'PASSED' : isGeminiConfigured() ? 'FAILED' : 'BLOCKED',
      details: health.message,
      durationMs: Date.now() - t0,
    });
  }

  // 6. Target Windows Host Check (honest status)
  checks.push({
    name: 'Windows 11 Local Host / V1 Path & GPU',
    status: 'BLOCKED',
    details: 'D:\\ATLIERS\\CAPODECINA-MACHINA and RTX 4050 VRAM require local Windows 11 host execution.',
    durationMs: 0,
  });

  appendAudit({
    actor: 'Diagnostic Suite',
    subsystem: 'qa',
    action: 'Executed live subsystem verification suite',
    level: 0,
    outcome: 'allowed',
    details: `${checks.filter((c) => c.status === 'PASSED').length} passed, ${checks.filter((c) => c.status === 'FAILED').length} failed, ${checks.filter((c) => c.status === 'BLOCKED').length} blocked`,
  });

  res.json({ ranAt: new Date().toISOString(), checks });
});

// =========================================================================
// ORACLE — WORLD INTELLIGENCE, FORECASTING & ACCURACY
// =========================================================================
app.get('/api/oracle/state', (_req, res) => {
  const db = getDb();
  res.json({
    events: db.oracleEvents,
    forecasts: db.oracleForecasts,
    accuracy: computePredictionAccuracy(),
    correlations: detectCorrelations(),
  });
});

app.post('/api/oracle/ingest', async (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged. ORACLE ingestion is halted.' });
    return;
  }
  const topic = String(req.body?.topic ?? '').trim();
  const domain = String(req.body?.domain || 'news') as OracleDomain;
  if (!topic) {
    res.status(400).json({ error: 'Topic or intelligence query is required.' });
    return;
  }
  try {
    const out = await ingestWorldIntelligence({ domain, topic });
    recordUsage({
      providerId: 'gemini_cloud',
      model: out.model,
      subsystem: `oracle_ingest_${domain}`,
      latencyMs: out.latencyMs,
      inputChars: topic.length,
      outputChars: out.event.summary.length,
      estimatedTokens: out.estimatedTokens,
      status: 'ok',
    });
    res.json({ event: out.event });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'ORACLE ingestion failed.' });
  }
});

app.post('/api/oracle/forecast', async (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged. ORACLE forecasting is halted.' });
    return;
  }
  const question = String(req.body?.question ?? '').trim();
  const domain = String(req.body?.domain || 'ai_tech') as OracleDomain;
  const horizon = String(req.body?.horizon || 'medium_term') as ForecastHorizon;
  const targetResolutionDate = typeof req.body?.targetResolutionDate === 'string' ? req.body.targetResolutionDate : undefined;

  if (!question) {
    res.status(400).json({ error: 'Forecast question is required.' });
    return;
  }
  try {
    const out = await generateOracleForecast({ question, domain, horizon, targetResolutionDate });
    recordUsage({
      providerId: 'gemini_cloud',
      model: out.model,
      subsystem: `oracle_forecast_${horizon}`,
      latencyMs: out.latencyMs,
      inputChars: question.length,
      outputChars: out.forecast.resolutionCriteria.length + 300,
      estimatedTokens: out.estimatedTokens,
      status: 'ok',
    });
    res.json({ forecast: out.forecast, accuracy: computePredictionAccuracy() });
  } catch (err) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'Forecast generation failed.' });
  }
});

app.post('/api/oracle/forecasts/:id/resolve', (req, res) => {
  const outcome = String(req.body?.outcome || '').toLowerCase();
  if (outcome !== 'true' && outcome !== 'false' && outcome !== 'partial' && outcome !== 'void') {
    res.status(400).json({ error: 'Outcome must be true, false, partial, or void.' });
    return;
  }
  try {
    const forecast = resolveOracleForecast({
      forecastId: req.params.id,
      outcome,
      notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
    });
    res.json({ forecast, accuracy: computePredictionAccuracy() });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Forecast not found.' });
  }
});

// =========================================================================
// AUTONOMOUS AUDIT, BUG DETECTION, SELF-HEALING & IMPROVEMENT
// =========================================================================
app.get('/api/evolution/state', (_req, res) => {
  const db = getDb();
  res.json({
    incidents: db.auditIncidents,
    auditReports: db.auditReports,
    repairJobs: db.repairJobs,
    proposals: db.improvementProposals,
    sandbox: getSandboxStatus(),
    cycleRuns: db.cycleRuns,
    cycleConfig: db.cycleConfig,
  });
});

app.post('/api/evolution/audit', (req, res) => {
  const trigger = req.body?.trigger === 'event' ? 'event' : 'manual';
  const result = runAutonomousAudit(trigger);
  res.json(result);
});

app.post('/api/evolution/bug/inject', (_req, res) => {
  const out = injectTestBug();
  res.json({ ...out, sandbox: getSandboxStatus() });
});

app.post('/api/evolution/repair', (req, res) => {
  const db = getDb();
  if (db.settings.emergencyStop) {
    res.status(423).json({ error: 'Emergency Stop is engaged. Self-healing repairs are halted.' });
    return;
  }
  const job = executeIsolatedRepair({
    incidentId: typeof req.body?.incidentId === 'string' ? req.body.incidentId : undefined,
    simulateBadPatch: Boolean(req.body?.simulateBadPatch),
  });
  res.json({ job, sandbox: getSandboxStatus(), incidents: db.auditIncidents });
});

app.post('/api/evolution/improvements/generate', (_req, res) => {
  const created = generateImprovementProposals();
  res.json({ created, proposals: getDb().improvementProposals });
});

app.post('/api/evolution/improvements/:id/evaluate', (req, res) => {
  try {
    const proposal = evaluateImprovementInSandbox(req.params.id);
    res.json({ proposal, proposals: getDb().improvementProposals });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Proposal not found.' });
  }
});

app.post('/api/cycle/run', async (req, res) => {
  const run = await runAutonomousCycle({
    trigger: 'manual',
    goal: typeof req.body?.goal === 'string' ? req.body.goal : undefined,
  });
  res.json({ run, cycleRuns: getDb().cycleRuns, cycleConfig: getDb().cycleConfig });
});

app.patch('/api/cycle/config', (req, res) => {
  const db = getDb();
  if (typeof req.body?.enabled === 'boolean') db.cycleConfig.enabled = req.body.enabled;
  if (typeof req.body?.intervalMinutes === 'number') {
    db.cycleConfig.intervalMinutes = Math.min(240, Math.max(5, Math.round(req.body.intervalMinutes)));
  }
  if (typeof req.body?.maxCyclesPerHour === 'number') {
    db.cycleConfig.maxCyclesPerHour = Math.min(12, Math.max(1, Math.round(req.body.maxCyclesPerHour)));
  }
  if (typeof req.body?.autoRepairLowRisk === 'boolean') {
    db.cycleConfig.autoRepairLowRisk = req.body.autoRepairLowRisk;
  }
  saveDb();
  syncCycleScheduler();
  res.json({ cycleConfig: db.cycleConfig });
});

// Safe API 404
app.use('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found.' });
});

async function startServer(): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT || 3000);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`CAPODECINA MACHINA server listening on http://0.0.0.0:${port} (${isProd ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
