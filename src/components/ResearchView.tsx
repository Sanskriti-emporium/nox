import { useEffect, useState } from 'react';
import { apiFetch, formatTime, safeUrl } from '../lib/api.ts';
import type { ResearchBrief } from '../types/machina.ts';
import { BookmarkPlus, ExternalLink, Search } from 'lucide-react';

interface Props {
  emergencyStop: boolean;
  onRefreshOverview: () => void;
}

export function ResearchView({ emergencyStop, onRefreshOverview }: Props) {
  const [briefs, setBriefs] = useState<ResearchBrief[]>([]);
  const [query, setQuery] = useState('');
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ briefs: ResearchBrief[] }>('/api/research')
      .then((d) => setBriefs(d.briefs))
      .catch(() => {});
  }, []);

  const handleResearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || running) return;
    setError(null);
    setNotice(null);
    setRunning(true);
    try {
      const res = await apiFetch<{ brief: ResearchBrief }>('/api/research/query', {
        method: 'POST',
        body: JSON.stringify({ query: query.trim() }),
      });
      setBriefs((prev) => [res.brief, ...prev]);
      setQuery('');
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Research query failed.');
    } finally {
      setRunning(false);
    }
  };

  const saveBriefToMemory = async (brief: ResearchBrief) => {
    try {
      await apiFetch('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          category: 'semantic',
          subject: `Research: ${brief.query.slice(0, 56)}`,
          content: brief.summary.slice(0, 500),
          episteme: 'assumption',
          importance: brief.confidence === 'high' ? 7 : 5,
          source: `Research Brief (${brief.sources.length} citations)`,
          tags: ['research', brief.grounded ? 'grounded' : 'unverified'],
        }),
      });
      setNotice('Research summary stored in Semantic Memory as assumption pending Founder verification.');
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to store research memory.');
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleResearch} className="border border-[#23262E] bg-[#101114] p-6 space-y-3">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#EAE7E0]">Grounded Web Research Engine</h2>
          <p className="text-xs text-[#8C8E96]">
            Executes live Google Search grounding and extracts verified citation URLs directly from tool output. Never fabricates sources.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={emergencyStop || running}
            placeholder="Enter a research topic, technical comparison, or factual verification query..."
            className="flex-1 min-w-[260px] bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-4 py-2.5 text-sm text-[#EAE7E0]"
          />
          <button
            type="submit"
            disabled={emergencyStop || running || !query.trim()}
            className="px-5 py-2.5 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] text-[#09090B] text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Search className="w-3.5 h-3.5" />
            {running ? 'Researching...' : 'Run Grounded Query'}
          </button>
        </div>
        {error && <div className="text-xs text-red-300">{error}</div>}
        {notice && <div className="text-xs text-[#C5A059]">{notice}</div>}
      </form>

      {briefs.length === 0 ? (
        <div className="border border-[#23262E] bg-[#101114] p-10 text-center text-sm text-[#8C8E96]">
          No research briefs recorded yet. Run a grounded query above to retrieve verified sources.
        </div>
      ) : (
        <div className="space-y-6">
          {briefs.map((b) => (
            <article key={b.id} className="border border-[#23262E] bg-[#101114] p-6 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#23262E] pb-3">
                <div>
                  <div className="text-xs font-mono text-[#8C8E96]">
                    Confidence: <span className={b.confidence === 'high' ? 'text-emerald-400' : b.confidence === 'medium' ? 'text-[#C5A059]' : 'text-amber-400'}>{b.confidence}</span> · {b.sources.length} verified source(s) · {formatTime(b.createdAt)}
                  </div>
                  <h3 className="text-base font-medium text-[#EAE7E0] mt-1">{b.query}</h3>
                </div>
                <button
                  onClick={() => saveBriefToMemory(b)}
                  className="text-xs text-[#C5A059] hover:text-[#DFC080] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  Save to Memory
                </button>
              </div>

              <div className="text-sm text-[#DCD9D0] leading-relaxed whitespace-pre-wrap">{b.summary}</div>

              <div className="border-t border-[#23262E] pt-3 space-y-2">
                <div className="text-xs text-[#8C8E96]">{b.uncertaintyNotes}</div>
                {b.sources.length > 0 && (
                  <ul className="space-y-1.5 pt-1">
                    {b.sources.map((s) => (
                      <li key={s.url}>
                        <a
                          href={safeUrl(s.url)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#38BDF8] hover:text-sky-300 inline-flex items-center gap-1.5 break-all"
                        >
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          {s.title || s.url}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
