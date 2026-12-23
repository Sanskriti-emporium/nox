import { useEffect, useState } from 'react';
import { apiFetch, formatTime, safeUrl } from '../lib/api.ts';
import type {
  ForecastHorizon,
  OracleDomain,
  OracleEvent,
  OracleForecast,
  PredictionAccuracySummary,
} from '../types/machina.ts';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Compass,
  ExternalLink,
  Globe,
  History,
  RefreshCw,
} from 'lucide-react';

export type OracleTab = 'world' | 'oracle' | 'events' | 'pred_history' | 'pred_accuracy';

interface Props {
  activeTab: OracleTab;
  emergencyStop: boolean;
  onSelectTab: (tab: OracleTab) => void;
  onRefreshOverview: () => void;
}

const DOMAINS: Array<{ id: OracleDomain; label: string }> = [
  { id: 'news', label: 'Global News' },
  { id: 'ai_tech', label: 'AI & Technology' },
  { id: 'science', label: 'Science & Research' },
  { id: 'economy', label: 'Macro Economy' },
  { id: 'markets', label: 'Financial Markets' },
  { id: 'geopolitics', label: 'Geopolitics' },
  { id: 'climate', label: 'Environment & Climate' },
  { id: 'industry', label: 'Industry Trends' },
  { id: 'historical', label: 'Historical Analysis' },
];

const HORIZONS: Array<{ id: ForecastHorizon; label: string; window: string }> = [
  { id: 'immediate', label: 'Immediate', window: 'Hours to days' },
  { id: 'short_term', label: 'Short-term', window: 'Days to months' },
  { id: 'medium_term', label: 'Medium-term', window: '6–24 months' },
  { id: 'long_term', label: 'Long-term', window: '2–10 years' },
];

interface CorrelationItem {
  tag: string;
  domains: OracleDomain[];
  count: number;
  anomalies: number;
}

