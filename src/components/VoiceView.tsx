import { useEffect, useRef, useState } from 'react';
import { apiFetch } from '../lib/api.ts';
import { browserRunLocalChat } from '../lib/localLlmClient.ts';
import type {
  ConversationThread,
  GovernanceSettings,
  LocalApiFormat,
  ProviderConfig,
  ProviderRuntimeSecrets,
} from '../types/machina.ts';
import { Mic, MicOff, Square, Volume2 } from 'lucide-react';

interface Props {
  settings: GovernanceSettings;
  providers: ProviderConfig[];
  runtimeSecrets: Record<string, ProviderRuntimeSecrets>;
  emergencyStop: boolean;
  onSettingsUpdated: () => void;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function VoiceView({ settings, providers, runtimeSecrets, emergencyStop, onSettingsUpdated }: Props) {
  const [locale, setLocale] = useState<'en-IN' | 'en-US' | 'hi-IN'>(settings.voiceLocale || 'en-IN');
  const [rate, setRate] = useState(settings.voiceRate || 1.0);
  const [pitch, setPitch] = useState(settings.voicePitch || 0.96);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [selectedVoiceURI, setSelectedVoiceURI] = useState('');
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [lastReply, setLastReply] = useState('');
  const [manualInput, setManualInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<string>('');
  const recRef = useRef<SpeechRecognitionLike | null>(null);

  const sttSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
        (window as unknown as Record<string, unknown>).webkitSpeechRecognition
    );
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  useEffect(() => {
    if (!ttsSupported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      setVoices(list);
      const preferred =
        list.find((v) => v.lang.startsWith(locale.split('-')[0])) || list[0];
      if (preferred && !selectedVoiceURI) setSelectedVoiceURI(preferred.voiceURI);
    };
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }, [ttsSupported, locale]);

  useEffect(() => {
    apiFetch<{ conversations: ConversationThread[] }>('/api/conversations')
      .then((d) => {
        if (d.conversations[0]) setThreadId(d.conversations[0].id);
      })
      .catch(() => {});
  }, []);

  const stopSpeaking = () => {
    if (ttsSupported) window.speechSynthesis.cancel();
    setSpeaking(false);
  };

  const speak = (text: string) => {
    if (!ttsSupported) return;
    stopSpeaking();
    const cleaned = text.replace(/[*#`_]/g, '');
    const utt = new SpeechSynthesisUtterance(cleaned);
    utt.lang = locale;
    utt.rate = rate;
    utt.pitch = pitch;
    const chosen = voices.find((v) => v.voiceURI === selectedVoiceURI);
    if (chosen) utt.voice = chosen;
    utt.onstart = () => setSpeaking(true);
    utt.onend = () => setSpeaking(false);
    utt.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utt);
  };

  const sendUtterance = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    if (emergencyStop) {
      setError('Emergency Stop is engaged.');
      return;
    }
    setError(null);
    setThinking(true);
    try {
      let tid = threadId;
      if (!tid) {
        const created = await apiFetch<{ thread: ConversationThread }>('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({ title: 'Voice Directive Session' }),
        });
        tid = created.thread.id;
        setThreadId(tid);
      }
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

      if (useBrowserLocal && targetProvider) {
        const endpoint = targetProvider.isCustom ? targetProvider.endpoint : settings.localEndpoint;
        const apiFormat: LocalApiFormat =
          targetProvider.isCustom && (targetProvider.apiFormat === 'ollama' || targetProvider.apiFormat === 'openai')
            ? targetProvider.apiFormat
            : settings.localApiFormat;
        const model = targetProvider.isCustom ? targetProvider.activeModel : settings.localModel;

        const ctx = await apiFetch<{ systemInstruction: string; historyBlock: string; memoryRefs: string[] }>(
          `/api/conversations/${tid}/context`,
          {
            method: 'POST',
            body: JSON.stringify({ content: clean, voiceMode: true, locale }),
          }
        );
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
          await apiFetch(`/api/conversations/${tid}/append-local`, {
            method: 'POST',
            body: JSON.stringify({
              providerId: targetProvider.id,
              content: localRes.text,
              model: targetProvider.isCustom ? `${targetProvider.id}:${model}` : localRes.model,
              latencyMs: localRes.latencyMs,
              estimatedTokens: localRes.estimatedTokens,
              inputChars: ctx.historyBlock.length + ctx.systemInstruction.length,
              memoryRefs: ctx.memoryRefs,
              voiceMode: true,
            }),
          });
          setLastReply(localRes.text);
          speak(localRes.text);
          return;
        } catch (localErr) {
          if (settings.activeProvider !== 'hybrid_local_first') {
            throw localErr;
          }
          const fallback = await apiFetch<{ message: { content: string } }>(`/api/conversations/${tid}/message`, {
            method: 'POST',
            body: JSON.stringify({ content: clean, voiceMode: true, locale, skipUserAppend: true }),
          });
          setLastReply(fallback.message.content);
          speak(fallback.message.content);
          return;
        }
      }

      const res = await apiFetch<{ message: { content: string } }>(`/api/conversations/${tid}/message`, {
        method: 'POST',
        body: JSON.stringify({
          content: clean,
          voiceMode: true,
          locale,
          transientApiKey: targetSecrets?.apiKey,
          transientHeaders: targetSecrets?.headers,
        }),
      });
      setLastReply(res.message.content);
      speak(res.message.content);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Voice core failed.');
    } finally {
      setThinking(false);
    }
  };

  const startListening = () => {
    if (!sttSupported) {
      setError('Speech recognition is unavailable in this browser. Use text input below or Chromium on desktop.');
      return;
    }
    stopSpeaking();
    setError(null);
    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;
    if (!Ctor) return;
    const rec = new Ctor();
    rec.lang = locale;
    rec.interimResults = true;
    rec.continuous = false;
    let finalCapture = '';
    rec.onresult = (ev) => {
      const pieces: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        pieces.push(ev.results[i][0].transcript);
      }
      finalCapture = pieces.join(' ');
      setTranscript(finalCapture);
    };
    rec.onerror = (ev) => {
      setError(`Microphone / recognition error: ${ev.error}`);
      setListening(false);
    };
    rec.onend = () => {
      setListening(false);
      if (finalCapture.trim()) sendUtterance(finalCapture);
    };
    recRef.current = rec;
    setTranscript('');
    setListening(true);
    rec.start();
  };

  const stopListening = () => {
    recRef.current?.stop();
    setListening(false);
  };

  const saveVoicePrefs = async () => {
    try {
      await apiFetch('/api/settings', {
        method: 'PATCH',
        body: JSON.stringify({ voiceLocale: locale, voiceRate: rate, voicePitch: pitch }),
      });
      onSettingsUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save voice settings.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Live Push-to-Talk Console */}
      <div className="lg:col-span-7 border border-[#23262E] bg-[#101114] p-8 space-y-6">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[#EAE7E0]">Voice Command Interface</h2>
          <p className="text-xs text-[#8C8E96]">
            Push-to-talk conversation wired directly to MACHINA Core. Supports English and Hindi/Hinglish; works cleanly without microphone hardware.
          </p>
        </div>

        <div className="border border-[#23262E] bg-[#09090B] py-12 px-6 flex flex-col items-center gap-6">
          <div className="flex items-center gap-4">
            <button
              onClick={listening ? stopListening : startListening}
              disabled={emergencyStop || thinking}
              className={`w-20 h-20 border flex items-center justify-center transition-colors cursor-pointer ${
                listening
                  ? 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8]'
                  : 'border-[#C5A059] bg-[#C5A059]/10 text-[#C5A059] hover:bg-[#C5A059]/20'
              } disabled:opacity-40`}
              aria-label={listening ? 'Stop listening' : 'Start push-to-talk'}
            >
              {listening ? <MicOff className="w-7 h-7" /> : <Mic className="w-7 h-7" />}
            </button>
            {speaking && (
              <button
                onClick={stopSpeaking}
                className="px-4 py-2 border border-red-400/50 text-xs text-red-200 hover:bg-red-950/40 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Interrupt
              </button>
            )}
          </div>

          <div className="text-xs font-mono text-[#8C8E96]">
            {listening
              ? `Listening (${locale})...`
              : thinking
                ? 'Processing directive...'
                : speaking
                  ? 'Speaking response...'
                  : sttSupported
                    ? 'Ready · Press button to speak'
                    : 'Speech recognition unavailable · Text fallback active'}
          </div>

          {transcript && (
            <div className="w-full max-w-lg text-center text-sm text-[#EAE7E0] border-t border-[#23262E] pt-4">
              “{transcript}”
            </div>
          )}
        </div>

        {lastReply && (
          <div className="border border-[#23262E] bg-[#0C0D10] p-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-[#C5A059]">
              <span>Last Spoken Response</span>
              <button
                onClick={() => speak(lastReply)}
                className="inline-flex items-center gap-1 text-[#8C8E96] hover:text-[#EAE7E0] cursor-pointer"
              >
                <Volume2 className="w-3.5 h-3.5" />
                Replay
              </button>
            </div>
            <p className="text-sm text-[#EAE7E0] leading-relaxed">{lastReply}</p>
          </div>
        )}

        {/* Hardware-free Text-to-Voice Fallback */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendUtterance(manualInput);
            setManualInput('');
          }}
          className="flex gap-2"
        >
          <input
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Text-to-voice test (e.g. Status report do, or Hinglish query)..."
            className="flex-1 bg-[#09090B] border border-[#2A2E38] focus:border-[#C5A059] focus:outline-none px-4 py-2.5 text-xs text-[#EAE7E0]"
          />
          <button
            type="submit"
            disabled={emergencyStop || thinking || !manualInput.trim()}
            className="px-4 py-2.5 bg-[#C5A059] text-[#09090B] text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Send & Speak
          </button>
        </form>

        {error && (
          <div className="px-4 py-2.5 border border-red-500/40 bg-red-950/30 text-xs text-red-200">{error}</div>
        )}
      </div>

      {/* Audio & Locale Configuration */}
      <div className="lg:col-span-5 border border-[#23262E] bg-[#101114] p-6 space-y-5">
        <h3 className="text-sm font-semibold text-[#EAE7E0] border-b border-[#23262E] pb-3">Voice Profile & Hardware</h3>

        <dl className="space-y-2 text-xs">
          <div className="flex justify-between">
            <dt className="text-[#8C8E96]">Speech-to-Text API</dt>
            <dd className={sttSupported ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
              {sttSupported ? 'Available' : 'Unavailable'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-[#8C8E96]">Text-to-Speech API</dt>
            <dd className={ttsSupported ? 'text-emerald-400 font-mono' : 'text-amber-400 font-mono'}>
              {ttsSupported ? `Available (${voices.length} voices)` : 'Unavailable'}
            </dd>
          </div>
        </dl>

        <div className="space-y-4 pt-2 border-t border-[#23262E]">
          <label className="block space-y-1.5 text-xs">
            <span className="text-[#8C8E96]">Language / Dialect</span>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as 'en-IN' | 'en-US' | 'hi-IN')}
              className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
            >
              <option value="en-IN">English (India) · Hinglish friendly</option>
              <option value="en-US">English (US)</option>
              <option value="hi-IN">Hindi (hi-IN)</option>
            </select>
          </label>

          {voices.length > 0 && (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#8C8E96]">Output Voice</span>
              <select
                value={selectedVoiceURI}
                onChange={(e) => setSelectedVoiceURI(e.target.value)}
                className="w-full bg-[#09090B] border border-[#2A2E38] px-3 py-2 text-[#EAE7E0]"
              >
                {voices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="block space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8C8E96]">Speaking Rate</span>
              <span className="font-mono tabular-nums text-[#EAE7E0]">{rate.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.5}
              step={0.05}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value))}
              className="w-full accent-[#C5A059]"
            />
          </label>

          <label className="block space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-[#8C8E96]">Pitch Calibration</span>
              <span className="font-mono tabular-nums text-[#EAE7E0]">{pitch.toFixed(2)}</span>
            </div>
            <input
              type="range"
              min={0.7}
              max={1.3}
              step={0.02}
              value={pitch}
              onChange={(e) => setPitch(Number(e.target.value))}
              className="w-full accent-[#C5A059]"
            />
          </label>

          <button
            onClick={saveVoicePrefs}
            className="w-full py-2.5 border border-[#C5A059]/60 hover:bg-[#C5A059]/10 text-xs text-[#C5A059] font-medium transition-colors cursor-pointer"
          >
            Save Voice Profile
          </button>
        </div>
      </div>
    </div>
  );
}
