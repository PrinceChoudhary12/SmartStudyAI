import { setTimeout as delay } from 'node:timers/promises';
import { z } from 'zod';
import { hostedProvider } from './hosted.js';
export { ProviderPolicyError, ProviderQuotaError } from './hosted.js';

export type Message = { role: 'system' | 'user' | 'assistant'; content: string };
type Draft = { kind: 'quiz' | 'flashcards' | 'plan'; count: number; schema: object };
export type Generation = { text: string; inputTokens?: number; outputTokens?: number };
export type GenerateOptions = {
  messages: Message[];
  signal: AbortSignal;
  onText?: (text: string) => void;
  draft?: Draft;
};
export type ProviderHealth = 'ready' | 'unavailable' | 'unknown';

export interface Provider {
  mode: 'ollama' | 'test' | 'compatible';
  model: string;
  destination?: string;
  probe?(): Promise<ProviderHealth>;
  generate(options: GenerateOptions): Promise<Generation>;
}

const configSchema = z.object({
  AI_PROVIDER: z.enum(['disabled', 'ollama', 'test', 'compatible']).default('disabled'),
  AI_MODEL: z.enum(['qwen2.5:1.5b', 'qwen2.5:7b']).default('qwen2.5:1.5b'),
  AI_COMPATIBLE_BASE_URL: z
    .enum(['https://api.openai.com/v1', 'https://api.groq.com/openai/v1'])
    .optional(),
  AI_COMPATIBLE_MODEL: z
    .string()
    .regex(/^[a-zA-Z0-9_./:-]{1,100}$/)
    .optional(),
  AI_COMPATIBLE_KEY: z.string().min(10).optional(),
  AI_GROQ_OWNER_PILOT: z.enum(['yes', 'no']).default('no'),
  AI_GROQ_EVALUATION: z.enum(['yes', 'no']).default('no'),
  AI_MODERATION_KEY: z.string().min(10).optional(),
  AI_HOSTED_ACCOUNT_IDS: z
    .string()
    .max(4096)
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)).max(40)),
  AI_HOSTED_VERIFIED_ADULT_IDS: z
    .string()
    .max(4096)
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.string().regex(/^[A-Za-z0-9_-]{1,100}$/)).max(40)),
  AI_HOSTED_APPROVED: z.enum(['yes', 'no']).default('no'),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(60_000),
  AI_GLOBAL_DAILY_LIMIT: z.coerce.number().int().min(1).max(1000).default(100),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(30).default(10),
});

export function loadAiConfig(values: NodeJS.ProcessEnv) {
  const config = configSchema.parse(values);
  if (config.AI_PROVIDER === 'test' && values.NODE_ENV !== 'test')
    throw new Error('The fixture AI provider requires NODE_ENV=test.');
  if (
    config.AI_GROQ_EVALUATION === 'yes' &&
    (values.NODE_ENV === 'production' ||
      values.BIND_HOST === '0.0.0.0' ||
      !/^postgres(?:ql)?:\/\/[^/]*@(?:127\.0\.0\.1|localhost)(?::[0-9]+)?\/[A-Za-z0-9_-]+_test(?:\?|$)/.test(
        values.DATABASE_URL ?? '',
      ) ||
      config.AI_PROVIDER !== 'compatible' ||
      config.AI_COMPATIBLE_BASE_URL !== 'https://api.groq.com/openai/v1' ||
      config.AI_COMPATIBLE_MODEL !== 'qwen/qwen3.8-27b')
  ) {
    throw new Error(
      'Groq evaluation requires the pinned model, a loopback API and a dedicated loopback test database.',
    );
  }
  const ownerPilot = config.AI_GROQ_OWNER_PILOT === 'yes';
  if (
    ownerPilot &&
    (values.NODE_ENV !== 'production' ||
      (values.APP_ENV ?? values.NODE_ENV) !== 'production' ||
      values.DEPLOYMENT_MODE !== 'pilot' ||
      values.COMMUNITY_ENABLED !== 'false' ||
      config.AI_GROQ_EVALUATION !== 'no' ||
      config.AI_PROVIDER !== 'compatible' ||
      config.AI_COMPATIBLE_BASE_URL !== 'https://api.groq.com/openai/v1' ||
      config.AI_COMPATIBLE_MODEL !== 'openai/gpt-oss-120b' ||
      config.AI_HOSTED_ACCOUNT_IDS.length !== 1 ||
      config.AI_HOSTED_VERIFIED_ADULT_IDS.length !== 1 ||
      config.AI_HOSTED_ACCOUNT_IDS[0] !== config.AI_HOSTED_VERIFIED_ADULT_IDS[0])
  )
    throw new Error(
      'The Groq owner pilot requires the approved model and one verified adult account.',
    );
  if (
    config.AI_PROVIDER === 'compatible' &&
    (config.AI_HOSTED_APPROVED !== 'yes' ||
      (values.DEPLOYMENT_MODE === 'pilot' && !ownerPilot) ||
      config.AI_HOSTED_ACCOUNT_IDS.length === 0 ||
      (config.AI_GROQ_EVALUATION !== 'yes' && config.AI_HOSTED_VERIFIED_ADULT_IDS.length === 0) ||
      !config.AI_COMPATIBLE_BASE_URL ||
      !config.AI_COMPATIBLE_MODEL ||
      !config.AI_COMPATIBLE_KEY ||
      (config.AI_GROQ_EVALUATION !== 'yes' && !ownerPilot && !config.AI_MODERATION_KEY))
  )
    throw new Error(
      'Hosted AI requires explicit operator approval, an allowlisted provider, and moderation credentials.',
    );
  return config;
}
export const aiConfig = loadAiConfig(process.env);

