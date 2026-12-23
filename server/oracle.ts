import { runGeminiInteraction } from './gemini.ts';
import { addMemoryEntry, appendAudit, getDb, makeId, saveDb, searchMemories } from './store.ts';
import type {
  ForecastHorizon,
  ForecastScenario,
  OracleDomain,
  OracleEvent,
  OracleForecast,
  OracleSourceRef,
  PredictionAccuracySummary,
} from '../src/types/machina.ts';

const HORIZON_LABELS: Record<ForecastHorizon, string> = {
  immediate: 'Hours to days',
  short_term: 'Days to months',
  medium_term: '6–24 months',
  long_term: '2–10 years',
};

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
}

function normalizeSources(raw: Array<{ title: string; url: string }>): OracleSourceRef[] {
  const seen = new Set<string>();
  const out: OracleSourceRef[] = [];
  for (const s of raw) {
    const url = (s.url || '').trim();
    if (!url || seen.has(url)) continue;
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
      seen.add(url);
      out.push({
        title: (s.title || parsed.hostname).slice(0, 120),
        url: parsed.toString(),
        domain: parsed.hostname.replace(/^www\./, ''),
        verified: true,
      });
    } catch {
      // skip invalid URLs
    }
  }
  return out;
}

function safeJsonExtract(text: string): Record<string, unknown> | null {
  try {
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return null;
    return JSON.parse(match[0]) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function clampPct(n: unknown, fallback = 50): number {
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(99, Math.max(1, Math.round(v)));
}

function asStringList(val: unknown, max = 6): string[] {
  if (!Array.isArray(val)) return [];
  return val.map((x) => String(x).trim()).filter(Boolean).slice(0, max);
}

export async function ingestWorldIntelligence(options: {
  domain: OracleDomain;
  topic: string;
}): Promise<{ event: OracleEvent; latencyMs: number; estimatedTokens: number; model: string }> {
  const db = getDb();
  const res = await runGeminiInteraction({
    model: db.settings.preferredModel,
    fallbackModel: db.settings.fallbackModel,
    useSearch: true,
    thinkingLevel: 'low',
    timeoutMs: 55000,
    retries: 1,
    systemInstruction: `You are ORACLE, the World Intelligence & Early Signal Engine of CAPODECINA MACHINA (ATLIERS).
Gather current verified public facts for the requested domain and topic using Google Search.
Never fabricate URLs, statistics, or future certainty. Return strictly JSON:
{
  "title": "concise intelligence headline",
  "summary": "3-5 sentence factual normalized briefing distinguishing verified facts from early signals",
  "signalStrength": 1-10,
  "anomalyDetected": true or false,
  "correlationTags": ["tag1", "tag2", "tag3"]
}`,
    input: `Domain: ${options.domain}\nTopic / Query: ${options.topic}`,
  });

  const parsed = safeJsonExtract(res.text);
  const sources = normalizeSources(res.sources);
  const confidence: 'high' | 'medium' | 'low' =
    sources.length >= 3 ? 'high' : sources.length >= 1 ? 'medium' : 'low';

  const signalRaw = Number(parsed?.signalStrength ?? 5);
  const event: OracleEvent = {
    id: makeId('evt'),
    domain: options.domain,
    title: String(parsed?.title || options.topic).slice(0, 140),
    summary: String(parsed?.summary || res.text).trim().slice(0, 2000),
    signalStrength: Number.isFinite(signalRaw) ? Math.min(10, Math.max(1, Math.round(signalRaw))) : 5,
    anomalyDetected: Boolean(parsed?.anomalyDetected),
    correlationTags: asStringList(parsed?.correlationTags, 6).map((t) => t.toLowerCase()),
    sources,
    episteme: sources.length >= 2 ? 'verified' : 'assumption',
    confidence,
    ingestedAt: new Date().toISOString(),
    model: res.model,
  };

  db.oracleEvents.unshift(event);
  if (db.oracleEvents.length > 250) db.oracleEvents = db.oracleEvents.slice(0, 250);
  saveDb();

  if (event.sources.length > 0 && event.signalStrength >= 7) {
    addMemoryEntry({
      category: 'episodic',
      subject: `ORACLE Signal (${event.domain}): ${event.title.slice(0, 48)}`,
      content: `${event.summary.slice(0, 320)} [Sources: ${event.sources.map((s) => s.domain).slice(0, 3).join(', ')}]`,
      episteme: 'assumption',
      importance: Math.min(9, event.signalStrength),
      source: `ORACLE ${event.id}`,
      tags: ['oracle', event.domain, ...event.correlationTags.slice(0, 3)],
    });
  }

  appendAudit({
    actor: 'ORACLE Engine',
    subsystem: 'oracle',
    action: `Ingested global intelligence event (${event.domain}): ${event.title.slice(0, 56)}`,
    level: 0,
    outcome: 'allowed',
    details: `${sources.length} cited source(s) · signal ${event.signalStrength}/10 · anomaly=${event.anomalyDetected}`,
  });

  return { event, latencyMs: res.latencyMs, estimatedTokens: res.estimatedTokens, model: res.model };
}

export async function generateOracleForecast(options: {
  question: string;
  domain: OracleDomain;
  horizon: ForecastHorizon;
  targetResolutionDate?: string;
}): Promise<{ forecast: OracleForecast; latencyMs: number; estimatedTokens: number; model: string }> {
  const db = getDb();
  const relatedEvents = db.oracleEvents
    .filter((e) => e.domain === options.domain || e.correlationTags.some((t) => options.question.toLowerCase().includes(t)))
    .slice(0, 4);
  const relevantMemories = searchMemories(options.question).slice(0, 4);

  const contextBlock = [
    relatedEvents.length > 0
      ? `Recent ORACLE Events:\n${relatedEvents.map((e) => `- [${e.domain} | conf:${e.confidence}] ${e.title}: ${e.summary.slice(0, 200)}`).join('\n')}`
      : 'No prior domain events stored yet.',
    relevantMemories.length > 0
      ? `Relevant Institutional Memory:\n${relevantMemories.map((m) => `- [${m.category} | ${m.episteme}] ${m.subject}: ${m.content.slice(0, 180)}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const res = await runGeminiInteraction({
    model: db.settings.preferredModel,
    fallbackModel: db.settings.fallbackModel,
    useSearch: true,
    thinkingLevel: 'medium',
    timeoutMs: 65000,
    retries: 1,
    systemInstruction: `You are ORACLE, the Probabilistic Forecasting Engine of CAPODECINA MACHINA (ATLIERS).
Never claim certainty about the future. Produce calibrated probabilistic forecasts grounded in real Google Search evidence.
Ensure scenario probabilities (Base + Upside + Downside) sum roughly to 100.
Return strictly valid JSON:
{
  "probabilityPct": 55,
  "confidenceLowerPct": 38,
  "confidenceUpperPct": 72,
  "scenarios": [
    {"label": "Base", "probabilityPct": 50, "outcome": "...", "triggers": ["..."]},
    {"label": "Upside", "probabilityPct": 25, "outcome": "...", "triggers": ["..."]},
    {"label": "Downside", "probabilityPct": 25, "outcome": "...", "triggers": ["..."]}
  ],
  "knownFacts": ["..."],
  "uncertainties": ["..."],
  "keyDrivers": ["..."],
  "risks": ["..."],
  "opportunities": ["..."],
  "recommendedActions": ["..."],
  "resolutionCriteria": "Concrete objective condition to score this prediction TRUE (1) or FALSE (0)"
}`,
    input: `Forecast Question: ${options.question}
Domain: ${options.domain}
Horizon: ${options.horizon} (${HORIZON_LABELS[options.horizon]})

${contextBlock}`,
  });

  const parsed = safeJsonExtract(res.text);
  const sources = normalizeSources(res.sources);
  const prob = clampPct(parsed?.probabilityPct, 50);
  const lower = Math.min(prob, clampPct(parsed?.confidenceLowerPct, Math.max(5, prob - 18)));
  const upper = Math.max(prob, clampPct(parsed?.confidenceUpperPct, Math.min(95, prob + 18)));
  const confidenceLevel: 'high' | 'medium' | 'low' =
    sources.length >= 3 && upper - lower <= 30 ? 'high' : sources.length >= 1 ? 'medium' : 'low';

  let scenarios: ForecastScenario[] = [];
  if (Array.isArray(parsed?.scenarios) && parsed.scenarios.length > 0) {
    scenarios = parsed.scenarios.slice(0, 3).map((s, idx) => {
      const obj = (s || {}) as Record<string, unknown>;
      const label =
        obj.label === 'Upside' || obj.label === 'Downside' || obj.label === 'Base'
          ? obj.label
          : (['Base', 'Upside', 'Downside'][idx] as 'Base' | 'Upside' | 'Downside');
      return {
        label,
        probabilityPct: clampPct(obj.probabilityPct, idx === 0 ? 50 : 25),
        outcome: String(obj.outcome || '').trim() || 'Scenario details pending evidence.',
        triggers: asStringList(obj.triggers, 4),
      };
    });
  } else {
    scenarios = [
      { label: 'Base', probabilityPct: 50, outcome: res.text.slice(0, 260), triggers: ['Current trend continues'] },
      { label: 'Upside', probabilityPct: 25, outcome: 'Faster-than-expected positive catalyst.', triggers: ['Policy or adoption tailwind'] },
      { label: 'Downside', probabilityPct: 25, outcome: 'Material headwind or reversal.', triggers: ['Constraint or macro shock'] },
    ];
  }

  const defaultTargetDays =
    options.horizon === 'immediate' ? 3 : options.horizon === 'short_term' ? 45 : options.horizon === 'medium_term' ? 365 : 1095;
  const targetDate =
    options.targetResolutionDate && !Number.isNaN(Date.parse(options.targetResolutionDate))
      ? new Date(options.targetResolutionDate).toISOString().slice(0, 10)
      : new Date(Date.now() + defaultTargetDays * 86400 * 1000).toISOString().slice(0, 10);

  const forecast: OracleForecast = {
    id: makeId('frc'),
    question: options.question.trim(),
    domain: options.domain,
    horizon: options.horizon,
    horizonWindow: HORIZON_LABELS[options.horizon],
    probabilityPct: prob,
    confidenceLowerPct: lower,
    confidenceUpperPct: upper,
    confidenceLevel,
    scenarios,
    knownFacts: asStringList(parsed?.knownFacts, 6),
    uncertainties: asStringList(parsed?.uncertainties, 6),
    keyDrivers: asStringList(parsed?.keyDrivers, 6),
    risks: asStringList(parsed?.risks, 5),
    opportunities: asStringList(parsed?.opportunities, 5),
    recommendedActions: asStringList(parsed?.recommendedActions, 5),
    resolutionCriteria: String(
      parsed?.resolutionCriteria || 'Evaluate objectively against cited primary sources on the target date.'
    ).slice(0, 360),
    targetResolutionDate: targetDate,
    sources,
    model: res.model,
    status: 'pending',
    createdAt: new Date().toISOString(),
  };

  db.oracleForecasts.unshift(forecast);
  if (db.oracleForecasts.length > 250) db.oracleForecasts = db.oracleForecasts.slice(0, 250);
  saveDb();

  appendAudit({
    actor: 'ORACLE Engine',
    subsystem: 'oracle',
    action: `Generated ${options.horizon} forecast (${prob}% [${lower}-${upper}%])`,
    level: 0,
    outcome: 'allowed',
    details: `${options.question.slice(0, 72)} · ${sources.length} cited source(s)`,
  });

  return { forecast, latencyMs: res.latencyMs, estimatedTokens: res.estimatedTokens, model: res.model };
}

export function resolveOracleForecast(options: {
  forecastId: string;
  outcome: 'true' | 'false' | 'partial' | 'void';
  notes?: string;
}): OracleForecast {
  const db = getDb();
  const f = db.oracleForecasts.find((x) => x.id === options.forecastId);
  if (!f) throw new Error('Forecast not found.');

  const now = new Date().toISOString();
  f.resolvedAt = now;
  f.actualNotes = (options.notes || '').trim().slice(0, 400);

  if (options.outcome === 'void') {
    f.status = 'void';
    f.actualOutcome = undefined;
    f.brierScore = undefined;
  } else {
    const o = options.outcome === 'true' ? 1 : options.outcome === 'false' ? 0 : 0.5;
    const p = f.probabilityPct / 100;
    f.actualOutcome = o;
    f.brierScore = Number(((p - o) * (p - o)).toFixed(4));
    f.status =
      options.outcome === 'true'
        ? 'resolved_true'
        : options.outcome === 'false'
          ? 'resolved_false'
          : 'resolved_partial';
  }
  saveDb();

  appendAudit({
    actor: db.settings.founderName,
    subsystem: 'oracle',
    action: `Resolved forecast ${f.id} as ${options.outcome.toUpperCase()}`,
    level: 1,
    outcome: 'allowed',
    details: f.brierScore !== undefined ? `Brier score: ${f.brierScore}` : 'Marked void',
  });

  return f;
}

export function computePredictionAccuracy(): PredictionAccuracySummary {
  const forecasts = getDb().oracleForecasts;
  const resolved = forecasts.filter((f) => typeof f.actualOutcome === 'number' && typeof f.brierScore === 'number');
  const pendingCount = forecasts.filter((f) => f.status === 'pending').length;

  const avgBrierScore =
    resolved.length > 0
      ? Number((resolved.reduce((acc, f) => acc + (f.brierScore ?? 0), 0) / resolved.length).toFixed(4))
      : null;

  const hits = resolved.filter((f) => {
    const predictedYes = f.probabilityPct >= 50;
    const actualYes = (f.actualOutcome ?? 0) >= 0.5;
    return predictedYes === actualYes;
  }).length;
  const hitRatePct = resolved.length > 0 ? Number(((hits / resolved.length) * 100).toFixed(1)) : null;

  const buckets: Array<{ label: string; min: number; max: number }> = [
    { label: '0–25%', min: 0, max: 25 },
    { label: '26–50%', min: 26, max: 50 },
    { label: '51–75%', min: 51, max: 75 },
    { label: '76–100%', min: 76, max: 100 },
  ];

  const calibrationBuckets = buckets.map((b) => {
    const items = resolved.filter((f) => f.probabilityPct >= b.min && f.probabilityPct <= b.max);
    if (items.length === 0) {
      return { range: b.label, count: 0, avgPredictedPct: 0, observedRatePct: 0 };
    }
    const avgPred = items.reduce((a, x) => a + x.probabilityPct, 0) / items.length;
    const obsRate = (items.reduce((a, x) => a + (x.actualOutcome ?? 0), 0) / items.length) * 100;
    return {
      range: b.label,
      count: items.length,
      avgPredictedPct: Number(avgPred.toFixed(1)),
      observedRatePct: Number(obsRate.toFixed(1)),
    };
  });

  const horizons: ForecastHorizon[] = ['immediate', 'short_term', 'medium_term', 'long_term'];
  const byHorizon = horizons.map((h) => {
    const all = forecasts.filter((f) => f.horizon === h);
    const resH = all.filter((f) => typeof f.brierScore === 'number');
    return {
      horizon: h,
      total: all.length,
      resolved: resH.length,
      avgBrierScore:
        resH.length > 0 ? Number((resH.reduce((a, x) => a + (x.brierScore ?? 0), 0) / resH.length).toFixed(4)) : null,
    };
  });

  return {
    totalForecasts: forecasts.length,
    pendingCount,
    resolvedCount: resolved.length,
    avgBrierScore,
    hitRatePct,
    calibrationBuckets,
    byHorizon,
  };
}

export function detectCorrelations(): Array<{ tag: string; domains: OracleDomain[]; count: number; anomalies: number }> {
  const events = getDb().oracleEvents;
  const map = new Map<string, { domains: Set<OracleDomain>; count: number; anomalies: number }>();
  for (const ev of events) {
    for (const tag of ev.correlationTags) {
      const k = tag.trim().toLowerCase();
      if (!k) continue;
      const cur = map.get(k) || { domains: new Set(), count: 0, anomalies: 0 };
      cur.domains.add(ev.domain);
      cur.count += 1;
      if (ev.anomalyDetected) cur.anomalies += 1;
      map.set(k, cur);
    }
  }
  return Array.from(map.entries())
    .map(([tag, info]) => ({
      tag,
      domains: Array.from(info.domains),
      count: info.count,
      anomalies: info.anomalies,
    }))
    .sort((a, b) => b.domains.length - a.domains.length || b.count - a.count)
    .slice(0, 12);
}

export function buildOracleContextForCore(query: string): string {
  const db = getDb();
  const qLower = query.toLowerCase();
  const tokens = qLower
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 3);

  const matchedEvents = db.oracleEvents
    .filter((e) => {
      if (tokens.length === 0) return false;
      const hay = `${e.title} ${e.summary} ${e.domain} ${e.correlationTags.join(' ')}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    })
    .slice(0, 4);

  const matchedForecasts = db.oracleForecasts
    .filter((f) => {
      if (tokens.length === 0) return false;
      const hay = `${f.question} ${f.domain} ${f.keyDrivers.join(' ')}`.toLowerCase();
      return tokens.some((t) => hay.includes(t));
    })
    .slice(0, 3);

  const fallbackEvents = matchedEvents.length > 0 ? matchedEvents : db.oracleEvents.slice(0, 2);
  const fallbackForecasts = matchedForecasts.length > 0 ? matchedForecasts : db.oracleForecasts.slice(0, 2);

  const parts: string[] = [];
  if (fallbackEvents.length > 0) {
    parts.push(
      `ORACLE World Intelligence Signals:\n${fallbackEvents
        .map(
          (e) =>
            `- [${e.domain} | conf:${e.confidence} | ${e.sources.length} sources] ${e.title}: ${e.summary.slice(0, 200)}`
        )
        .join('\n')}`
    );
  }
  if (fallbackForecasts.length > 0) {
    parts.push(
      `Active ORACLE Forecasts:\n${fallbackForecasts
        .map(
          (f) =>
            `- [${f.horizon} | ${f.probabilityPct}% (${f.confidenceLowerPct}-${f.confidenceUpperPct}%) | status:${f.status}] ${f.question}`
        )
        .join('\n')}`
    );
  }
  const acc = computePredictionAccuracy();
  if (acc.resolvedCount > 0 && acc.avgBrierScore !== null) {
    parts.push(`ORACLE Track Record: ${acc.resolvedCount} resolved, avg Brier score ${acc.avgBrierScore}, hit rate ${acc.hitRatePct}%.`);
  }
  return parts.join('\n\n');
}

export function extractDomainSafe(url: string): string {
  return extractDomain(url);
}
