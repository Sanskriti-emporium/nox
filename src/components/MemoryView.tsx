import { useEffect, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import type { EpistemeStatus, MemoryCategory, MemoryItem } from '../types/machina.ts';
import { Check, Download, Plus, Search, Trash2 } from 'lucide-react';

interface Props {
  authenticated: boolean;
  onOpenAuth: () => void;
  onRefreshOverview: () => void;
}

const CATEGORIES: Array<{ id: MemoryCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'working', label: 'Working' },
  { id: 'short_term', label: 'Short-Term' },
  { id: 'long_term', label: 'Long-Term' },
  { id: 'episodic', label: 'Episodic' },
  { id: 'semantic', label: 'Semantic' },
  { id: 'procedural', label: 'Procedural' },
  { id: 'institutional', label: 'Institutional' },
];

export function MemoryView({ authenticated, onOpenAuth, onRefreshOverview }: Props) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<MemoryCategory | 'all'>('all');
  const [episteme, setEpisteme] = useState<EpistemeStatus | 'all'>('all');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [newSubject, setNewSubject] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('long_term');
  const [newEpisteme, setNewEpisteme] = useState<EpistemeStatus>('assumption');
  const [newImportance, setNewImportance] = useState(6);
  const [newTags, setNewTags] = useState('');

  const loadMemories = async (q = query, cat = category, ep = episteme) => {
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (cat !== 'all') params.set('category', cat);
      if (ep !== 'all') params.set('episteme', ep);
      const data = await apiFetch<{ memories: MemoryItem[]; counts: Record<string, number> }>(`/api/memory?${params}`);
      setMemories(data.memories);
      setCounts(data.counts);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load memories.');
    }
  };

  useEffect(() => {
    loadMemories();
  }, [category, episteme]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ item: MemoryItem; status: string }>('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          subject: newSubject,
          content: newContent,
          category: newCategory,
          episteme: newEpisteme,
          importance: newImportance,
          tags: newTags,
        }),
      });
      setNotice(
        res.status === 'conflict_flagged'
          ? `Conflict detected — stored as "conflicting" pending Founder review.`
          : res.status === 'duplicate'
            ? `Exact duplicate skipped.`
            : `Memory record created.`
      );
      setNewSubject('');
      setNewContent('');
      setNewTags('');
      setShowCreate(false);
      await loadMemories();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not store memory.');
      if ((err as { status?: number })?.status === 401) onOpenAuth();
    }
  };

  const handleVerify = async (item: MemoryItem) => {
    setError(null);
    try {
      await apiFetch(`/api/memory/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ episteme: 'verified' }),
      });
      setNotice(`Verified "${item.subject}" as permanent fact.`);
      await loadMemories();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
      if ((err as { status?: number })?.status === 401) onOpenAuth();
    }
  };

  const handleDelete = async (item: MemoryItem) => {
    setError(null);
    if (!authenticated) {
      onOpenAuth();
      return;
    }
    try {
      await apiFetch(`/api/memory/${item.id}`, { method: 'DELETE' });
      setNotice(`Removed "${item.subject}".`);
      await loadMemories();
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleExport = async () => {
    try {
      const data = await apiFetch<Record<string, unknown>>('/api/memory/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `machina-memory-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="border border-[#23262E] bg-[#101114] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadMemories();
            }}
            className="flex-1 min-w-[260px] flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-[#8C8E96] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search across all 7 memory categories..."
                className="w-full bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none pl-9 pr-3 py-2 text-xs text-[#EAE7E0]"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] whitespace-nowrap shrink-0 cursor-pointer"
            >
              Search
            </button>
          </form>

          <div className="flex items-center gap-2">
            <button
              onClick={handleExport}
              className="px-3.5 py-2 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
            <button
              onClick={() => setShowCreate((v) => !v)}
              className="px-4 py-2 bg-[#C5A059] hover:bg-[#DFC080] text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Memory
            </button>
          </div>
        </div>

        {/* Category & Epistemic Filters */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#23262E] pt-4">
          <div className="flex flex-wrap items-center gap-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCategory(c.id)}
                className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === c.id
                    ? 'bg-[#1F232C] text-[#C5A059] font-medium'
                    : 'text-[#8C8E96] hover:text-[#EAE7E0]'
                }`}
              >
                {c.label}
                {c.id !== 'all' && counts[c.id] !== undefined ? ` (${counts[c.id]})` : ''}
              </button>
            ))}
          </div>

          <select
            value={episteme}
            onChange={(e) => setEpisteme(e.target.value as EpistemeStatus | 'all')}
            className="bg-[#09090B] border border-[#2A2E38] px-3 py-1.5 text-xs text-[#EAE7E0]"
          >
            <option value="all">All epistemic states</option>
            <option value="verified">Verified facts</option>
            <option value="assumption">Assumptions</option>
            <option value="temporary">Temporary</option>
            <option value="conflicting">Conflicting</option>
          </select>
        </div>
      </div>

      {notice && (
        <div className="px-4 py-2.5 border border-[#C5A059]/40 bg-[#C5A059]/10 text-xs text-[#EAE7E0]">{notice}</div>
      )}
      {error && (
        <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
      )}

      {/* Create Form */}
      {showCreate && (
        <form onSubmit={handleCreate} className="border border-[#C5A059]/35 bg-[#101114] p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#EAE7E0]">Store New Memory Entry</h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <input
              required
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="Subject / Title"
              className="md:col-span-2 bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
            />
            <select
              value={newCategory}
              onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
              className="bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
            >
              {CATEGORIES.filter((c) => c.id !== 'all').map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>
          <textarea
            required
            rows={3}
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Record factual details, constraints, or operational learnings..."
            className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
          />
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
            <select
              value={newEpisteme}
              onChange={(e) => setNewEpisteme(e.target.value as EpistemeStatus)}
              className="bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
            >
              <option value="assumption">Assumption (default)</option>
              <option value="temporary">Temporary</option>
              <option value="verified">Verified Fact (Founder)</option>
            </select>
            <input
              type="number"
              min={1}
              max={10}
              value={newImportance}
              onChange={(e) => setNewImportance(Number(e.target.value))}
              className="bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0] font-mono"
              aria-label="Importance 1 to 10"
            />
            <input
              value={newTags}
              onChange={(e) => setNewTags(e.target.value)}
              placeholder="Tags (comma separated)"
              className="bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-xs text-[#EAE7E0]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="px-3 py-2 text-xs text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 bg-[#C5A059] text-[#09090B] text-xs font-semibold cursor-pointer"
              >
                Save Record
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Memory Records */}
      <div className="border border-[#23262E] bg-[#101114] divide-y divide-[#23262E]">
        {memories.length === 0 ? (
          <div className="p-8 text-center text-sm text-[#8C8E96]">No memory records match this filter.</div>
        ) : (
          memories.map((m) => (
            <article key={m.id} className="p-6 hover:bg-[#14161B] transition-colors space-y-2.5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-xs text-[#8C8E96] font-mono">
                    {m.category.replace('_', '-')} ·{' '}
                    <span
                      className={
                        m.episteme === 'verified'
                          ? 'text-emerald-400'
                          : m.episteme === 'conflicting'
                            ? 'text-red-400'
                            : m.episteme === 'assumption'
                              ? 'text-[#C5A059]'
                              : 'text-[#38BDF8]'
                      }
                    >
                      {m.episteme}
                    </span>{' '}
                    · Importance {m.importance}/10 · {m.source}
                  </div>
                  <h3 className="text-sm font-semibold text-[#EAE7E0]">{m.subject}</h3>
                </div>
                <div className="flex items-center gap-3 text-xs shrink-0">
                  {m.episteme !== 'verified' && (
                    <button
                      onClick={() => handleVerify(m)}
                      className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Verify
                    </button>
                  )}
                  <button
                    onClick={() => handleDelete(m)}
                    className="inline-flex items-center gap-1 text-[#8C8E96] hover:text-red-400 cursor-pointer"
                    title="Forget memory (requires Founder auth)"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Forget
                  </button>
                </div>
              </div>
              <p className="text-sm text-[#C8C5BD] leading-relaxed">{m.content}</p>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8C8E96] font-mono">
                <span>
                  {m.tags.length > 0 ? m.tags.join(' · ') : 'untagged'}
                  {m.conflictWithId ? ` · conflicts with ${m.conflictWithId}` : ''}
                </span>
                <span className="tabular-nums">Updated {formatTime(m.updatedAt)}</span>
              </div>
            </article>
          ))
        )}
      </div>
    </div>
  );
}