const packet = z.object({
  message: z.object({ content: z.string() }).optional(),
  done: z.boolean(),
  done_reason: z.string().optional(),
  prompt_eval_count: z.number().int().nonnegative().optional(),
  eval_count: z.number().int().nonnegative().optional(),
});

export function ollamaProvider(model: string, client: typeof fetch = fetch): Provider {
  let probeCache: { until: number; pending: Promise<ProviderHealth> } | undefined;
  async function probe(): Promise<ProviderHealth> {
    try {
      const response = await client('http://127.0.0.1:11434/api/tags', {
        redirect: 'error',
        signal: AbortSignal.timeout(1200),
      });
      if (!response.ok) {
        await response.body?.cancel();
        return 'unavailable';
      }
      const tags = (await response.json()) as { models?: { name?: string }[] };
      return tags.models?.some((item) => item.name === model) ? 'ready' : 'unavailable';
    } catch {
      return 'unavailable';
    }
  }
  return {
    mode: 'ollama',
    model,
    probe() {
      if (!probeCache || probeCache.until < Date.now())
        probeCache = { until: Date.now() + 30_000, pending: probe() };
      return probeCache.pending;
    },
    async generate({ messages, signal, onText, draft }) {
      const fetchChat = () =>
        client('http://127.0.0.1:11434/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          redirect: 'error',
          signal,
          body: JSON.stringify({
            model,
            messages,
            stream: true,
            ...(draft ? { format: draft.schema } : {}),
            options: {
              num_ctx: 8192,
              num_predict: draft ? 2500 : 1000,
              temperature: draft ? 0.1 : 0.2,
            },
            keep_alive: '2m',
          }),
        });
      let response = await fetchChat();
      if (response.status === 502 || response.status === 503) {
        await response.body?.cancel();
        await delay(150, undefined, { signal });
        response = await fetchChat();
      }
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new Error('Local model unavailable');
      }
      let text = '';
      let pending = '';
      let complete: z.infer<typeof packet> | undefined;
      const decoder = new TextDecoder();
      const handleLine = (line: string) => {
        if (!line.trim()) return;
        if (complete) throw new Error('Unexpected provider output');
        const parsed = packet.parse(JSON.parse(line));
        const content = parsed.message?.content ?? '';
        if (text.length + content.length > 20_000) throw new Error('Output limit reached');
        text += content;
        if (content) onText?.(content);
        if (parsed.done) complete = parsed;
      };
      const reader = response.body.getReader();
      try {
        for (;;) {
          const chunk = await reader.read();
          if (chunk.done) break;
          pending += decoder.decode(chunk.value, { stream: true });
          if (pending.length > 65_536) throw new Error('Provider packet too large');
          const lines = pending.split('\n');
          pending = lines.pop() ?? '';
          for (const line of lines) handleLine(line);
        }
        handleLine(pending + decoder.decode());
      } finally {
        await reader.cancel().catch(() => undefined);
        reader.releaseLock();
      }
      if (!complete || complete.done_reason === 'length' || !text.trim())
        throw new Error('Incomplete provider output');
      return {
        text: text.trim(),
        inputTokens: complete.prompt_eval_count,
        outputTokens: complete.eval_count,
      };
    },
  };
}

export function fixtureProvider(): Provider {
  if (process.env.NODE_ENV !== 'test') throw new Error('Test fixture unavailable.');
  return {
    mode: 'test',
    probe: async () => 'ready',
    model: 'test-fixture',
    async generate({ signal, onText, draft }) {
      signal.throwIfAborted();
      if (!draft) {
        const text = 'Test fixture response. A fraction describes equal parts of a whole.';
        onText?.(text);
        return { text, inputTokens: 8, outputTokens: 12 };
      }
      const items = Array.from({ length: draft.count }, (_, index) => {
        if (draft.kind === 'quiz')
          return {
            question: `Fixture question ${index + 1}?`,
            options: ['One', 'Two', 'Three'],
            correctIndex: 0,
            explanation: 'Fixture explanation.',
          };
        if (draft.kind === 'flashcards')
          return { front: `Fixture card ${index + 1}`, back: 'Fixture answer' };
        return {
          title: `Fixture task ${index + 1}`,
          description: 'Practice example',
          durationMinutes: 25,
        };
      });
      return {
        text: JSON.stringify({ title: 'Test fixture preview', items }),
        inputTokens: 10,
        outputTokens: 40,
      };
    },
  };
}

const configuredProvider: Provider | null =
  aiConfig.AI_PROVIDER === 'ollama'
    ? ollamaProvider(aiConfig.AI_MODEL)
    : aiConfig.AI_PROVIDER === 'test'
      ? fixtureProvider()
      : aiConfig.AI_PROVIDER === 'compatible'
        ? hostedProvider({
            base: aiConfig.AI_COMPATIBLE_BASE_URL!,
            model: aiConfig.AI_COMPATIBLE_MODEL!,
            key: aiConfig.AI_COMPATIBLE_KEY!,
            moderationKey: aiConfig.AI_MODERATION_KEY,
            groqFree:
              aiConfig.AI_GROQ_EVALUATION === 'yes' || aiConfig.AI_GROQ_OWNER_PILOT === 'yes',
          })
        : null;

export function getAiProvider() {
  return configuredProvider;
}
