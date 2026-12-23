import { useEffect, useRef, useState } from 'react';
import { apiFetch, formatTime } from '../lib/api.ts';
import { browserRunLocalChat } from '../lib/localLlmClient.ts';
import type {
  ConversationThread,
  GovernanceSettings,
  LocalApiFormat,
  ProviderConfig,
  ProviderRuntimeSecrets,
} from '../types/machina.ts';
import { BookmarkPlus, Plus, Send, Volume2 } from 'lucide-react';

interface Props {
  activeModel: string;
  settings: GovernanceSettings;
  providers: ProviderConfig[];
  runtimeSecrets: Record<string, ProviderRuntimeSecrets>;
  emergencyStop: boolean;
  onRefreshOverview: () => void;
}

export function ConversationView({
  activeModel,
  settings,
  providers,
  runtimeSecrets,
  emergencyStop,
  onRefreshOverview,
}: Props) {
  const voiceLocale = settings.voiceLocale || 'en-IN';
  const voiceAutoSpeak = Boolean(settings.voiceAutoSpeak);
  const [threads, setThreads] = useState<ConversationThread[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  const loadThreads = async () => {
    try {
      const data = await apiFetch<{ conversations: ConversationThread[] }>('/api/conversations');
      setThreads(data.conversations);
      if (!activeId && data.conversations.length > 0) {
        setActiveId(data.conversations[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load conversations.');
    }
  };

  useEffect(() => {
    loadThreads();
  }, []);

  const activeThread = threads.find((t) => t.id === activeId) || threads[0];

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length, sending]);

  const speakText = (text: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text.replace(/[*#`_]/g, ''));
    utterance.lang = voiceLocale;
    utterance.rate = 1.0;
    utterance.pitch = 0.96;
    window.speechSynthesis.speak(utterance);
  };

  const handleNewThread = async () => {
    setError(null);
    try {
      const data = await apiFetch<{ thread: ConversationThread }>('/api/conversations', {
        method: 'POST',
        body: JSON.stringify({ title: 'New Strategic Directive' }),
      });
      setThreads((prev) => [data.thread, ...prev]);
      setActiveId(data.thread.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create thread.');
    }
  };

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || !activeThread || sending) return;
    setError(null);
    const content = input.trim();
    setInput('');
    setSending(true);
    try {
      const defId = settings.defaultProviderId;
      const targetProvider =
        (defId && defId !== 'gemini_cloud' ? providers.find((p) => p.id === defId) : undefined) ||
        providers.find((p) => p.id === 'ollama_local');
      const targetRunsOn = targetProvider?.isCustom
        ? targetProvider.runsOn || 'browser'
        : settings.localConnectionMode;
      const targetSecrets = targetProvider ? runtimeSecrets[targetProvider.id] : undefined;
      const targetHeaders = [
        ...(targetProvider?.headers ?? []).filter((h) => !h.sensitive),
        ...(targetSecrets?.headers ?? []),
      ];
      const useBrowserLocal =
        targetRunsOn === 'browser' &&
        (settings.activeProvider === 'ollama_local' || settings.activeProvider === 'hybrid_local_first');

      let replyText = '';
      if (useBrowserLocal && targetProvider) {
        const endpoint = targetProvider.isCustom ? targetProvider.endpoint : settings.localEndpoint;
        const apiFormat: LocalApiFormat =
          targetProvider.isCustom && (targetProvider.apiFormat === 'ollama' || targetProvider.apiFormat === 'openai')
            ? targetProvider.apiFormat
            : settings.localApiFormat;
        const model = targetProvider.isCustom ? targetProvider.activeModel : settings.localModel;

        // Persist user prompt and fetch server memory context first
        const ctx = await apiFetch<{
          thread: ConversationThread;
          systemInstruction: string;
          historyBlock: string;
          memoryRefs: string[];
        }>(`/api/conversations/${activeThread.id}/context`, {
          method: 'POST',
          body: JSON.stringify({ content, locale: voiceLocale }),
        });
        setThreads((prev) => prev.map((t) => (t.id === ctx.thread.id ? ctx.thread : t)));

        try {
          const localRes = await browserRunLocalChat({
            endpoint,
            apiFormat,
            model,
            systemInstruction: ctx.systemInstruction,
            prompt: ctx.historyBlock,
            apiKey: targetSecrets?.apiKey,
            headers: targetHeaders,
          });
          const saved = await apiFetch<{ thread: ConversationThread; message: { content: string } }>(
            `/api/conversations/${activeThread.id}/append-local`,
            {
              method: 'POST',
              body: JSON.stringify({
                providerId: targetProvider.id,
                content: localRes.text,
                model: targetProvider.isCustom ? `${targetProvider.id}:${model}` : localRes.model,
                latencyMs: localRes.latencyMs,
                estimatedTokens: localRes.estimatedTokens,
                inputChars: ctx.historyBlock.length + ctx.systemInstruction.length,
                memoryRefs: ctx.memoryRefs,
              }),
            }
          );
          setThreads((prev) => prev.map((t) => (t.id === saved.thread.id ? saved.thread : t)));
          replyText = saved.message.content;
        } catch (localErr) {
          if (settings.activeProvider === 'hybrid_local_first') {
            const fallback = await apiFetch<{ thread: ConversationThread; message: { content: string } }>(
              `/api/conversations/${activeThread.id}/message`,
              {
                method: 'POST',
                body: JSON.stringify({ content, locale: voiceLocale, skipUserAppend: true }),
              }
            );
            setThreads((prev) => prev.map((t) => (t.id === fallback.thread.id ? fallback.thread : t)));
            replyText = fallback.message.content;
            setSavedNotice(`${targetProvider.name} unreachable — automatically fell back to Gemini Cloud.`);
          } else {
            throw localErr;
          }
        }
      } else {
        const data = await apiFetch<{
          thread: ConversationThread;
          message: { content: string };
        }>(`/api/conversations/${activeThread.id}/message`, {
          method: 'POST',
          body: JSON.stringify({
            content,
            locale: voiceLocale,
            transientApiKey: targetSecrets?.apiKey,
            transientHeaders: targetSecrets?.headers,
          }),
        });
        setThreads((prev) => prev.map((t) => (t.id === data.thread.id ? data.thread : t)));
        replyText = data.message?.content || '';
      }

      if (voiceAutoSpeak && replyText) {
        speakText(replyText);
      }
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversation request failed.');
      setInput(content);
    } finally {
      setSending(false);
    }
  };

  const saveAsMemory = async (content: string) => {
    setSavedNotice(null);
    try {
      const res = await apiFetch<{ status: string }>('/api/memory', {
        method: 'POST',
        body: JSON.stringify({
          category: 'episodic',
          subject: `Dialogue note (${new Date().toLocaleDateString()})`,
          content: content.slice(0, 600),
          episteme: 'assumption',
          importance: 5,
          source: 'AI Conversation',
          tags: ['conversation'],
        }),
      });
      setSavedNotice(
        res.status === 'conflict_flagged'
          ? 'Saved and flagged as conflicting with an existing memory.'
          : res.status === 'duplicate'
            ? 'Identical memory entry already exists.'
            : 'Saved to Episodic Memory as assumption pending Founder review.'
      );
      onRefreshOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save memory.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#23262E] bg-[#101114] min-h-[680px]">
      {/* Thread Sidebar */}
      <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#23262E] flex flex-col">
        <div className="p-4 border-b border-[#23262E] flex items-center justify-between">
          <span className="text-xs font-semibold text-[#EAE7E0]">Directive Threads</span>
          <button
            onClick={handleNewThread}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-[#353944] hover:border-[#C5A059] text-xs text-[#EAE7E0] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New
          </button>
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-[#23262E] max-h-[200px] lg:max-h-[620px]">
          {threads.map((t) => {
            const active = activeThread?.id === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setActiveId(t.id)}
                className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                  active ? 'bg-[#181B22] text-[#EAE7E0]' : 'text-[#8C8E96] hover:bg-[#14161B] hover:text-[#EAE7E0]'
                }`}
              >
                <div className="text-xs font-medium truncate">{t.title}</div>
                <div className="text-[11px] text-[#8C8E96] mt-1 font-mono tabular-nums">
                  {t.messages.length} msgs · {formatTime(t.updatedAt)}
                </div>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Conversation Stream */}
      <div className="lg:col-span-9 flex flex-col min-h-[540px]">
        <div className="px-6 py-4 border-b border-[#23262E] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#EAE7E0]">{activeThread?.title || 'AI Conversation'}</h2>
            <p className="text-xs text-[#8C8E96] mt-0.5">
              Model: {activeModel} · Persistent memory retrieval active · English / Hindi / Hinglish
            </p>
          </div>
          {savedNotice && <span className="text-xs text-[#C5A059]">{savedNotice}</span>}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 max-h-[480px]">
          {activeThread?.messages.length === 0 && (
            <div className="py-12 text-center text-sm text-[#8C8E96]">
              No messages in this directive thread yet. Issue an instruction below.
            </div>
          )}

          {activeThread?.messages.map((m) => (
            <div
              key={m.id}
              className={`space-y-2 ${
                m.role === 'user' ? 'pl-8 lg:pl-20' : 'pr-4 lg:pr-12'
              }`}
            >
              <div className="flex items-center justify-between gap-4 text-[11px] text-[#8C8E96]">
                <span className={m.role === 'user' ? 'text-[#C5A059] font-medium' : 'text-[#38BDF8] font-medium'}>
                  {m.role === 'user' ? `${settings.founderName || 'LA NOX'} · Founder` : `Capodecina Machina${m.model ? ` · ${m.model}` : ''}`}
                </span>
                <span className="font-mono tabular-nums">
                  {m.latencyMs ? `${m.latencyMs}ms · ` : ''}
                  {formatTime(m.createdAt)}
                </span>
              </div>

              <div
                className={`p-4 text-sm leading-relaxed whitespace-pre-wrap border ${
                  m.role === 'user'
                    ? 'bg-[#171920] border-[#2E323C] text-[#EAE7E0]'
                    : 'bg-[#0C0D10] border-[#23262E] text-[#DCD9D0]'
                }`}
              >
                {m.content}
              </div>

              {m.role === 'assistant' && (
                <div className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#8C8E96]">
                  <div className="truncate max-w-lg">
                    {m.memoryRefs && m.memoryRefs.length > 0
                      ? `Context retrieved: ${m.memoryRefs.join(' · ')}`
                      : 'No additional memory context referenced'}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      onClick={() => speakText(m.content)}
                      className="inline-flex items-center gap-1 hover:text-[#EAE7E0] cursor-pointer"
                      title="Speak response"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                      Speak
                    </button>
                    <button
                      onClick={() => saveAsMemory(m.content)}
                      className="inline-flex items-center gap-1 hover:text-[#C5A059] cursor-pointer"
                      title="Save as episodic assumption"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Save Memory
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}

          {sending && (
            <div className="p-4 border border-[#23262E] bg-[#0C0D10] text-xs text-[#38BDF8]">
              Retrieving relevant memories and synthesizing response via {activeModel}...
            </div>
          )}
          <div ref={scrollEndRef} />
        </div>

        {error && (
          <div className="mx-6 mb-2 px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">
            {error}
          </div>
        )}

        <form onSubmit={handleSend} className="p-4 border-t border-[#23262E] flex items-end gap-3">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            disabled={emergencyStop || sending}
            placeholder={
              emergencyStop
                ? 'Emergency Stop is engaged — disarm in Security & Governance to resume.'
                : 'Issue a strategic directive or question (English, Hindi, or Hinglish)...'
            }
            className="flex-1 bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-4 py-2.5 text-sm text-[#EAE7E0] placeholder:text-[#6B6D75] resize-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={emergencyStop || sending || !input.trim()}
            className="px-5 py-3 bg-[#C5A059] hover:bg-[#DFC080] disabled:bg-[#2A2E38] disabled:text-[#6B6D75] text-[#09090B] text-xs font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