export function OracleView({ activeTab, emergencyStop, onSelectTab, onRefreshOverview }: Props) {
  const [events, setEvents] = useState<OracleEvent[]>([]);
  const [forecasts, setForecasts] = useState<OracleForecast[]>([]);
  const [accuracy, setAccuracy] = useState<PredictionAccuracySummary | null>(null);
  const [correlations, setCorrelations] = useState<CorrelationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Ingestion form
  const [ingestDomain, setIngestDomain] = useState<OracleDomain>('ai_tech');
  const [ingestTopic, setIngestTopic] = useState('');
  const [ingesting, setIngesting] = useState(false);

  // Forecast form
  const [fDomain, setFDomain] = useState<OracleDomain>('ai_tech');
  const [fHorizon, setFHorizon] = useState<ForecastHorizon>('medium_term');
  const [fQuestion, setFQuestion] = useState('');
  const [fTargetDate, setFTargetDate] = useState('');
  const [forecasting, setForecasting] = useState(false);

  // Filters
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [anomalyOnly, setAnomalyOnly] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveNotes, setResolveNotes] = useState('');

  const load = async () => {
    try {
      const data = await apiFetch<{
        events: OracleEvent[];
        forecasts: OracleForecast[];
        accuracy: PredictionAccuracySummary;
        correlations: CorrelationItem[];
      }>('/api/oracle/state');
      setEvents(data.events);
      setForecasts(data.forecasts);
      setAccuracy(data.accuracy);
      setCorrelations(data.correlations);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load ORACLE state.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingestTopic.trim() || ingesting) return;
    setIngesting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ event: OracleEvent }>('/api/oracle/ingest', {
        method: 'POST',
        body: JSON.stringify({ domain: ingestDomain, topic: ingestTopic.trim() }),
      });
      setIngestTopic('');
      setNotice(`Ingested "${res.event.title}" with ${res.event.sources.length} cited source(s).`);
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Intelligence ingestion failed.');
    } finally {
      setIngesting(false);
    }
  };

  const handleForecast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fQuestion.trim() || forecasting) return;
    setForecasting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ forecast: OracleForecast }>('/api/oracle/forecast', {
        method: 'POST',
        body: JSON.stringify({
          domain: fDomain,
          horizon: fHorizon,
          question: fQuestion.trim(),
          targetResolutionDate: fTargetDate || undefined,
        }),
      });
      setFQuestion('');
      setNotice(
        `Forecast generated: ${res.forecast.probabilityPct}% (${res.forecast.confidenceLowerPct}–${res.forecast.confidenceUpperPct}%) across 3 scenarios.`
      );
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Forecast generation failed.');
    } finally {
      setForecasting(false);
    }
  };

  const handleResolve = async (forecastId: string, outcome: 'true' | 'false' | 'partial' | 'void') => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ forecast: OracleForecast }>(`/api/oracle/forecasts/${forecastId}/resolve`, {
        method: 'POST',
        body: JSON.stringify({ outcome, notes: resolveNotes }),
      });
      setResolvingId(null);
      setResolveNotes('');
      setNotice(
        res.forecast.brierScore !== undefined
          ? `Outcome recorded. Brier score: ${res.forecast.brierScore} (lower is better).`
          : 'Forecast marked void.'
      );
      await load();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve forecast.');
    }
  };

  const filteredEvents = events.filter((ev) => {
    if (domainFilter !== 'all' && ev.domain !== domainFilter) return false;
    if (anomalyOnly && !ev.anomalyDetected) return false;
    return true;
  });

  const tabs: Array<{ id: OracleTab; label: string; icon: typeof Globe }> = [
    { id: 'world', label: 'World Intelligence', icon: Globe },
    { id: 'oracle', label: 'Forecast Center', icon: Compass },
    { id: 'events', label: 'Global Events', icon: Activity },
    { id: 'pred_history', label: 'Prediction History', icon: History },
    { id: 'pred_accuracy', label: 'Accuracy & Brier', icon: BarChart3 },
  ];

  return (
    <div className="space-y-6">
      {/* Header + internal tab bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#23262E] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#F2EEE4]">ORACLE · World Intelligence & Forecasting</h1>
          <p className="text-xs text-[#8C8E96] mt-1">
            Probabilistic, evidence-backed forecasting using Google Search citations. ORACLE never claims certainty about the future.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-1 border-b border-[#23262E]">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTab(t.id)}
              className={`px-4 py-2.5 text-xs inline-flex items-center gap-2 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#C5A059] text-[#C5A059] font-medium'
                  : 'border-transparent text-[#8C8E96] hover:text-[#EAE7E0]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {notice && (
        <div className="px-4 py-3 border border-[#C5A059]/40 bg-[#C5A059]/5 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-3 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      {/* TAB: WORLD INTELLIGENCE */}
      {activeTab === 'world' && (
        <div className="space-y-6">
          <form onSubmit={handleIngest} className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F2EEE4]">Ingest Verified External Intelligence</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                Queries live public sources, extracts verifiable URLs, normalizes signal strength, checks anomalies, and links cross-domain tags.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <select
                value={ingestDomain}
                onChange={(e) => setIngestDomain(e.target.value as OracleDomain)}
                className="bg-[#09090B] border border-[#2A2E38] px-3 py-2.5 text-xs text-[#EAE7E0]"
              >
                {DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
              <input
                value={ingestTopic}
                onChange={(e) => setIngestTopic(e.target.value)}
                disabled={emergencyStop || ingesting}
                placeholder="e.g. Latest open-weight edge LLM benchmarks 2026, or global GPU supply..."
                className="md:col-span-2 bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-3.5 py-2.5 text-xs text-[#EAE7E0]"
              />
              <button
                type="submit"
                disabled={emergencyStop || ingesting || !ingestTopic.trim()}
                className="px-4 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] disabled:text-[#6B6D75] text-[#09090B] text-xs font-semibold cursor-pointer"
              >
                {ingesting ? 'Ingesting...' : 'Collect & Normalize'}
              </button>
            </div>
          </form>

          {/* Metrics strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#23262E] bg-[#101114] divide-y lg:divide-y-0 lg:divide-x divide-[#23262E]">
            {[
              { label: 'Normalized Events', val: events.length },
              { label: 'Anomalies Flagged', val: events.filter((e) => e.anomalyDetected).length },
              { label: 'Cross-Domain Links', val: correlations.filter((c) => c.domains.length >= 2).length },
              {
                label: 'Verified Citations',
                val: events.reduce((a, e) => a + e.sources.length, 0),
              },
            ].map((m) => (
              <div key={m.label} className="p-5">
                <div className="text-xs text-[#8C8E96]">{m.label}</div>
                <div className="text-2xl font-semibold font-mono tabular-nums text-[#F2EEE4] mt-1">{m.val}</div>
              </div>
            ))}
          </div>

          {/* Correlation Table */}
          <div className="border border-[#23262E] bg-[#101114]">
            <div className="px-6 py-4 border-b border-[#23262E]">
              <h3 className="text-sm font-semibold text-[#F2EEE4]">Cross-Domain Signal Correlations</h3>
            </div>
            {correlations.length === 0 ? (
              <div className="p-6 text-xs text-[#8C8E96]">
                No signal correlations yet. Ingest two or more intelligence events above to detect overlapping themes and anomalies.
              </div>
            ) : (
              <div className="divide-y divide-[#23262E]">
                {correlations.map((c) => (
                  <div key={c.tag} className="px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <span className="font-mono text-[#38BDF8]">{c.tag}</span>
                      <span className="text-[#8C8E96] ml-3">Domains: {c.domains.join(', ')}</span>
                    </div>
                    <div className="font-mono tabular-nums text-[#EAE7E0]">
                      {c.count} events{c.anomalies > 0 ? ` · ${c.anomalies} anomaly` : ''}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB: ORACLE FORECAST CENTER */}
      {activeTab === 'oracle' && (
        <div className="space-y-6">
          <form onSubmit={handleForecast} className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#F2EEE4]">Generate Probabilistic Forecast</h2>
              <p className="text-xs text-[#8C8E96] mt-0.5">
                Combines institutional memory, stored ORACLE signals, and live search evidence into calibrated scenarios with confidence intervals.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <select
                value={fDomain}
                onChange={(e) => setFDomain(e.target.value as OracleDomain)}
                className="bg-[#09090B] border border-[#2A2E38] px-3 py-2.5 text-xs text-[#EAE7E0]"
              >
                {DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
              <select
                value={fHorizon}
                onChange={(e) => setFHorizon(e.target.value as ForecastHorizon)}
                className="bg-[#09090B] border border-[#2A2E38] px-3 py-2.5 text-xs text-[#EAE7E0]"
              >
                {HORIZONS.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.label} ({h.window})
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={fTargetDate}
                onChange={(e) => setFTargetDate(e.target.value)}
                aria-label="Target resolution date"
                className="bg-[#09090B] border border-[#2A2E38] px-3 py-2.5 text-xs font-mono text-[#EAE7E0]"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                value={fQuestion}
                onChange={(e) => setFQuestion(e.target.value)}
                disabled={emergencyStop || forecasting}
                placeholder="Ask a testable question, e.g. Will quantized 7B-8B local models match GPT-4 class coding benchmarks by Q4 2027?"
                className="flex-1 bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-4 py-2.5 text-xs text-[#EAE7E0]"
              />
              <button
                type="submit"
                disabled={emergencyStop || forecasting || !fQuestion.trim()}
                className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] disabled:text-[#6B6D75] text-[#09090B] text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {forecasting ? 'Forecasting...' : 'Generate Forecast'}
              </button>
            </div>
          </form>

          {forecasts.length === 0 ? (
            <div className="border border-[#23262E] bg-[#101114] p-10 text-center text-xs text-[#8C8E96]">
              No forecasts generated yet. Submit a testable question above to create a scenario-based prediction.
            </div>
          ) : (
            <div className="space-y-4">
              {forecasts.slice(0, 6).map((f) => (
                <div key={f.id} className="border border-[#23262E] bg-[#101114] p-6 space-y-5">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23262E] pb-4">
                    <div className="space-y-1 max-w-2xl">
                      <div className="text-[11px] font-mono text-[#8C8E96] uppercase">
                        {f.domain} · {f.horizonWindow} · Target {f.targetResolutionDate} · {f.status}
                      </div>
                      <h3 className="text-base font-medium text-[#F2EEE4]">{f.question}</h3>
                    </div>
                    <div className="text-right">
                      <div className="text-2xl font-semibold font-mono tabular-nums text-[#C5A059]">
                        {f.probabilityPct}%
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-[#8C8E96]">
                        CI {f.confidenceLowerPct}–{f.confidenceUpperPct}% · {f.confidenceLevel} conf.
                      </div>
                    </div>
                  </div>

                  {/* 3 Scenarios */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {f.scenarios.map((s) => (
                      <div key={s.label} className="border border-[#23262E] bg-[#0B0C0F] p-4 space-y-2">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#EAE7E0]">{s.label} Scenario</span>
                          <span className="font-mono tabular-nums text-[#38BDF8]">{s.probabilityPct}%</span>
                        </div>
                        <p className="text-xs text-[#B8B5AC] leading-relaxed">{s.outcome}</p>
                        {s.triggers.length > 0 && (
                          <div className="text-[11px] text-[#8C8E96] pt-1">
                            Triggers: {s.triggers.join(' · ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Structured Epistemic Matrix */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                    {[
                      { title: 'Known Facts', items: f.knownFacts },
                      { title: 'Uncertainties', items: f.uncertainties },
                      { title: 'Key Drivers', items: f.keyDrivers },
                      { title: 'Risks', items: f.risks },
                      { title: 'Opportunities', items: f.opportunities },
                      { title: 'Recommended Actions', items: f.recommendedActions },
                    ].map((blk) => (
                      <div key={blk.title} className="space-y-1">
                        <div className="font-semibold text-[#EAE7E0]">{blk.title}</div>
                        {blk.items.length === 0 ? (
                          <div className="text-[#6B6D75]">None returned</div>
                        ) : (
                          <ul className="space-y-1 text-[#9B9DA6] list-disc pl-4">
                            {blk.items.map((it, idx) => (
                              <li key={idx}>{it}</li>
                            ))}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="border-t border-[#23262E] pt-3 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#8C8E96]">
                    <div>Resolution criteria: {f.resolutionCriteria}</div>
                    <div className="flex flex-wrap gap-3">
                      {f.sources.map((src) => (
                        <a
                          key={src.url}
                          href={safeUrl(src.url)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                        >
                          {src.domain}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: GLOBAL EVENT MONITOR */}
      {activeTab === 'events' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border border-[#23262E] bg-[#101114] px-5 py-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <select
                value={domainFilter}
                onChange={(e) => setDomainFilter(e.target.value)}
                className="bg-[#09090B] border border-[#2A2E38] px-3 py-1.5 text-[#EAE7E0]"
              >
                <option value="all">All Domains</option>
                {DOMAINS.map((d) => (
                  <option key={d.id} value={d.id}>{d.label}</option>
                ))}
              </select>
              <label className="inline-flex items-center gap-1.5 text-[#B8B5AC] cursor-pointer">
                <input
                  type="checkbox"
                  checked={anomalyOnly}
                  onChange={(e) => setAnomalyOnly(e.target.checked)}
                  className="accent-[#C5A059]"
                />
                Anomalies only
              </label>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#8C8E96]">
              {filteredEvents.length} event(s)
            </span>
          </div>

          {filteredEvents.length === 0 ? (
            <div className="border border-[#23262E] bg-[#101114] p-10 text-center text-xs text-[#8C8E96]">
              No events match the filter. Ingest intelligence in the World Intelligence tab.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEvents.map((ev) => (
                <div key={ev.id} className="border border-[#23262E] bg-[#101114] p-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-mono text-[#8C8E96] flex items-center gap-2">
                        <span className="text-[#C5A059] uppercase">{ev.domain}</span>
                        <span>· Signal {ev.signalStrength}/10</span>
                        <span>· {ev.episteme}</span>
                        {ev.anomalyDetected && (
                          <span className="text-amber-400 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" /> Anomaly
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-semibold text-[#F2EEE4] mt-0.5">{ev.title}</h3>
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-[#8C8E96]">{formatTime(ev.ingestedAt)}</span>
                  </div>
                  <p className="text-xs text-[#B8B5AC] leading-relaxed">{ev.summary}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                    <div className="text-[#8C8E96] font-mono">
                      {ev.correlationTags.length > 0 ? `Tags: ${ev.correlationTags.join(', ')}` : 'No correlation tags'}
                    </div>
                    <div className="flex flex-wrap gap-3">
                      {ev.sources.map((s) => (
                        <a
                          key={s.url}
                          href={safeUrl(s.url)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-[#38BDF8] hover:underline"
                        >
                          {s.domain}
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PREDICTION HISTORY */}
      {activeTab === 'pred_history' && (
        <div className="border border-[#23262E] bg-[#101114]">
          <div className="px-6 py-4 border-b border-[#23262E] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#F2EEE4]">Prediction Ledger & Outcome Scoring</h2>
            <span className="text-xs font-mono tabular-nums text-[#8C8E96]">{forecasts.length} total</span>
          </div>
          {forecasts.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#8C8E96]">No predictions recorded yet.</div>
          ) : (
            <div className="divide-y divide-[#23262E]">
              {forecasts.map((f) => (
                <div key={f.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-1 max-w-2xl">
                      <div className="text-[11px] font-mono text-[#8C8E96]">
                        {f.id} · {f.horizonWindow} · Target {f.targetResolutionDate}
                      </div>
                      <div className="text-sm font-medium text-[#F2EEE4]">{f.question}</div>
                    </div>
                    <div className="text-right font-mono tabular-nums">
                      <div className="text-sm font-semibold text-[#C5A059]">{f.probabilityPct}%</div>
                      <div className="text-[11px] text-[#8C8E96]">
                        {f.brierScore !== undefined ? `Brier ${f.brierScore}` : f.status}
                      </div>
                    </div>
                  </div>

                  {f.status === 'pending' && (
                    <div>
                      {resolvingId === f.id ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <input
                            value={resolveNotes}
                            onChange={(e) => setResolveNotes(e.target.value)}
                            placeholder="Optional evidence / outcome note..."
                            className="flex-1 min-w-[200px] bg-[#09090B] border border-[#2A2E38] px-3 py-1.5 text-xs text-[#EAE7E0]"
                          />
                          <button
                            type="button"
                            onClick={() => handleResolve(f.id, 'true')}
                            className="px-3 py-1.5 border border-emerald-500/40 text-xs text-emerald-300 hover:bg-emerald-950/30 cursor-pointer"
                          >
                            True (1)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolve(f.id, 'partial')}
                            className="px-3 py-1.5 border border-amber-500/40 text-xs text-amber-300 hover:bg-amber-950/30 cursor-pointer"
                          >
                            Partial (0.5)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolve(f.id, 'false')}
                            className="px-3 py-1.5 border border-red-500/40 text-xs text-red-300 hover:bg-red-950/30 cursor-pointer"
                          >
                            False (0)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleResolve(f.id, 'void')}
                            className="px-3 py-1.5 border border-[#353944] text-xs text-[#8C8E96] cursor-pointer"
                          >
                            Void
                          </button>
                          <button
                            type="button"
                            onClick={() => setResolvingId(null)}
                            className="px-2 py-1.5 text-xs text-[#8C8E96] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setResolvingId(f.id)}
                          className="text-xs text-[#C5A059] hover:text-[#DFC080] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Record Actual Outcome
                        </button>
                      )}
                    </div>
                  )}
                  {f.actualNotes && (
                    <div className="text-[11px] text-[#8C8E96]">Outcome note: {f.actualNotes}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: PREDICTION ACCURACY */}
      {activeTab === 'pred_accuracy' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#23262E] bg-[#101114] divide-y lg:divide-y-0 lg:divide-x divide-[#23262E]">
            <div className="p-5">
              <div className="text-xs text-[#8C8E96]">Total Forecasts</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-[#F2EEE4] mt-1">
                {accuracy?.totalForecasts ?? 0}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-[#8C8E96]">Resolved / Pending</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-[#F2EEE4] mt-1">
                {accuracy?.resolvedCount ?? 0} / {accuracy?.pendingCount ?? 0}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-[#8C8E96]">Avg Brier Score (0 = ideal)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-[#C5A059] mt-1">
                {accuracy?.avgBrierScore !== null && accuracy?.avgBrierScore !== undefined
                  ? accuracy.avgBrierScore.toFixed(4)
                  : '—'}
              </div>
            </div>
            <div className="p-5">
              <div className="text-xs text-[#8C8E96]">Directional Hit Rate</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-[#38BDF8] mt-1">
                {accuracy?.hitRatePct !== null && accuracy?.hitRatePct !== undefined
                  ? `${accuracy.hitRatePct}%`
                  : '—'}
              </div>
            </div>
          </div>

          {accuracy && accuracy.resolvedCount === 0 && (
            <div className="border border-[#23262E] bg-[#101114] p-6 text-xs text-[#8C8E96]">
              No resolved forecasts yet — accuracy and calibration remain blank rather than showing fabricated figures. Generate forecasts in the Forecast Center, then record actual outcomes in Prediction History.
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="border border-[#23262E] bg-[#101114]">
              <div className="px-5 py-3.5 border-b border-[#23262E] text-sm font-semibold text-[#F2EEE4]">
                Calibration Buckets
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#23262E] text-[#8C8E96]">
                  <tr>
                    <th className="py-2.5 px-5">Confidence Band</th>
                    <th className="py-2.5 px-3 text-right">Count</th>
                    <th className="py-2.5 px-3 text-right">Avg Pred</th>
                    <th className="py-2.5 px-5 text-right">Observed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23262E] font-mono tabular-nums">
                  {(accuracy?.calibrationBuckets ?? []).map((b) => (
                    <tr key={b.range}>
                      <td className="py-2.5 px-5 text-[#EAE7E0]">{b.range}</td>
                      <td className="py-2.5 px-3 text-right text-[#8C8E96]">{b.count}</td>
                      <td className="py-2.5 px-3 text-right text-[#C5A059]">{b.count ? `${b.avgPredictedPct}%` : '—'}</td>
                      <td className="py-2.5 px-5 text-right text-[#38BDF8]">{b.count ? `${b.observedRatePct}%` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-[#23262E] bg-[#101114]">
              <div className="px-5 py-3.5 border-b border-[#23262E] text-sm font-semibold text-[#F2EEE4]">
                Accuracy by Horizon
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#23262E] text-[#8C8E96]">
                  <tr>
                    <th className="py-2.5 px-5">Horizon</th>
                    <th className="py-2.5 px-3 text-right">Total</th>
                    <th className="py-2.5 px-3 text-right">Resolved</th>
                    <th className="py-2.5 px-5 text-right">Brier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#23262E] font-mono tabular-nums">
                  {(accuracy?.byHorizon ?? []).map((h) => (
                    <tr key={h.horizon}>
                      <td className="py-2.5 px-5 text-[#EAE7E0] font-sans capitalize">
                        {h.horizon.replace('_', ' ')}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[#8C8E96]">{h.total}</td>
                      <td className="py-2.5 px-3 text-right text-[#8C8E96]">{h.resolved}</td>
                      <td className="py-2.5 px-5 text-right text-[#C5A059]">
                        {h.avgBrierScore !== null ? h.avgBrierScore.toFixed(4) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
