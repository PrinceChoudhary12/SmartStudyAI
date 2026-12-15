import { z } from 'zod';
import type { Provider, ProviderHealth } from './provider.js';

export class ProviderPolicyError extends Error {
  readonly status = 422;
}

const classification = z.object({ results: z.array(z.object({ flagged: z.boolean() })).length(1) });
const completion = z.object({
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullable().optional() }),
        finish_reason: z.string().nullable(),
      }),
    )
    .max(1),
});

export function hostedProvider(
  config: { base: string; model: string; key: string; moderationKey: string },
  client: typeof fetch = fetch,
): Provider {
  async function check(input: string, signal: AbortSignal) {
    const response = await client('https://api.openai.com/v1/moderations', {
      method: 'POST',
      redirect: 'error',
      signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.moderationKey}`,
      },
      body: JSON.stringify({ model: 'omni-moderation-latest', input }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error('Safety service unavailable');
    }
    if (classification.parse(await response.json()).results[0].flagged)
      throw new ProviderPolicyError(
        'The safety check blocked this request or response. Try a safer phrasing.',
      );
  }
  let lastHealth: { state: ProviderHealth; expires: number } | undefined;
  function record(state: ProviderHealth) {
    lastHealth = { state, expires: Date.now() + 120_000 };
  }
  return {
    mode: 'compatible',
    destination: config.base.includes('groq.com')
      ? 'Groq inference and OpenAI moderation'
      : 'OpenAI inference and moderation',
    probe: async () =>
      lastHealth && lastHealth.expires > Date.now() ? lastHealth.state : 'unknown',
    model: config.model,
    async generate(options) {
      const { messages, signal, draft, onText } = options;
      try {
        const input = messages
          .filter(({ role }) => role !== 'system')
          .map(({ content }) => content)
          .join('\n');
        if (
          /(?:-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-|ghp_|github_pat_)[A-Za-z0-9_-]{20,})/.test(
            input,
          )
        )
          throw new ProviderPolicyError(
            'Remove credentials and private keys before using the hosted assistant.',
          );
        await check(input, signal);
        const response = await client(`${config.base}/chat/completions`, {
          method: 'POST',
          redirect: 'error',
          signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.key}` },
          body: JSON.stringify({
            model: config.model,
            messages,
            stream: true,
            max_tokens: draft ? 2500 : 1000,
            ...(draft && {
              response_format: { type: 'json_object' },
              messages: [
                ...messages,
                {
                  role: 'user',
                  content: `Return a JSON object using this schema: ${JSON.stringify(draft.schema)}`,
                },
              ],
            }),
          }),
        });
        if (!response.ok || !response.body) {
          await response.body?.cancel();
          throw new Error('Hosted model unavailable');
        }
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let text = '';
        let finished = false;
        let ended = false;
        const readLine = (line: string) => {
          if (!line.startsWith('data:')) return;
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            ended = true;
            return;
          }
          if (ended) throw new Error('Unexpected hosted response data');
          for (const choice of completion.parse(JSON.parse(data)).choices) {
            if (choice.finish_reason && choice.finish_reason !== 'stop')
              throw new Error('Hosted response incomplete');
            if (choice.finish_reason === 'stop') finished = true;
            text += choice.delta.content ?? '';
            if (text.length > 20_000) throw new Error('Hosted response too large');
          }
        };
        try {
          while (!ended) {
            const chunk = await reader.read();
            if (chunk.done) break;
            buffer += decoder.decode(chunk.value, { stream: true });
            if (buffer.length > 65_536) throw new Error('Hosted response packet too large');
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';
            for (const line of lines) readLine(line);
          }
          if (!ended) readLine(buffer + decoder.decode());
        } finally {
          await reader.cancel().catch(() => undefined);
          reader.releaseLock();
        }
        if (!finished || !ended || !text.trim()) throw new Error('Hosted response incomplete');
        await check(text, signal);
        // Hold hosted output until classification succeeds.
        onText?.(text.trim());
        record('ready');
        return { text: text.trim() };
      } catch (error) {
        if (!(error instanceof ProviderPolicyError) && !signal.aborted) record('unavailable');
        throw error;
      }
    },
  };
}
