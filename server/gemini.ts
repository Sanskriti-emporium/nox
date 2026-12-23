import { GoogleGenAI } from '@google/genai';
import type { ResearchSource } from '../src/types/machina.ts';

const ALLOWED_MODELS = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5);
}

let cachedClient: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    throw new Error('GEMINI_API_KEY is not configured in server environment secrets.');
  }
  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

export interface GeminiCallResult {
  text: string;
  model: string;
  latencyMs: number;
  estimatedTokens: number;
  usedFallback: boolean;
  sources: ResearchSource[];
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

function normalizeModel(requested?: string): string {
  if (requested && ALLOWED_MODELS.has(requested)) return requested;
  return 'gemini-helium';
}

export async function runGeminiInteraction(options: {
  input: string;
  systemInstruction?: string;
  model?: string;
  fallbackModel?: string;
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high';
  useSearch?: boolean;
  timeoutMs?: number;
  retries?: number;
}): Promise<GeminiCallResult> {
  const ai = getClient();
  const primary = normalizeModel(options.model);
  const fallback = normalizeModel(options.fallbackModel || 'gemini-3.5-flash-lite');
  const maxRetries = Math.min(Math.max(options.retries ?? 1, 0), 3);
  const timeoutMs = Math.min(Math.max(options.timeoutMs ?? 45000, 5000), 90000);

  const attemptModel = async (modelId: string, usedFallback: boolean): Promise<GeminiCallResult> => {
    const start = Date.now();
    const requestPayload: Record<string, unknown> = {
      model: modelId,
      input: options.input,
      store: false,
      stream: false,
    };
    if (options.systemInstruction) {
      requestPayload.system_instruction = options.systemInstruction;
    }
    if (options.useSearch) {
      requestPayload.tools = [{ type: 'google_search' }];
    }
    if (options.thinkingLevel) {
      if (modelId === 'gemini-helium' || options.thinkingLevel !== 'minimal') {
        requestPayload.generation_config = { thinking_level: options.thinkingLevel };
      }
    }

    const interactionPromise = ai.interactions.create(
      requestPayload as unknown as Parameters<typeof ai.interactions.create>[0] & { stream?: false }
    );
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`Provider timeout after ${timeoutMs}ms`)), timeoutMs)
    );
    const rawInteraction = await Promise.race([interactionPromise, timeoutPromise]);
    const interaction = rawInteraction as {
      output_text?: string;
      steps?: Array<{
        type?: string;
        content?: Array<{
          type?: string;
          annotations?: Array<{ type?: string; url?: string; title?: string }>;
        }>;
      }>;
    };

    const text = (interaction.output_text ?? '').trim();
    const latencyMs = Date.now() - start;

    const sources: ResearchSource[] = [];
    const seenUrls = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                sources.push({
                  url: ann.url,
                  title: ann.title || ann.url,
                });
              }
            }
          }
        }
      }
    }

    const estimatedTokens = Math.max(
      1,
      Math.ceil(((options.systemInstruction?.length ?? 0) + options.input.length + text.length) / 4)
    );

    return {
      text: text || 'No text output was returned by the model.',
      model: modelId,
      latencyMs,
      estimatedTokens,
      usedFallback,
      sources,
    };
  };

  let lastError: unknown;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      return await attemptModel(primary, false);
    } catch (err) {
      lastError = err;
      if (i < maxRetries) {
        await sleep(400 * Math.pow(2, i));
      }
    }
  }

  if (fallback !== primary) {
    try {
      return await attemptModel(fallback, true);
    } catch (fallbackErr) {
      lastError = fallbackErr;
    }
  }

  const message = lastError instanceof Error ? lastError.message : 'Unknown Gemini API error';
  throw new Error(message);
}

export async function checkGeminiHealth(modelId = 'gemini-helium'): Promise<{ ok: boolean; latencyMs: number; message: string }> {
  if (!isGeminiConfigured()) {
    return {
      ok: false,
      latencyMs: 0,
      message: 'GEMINI_API_KEY is not configured in server secrets.',
    };
  }
  const start = Date.now();
  try {
    const res = await runGeminiInteraction({
      model: modelId,
      input: 'Reply with the single word: OPERATIONAL',
      thinkingLevel: modelId === 'gemini-helium' ? 'minimal' : undefined,
      timeoutMs: 20000,
      retries: 0,
    });
    return {
      ok: true,
      latencyMs: Date.now() - start,
      message: `Healthy (${res.text.slice(0, 40)})`,
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      message: err instanceof Error ? err.message : 'Health check failed.',
    };
  }
}
