import { describe, expect, it, vi } from 'vitest';
import { loadAiConfig, ollamaProvider } from './provider.js';
import { hostedProvider } from './hosted.js';
import { scheduleDraft, validateDraft } from './drafts.js';

const signal = () => new AbortController().signal;
const messages = [{ role: 'user' as const, content: 'Explain fractions' }];

describe('assistant provider', () => {
  it('defaults to disabled and rejects fixture mode outside tests or remote model names', () => {
    expect(loadAiConfig({}).AI_PROVIDER).toBe('disabled');
    expect(() => loadAiConfig({ NODE_ENV: 'production', AI_PROVIDER: 'test' })).toThrow();
    expect(() => loadAiConfig({ AI_PROVIDER: 'ollama', AI_MODEL: 'qwen:cloud' })).toThrow();
  });

  it('streams text, accounts for reported tokens, and pins the outbound destination', async () => {
    const client = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          '{"message":{"content":"One "},"done":false}\n' +
            '{"message":{"content":"half"},"done":true,"eval_count":2,"prompt_eval_count":4}\n',
        ),
      );
    const collect = vi.fn();
    const result = await ollamaProvider('qwen2.5:1.5b', client).generate({
      messages,
      signal: signal(),
      onText: collect,
    });
    expect(result).toEqual({ text: 'One half', inputTokens: 4, outputTokens: 2 });
    expect(collect.mock.calls).toEqual([['One '], ['half']]);
    expect(client).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/api/chat',
      expect.objectContaining({ redirect: 'error' }),
    );
  });

  it.each([
    [503, '{"error":"model offline"}'],
    [200, '{"message":{"content":"unfinished"},"done":false}\n'],
    [200, '{"message":{"content":"truncated"},"done":true,"done_reason":"length"}\n'],
    [200, 'not structured output\n'],
  ])('rejects unavailable or malformed provider results (%s)', async (status, body) => {
    const client = vi.fn<typeof fetch>().mockResolvedValue(new Response(body, { status }));
    await expect(
      ollamaProvider('qwen2.5:1.5b', client).generate({ messages, signal: signal() }),
    ).rejects.toThrow();
  });

  it('retries one pre-stream local 503 and caches model probes', async () => {
    const client = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({}, { status: 503 }))
      .mockResolvedValueOnce(new Response('{"message":{"content":"Ready"},"done":true}\n'))
      .mockResolvedValueOnce(Response.json({ models: [{ name: 'qwen2.5:7b' }] }));
    const local = ollamaProvider('qwen2.5:7b', client);
    await expect(local.generate({ messages, signal: signal() })).resolves.toMatchObject({
      text: 'Ready',
    });
    await expect(Promise.all([local.probe?.(), local.probe?.()])).resolves.toEqual([
      'ready',
      'ready',
    ]);
    expect(client).toHaveBeenCalledTimes(3);
  });

  it('forwards cancellation and timeout to the provider', async () => {
    const client = vi.fn<typeof fetch>().mockImplementation(async (_, options) => {
      expect(options?.signal?.aborted).toBe(true);
      options?.signal?.throwIfAborted();
      throw new Error('Unexpected request');
    });
    const timedOut = AbortSignal.abort(new DOMException('Timeout', 'TimeoutError'));
    const canceled = AbortSignal.abort(new DOMException('Stopped', 'AbortError'));
    const local = ollamaProvider('qwen2.5:1.5b', client);
    await expect(local.generate({ messages, signal: timedOut })).rejects.toMatchObject({
      name: 'TimeoutError',
    });
    await expect(local.generate({ messages, signal: canceled })).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
});

describe('assistant draft validation', () => {
  const quiz = {
    question: 'What is 1 + 1?',
    options: ['Two', 'Three'],
    correctIndex: 0,
    explanation: 'One plus one equals two.',
  };
  it('rejects invalid answers and normalized duplicates', () => {
    expect(validateDraft('quiz', { title: 'Math', items: [quiz] }, 1)).not.toBeNull();
    expect(
      validateDraft('quiz', { title: 'Math', items: [{ ...quiz, correctIndex: 2 }] }, 1),
    ).toBeNull();
    expect(
      validateDraft('quiz', { title: 'Math', items: [{ ...quiz, options: ['Two', 'TWO'] }] }, 1),
    ).toBeNull();
    expect(
      validateDraft(
        'flashcards',
        {
          title: 'Math',
          items: [
            { front: 'Decimal', back: 'A number' },
            { front: 'decimal', back: 'Another' },
          ],
        },
        2,
      ),
    ).toBeNull();
  });

  it('assigns UTC sessions deterministically and skips conflicting deadlines', () => {
    const first = new Date('2026-12-13T10:00:00.000Z');
    const blocked = new Date('2026-12-13T10:10:00.000Z');
    const draft = scheduleDraft(
      {
        title: 'Math',
        items: [{ title: 'Practice', description: 'Fractions', durationMinutes: 20 }],
      },
      first,
      [blocked],
    );
    expect(draft?.items[0].startsAt).toBe('2026-12-14T10:00:00.000Z');
  });

  it('rejects past dates, overlaps, and plans over the permitted time', () => {
    const now = new Date('2026-12-12T10:00:00.000Z');
    const row = {
      title: 'Practise',
      description: 'Fractions',
      startsAt: '2026-12-13T10:00:00.000Z',
      durationMinutes: 30,
    };
    expect(validateDraft('plan', { title: 'Math', items: [row] }, 2, now, 30)).not.toBeNull();
    expect(validateDraft('plan', { title: 'Math', items: [row, row] }, 2, now)).toBeNull();
    expect(validateDraft('plan', { title: 'Math', items: [row] }, 2, now, 20)).toBeNull();
    expect(
      validateDraft(
        'plan',
        { title: 'Math', items: [{ ...row, startsAt: '2026-12-11T10:00:00.000Z' }] },
        2,
        now,
      ),
    ).toBeNull();
  });
});

describe('hosted assistant safety', () => {
  const config = {
    base: 'https://api.groq.com/openai/v1',
    model: 'fixture-model',
    key: 'test-inference-key',
    moderationKey: 'test-moderation-key',
  };
  const allowed = () => Response.json({ results: [{ flagged: false }] });
  const flagged = () => Response.json({ results: [{ flagged: true }] });
  const result = () =>
    new Response(
      'data: {"choices":[{"delta":{"content":"One half"},"finish_reason":null}]}\n\n' +
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n' +
        'data: [DONE]\n\n',
    );

  it('requires explicit hosted approval and rejects hosting in pilot mode', () => {
    const env = {
      AI_PROVIDER: 'compatible',
      AI_COMPATIBLE_BASE_URL: config.base,
      AI_COMPATIBLE_MODEL: config.model,
      AI_COMPATIBLE_KEY: config.key,
      AI_MODERATION_KEY: config.moderationKey,
      AI_HOSTED_ACCOUNT_IDS: 'fixture-adult-account',
      AI_HOSTED_VERIFIED_ADULT_IDS: 'fixture-adult-account',
    };
    expect(() => loadAiConfig(env)).toThrow();
    expect(() =>
      loadAiConfig({ ...env, AI_HOSTED_APPROVED: 'yes', DEPLOYMENT_MODE: 'pilot' }),
    ).toThrow();
    expect(loadAiConfig({ ...env, AI_HOSTED_APPROVED: 'yes' }).AI_PROVIDER).toBe('compatible');
  });

  it('requires one allowlisted owner account in an explicitly approved production pilot', () => {
    const env = {
      NODE_ENV: 'production',
      DEPLOYMENT_MODE: 'pilot',
      COMMUNITY_ENABLED: 'false',
      AI_PROVIDER: 'compatible',
      AI_GROQ_OWNER_PILOT: 'yes',
      AI_HOSTED_APPROVED: 'yes',
      AI_COMPATIBLE_BASE_URL: 'https://api.groq.com/openai/v1',
      AI_COMPATIBLE_MODEL: 'openai/gpt-oss-120b',
      AI_COMPATIBLE_KEY: 'test-inference-key',
      AI_HOSTED_ACCOUNT_IDS: 'owner',
    };
    expect(loadAiConfig(env).AI_GROQ_OWNER_PILOT).toBe('yes');
    for (const invalid of [
      { NODE_ENV: 'test' },
      { AI_GROQ_OWNER_PILOT: 'no' },
      { AI_GROQ_EVALUATION: 'yes' },
      { AI_HOSTED_APPROVED: 'no' },
      { COMMUNITY_ENABLED: 'true' },
      { AI_HOSTED_ACCOUNT_IDS: 'owner,other' },
      { AI_HOSTED_VERIFIED_ADULT_IDS: 'other' },
      { AI_HOSTED_ACCOUNT_IDS: '' },
      { AI_COMPATIBLE_MODEL: 'openai/gpt-oss-20b' },
    ]) {
      expect(() => loadAiConfig({ ...env, ...invalid })).toThrow();
    }
  });

  it('moderates the request and the verified reply, including withholding a flagged reply', async () => {
    const verdict = (flagged: boolean) =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ flagged }) } }],
      });
    for (const blocked of [false, true]) {
      const client = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(verdict(false))
        .mockResolvedValueOnce(verdict(blocked));
      const onText = vi.fn();
      const answer = hostedProvider({ ...config, groqFree: true }, client).generate({
        messages,
        signal: signal(),
        onText,
        verifiedReply: '7 × 8 = **56**.',
      });
      if (blocked) {
        await expect(answer).rejects.toThrow('The safety check blocked');
        expect(onText).not.toHaveBeenCalled();
      } else {
        await expect(answer).resolves.toMatchObject({ text: '7 × 8 = **56**.' });
        expect(onText).toHaveBeenCalledOnce();
      }
      expect(client).toHaveBeenCalledTimes(2);
      expect(
        client.mock.calls.every(([, init]) =>
          String(init?.body).includes('openai/gpt-oss-safeguard-20b'),
        ),
      ).toBe(true);
    }
  });

  it('discards truncated inference and exposes only the moderated replacement after one retry', async () => {
    const verdict = () =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: '{"flagged":false}' } }],
      });
    const truncated = () =>
      new Response(
        'data: {"choices":[{"delta":{"content":"discard this"},"finish_reason":"length"}]}\n\n' +
          'data: [DONE]\n\n',
      );
    for (const recover of [true, false]) {
      const client = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(verdict())
        .mockResolvedValueOnce(truncated())
        .mockResolvedValueOnce(recover ? result() : truncated());
      if (recover) client.mockResolvedValueOnce(verdict());
      const onText = vi.fn();
      const provider = hostedProvider(
        { ...config, model: 'openai/gpt-oss-120b', groqFree: true },
        client,
      );
      const outcome = provider.generate({ messages, signal: signal(), onText, detailed: true });
      if (recover) {
        await expect(outcome).resolves.toEqual({ text: 'One half' });
        expect(onText).toHaveBeenCalledExactlyOnceWith('One half');
        expect(client).toHaveBeenCalledTimes(4);
      } else {
        await expect(outcome).rejects.toThrow('reached its answer limit');
        expect(onText).not.toHaveBeenCalled();
        expect(await provider.probe?.()).toBe('unknown');
        expect(client).toHaveBeenCalledTimes(3);
      }
      expect(JSON.parse(String(client.mock.calls[1][1]?.body)).max_completion_tokens).toBe(1350);
      expect(JSON.parse(String(client.mock.calls[2][1]?.body)).max_completion_tokens).toBe(1550);
    }
  });

  it('uses Groq for both moderation checks and rejects malformed verdicts', async () => {
    const verdict = (content: string) =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content } }],
      });
    const client = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(verdict('{"flagged":false}'))
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(verdict('{"flagged":"false"}'))
      .mockResolvedValueOnce(verdict('{"flagged":"false"}'));
    const onText = vi.fn();
    await expect(
      hostedProvider({ ...config, groqFree: true }, client).generate({
        messages,
        signal: signal(),
        onText,
      }),
    ).rejects.toThrow();
    expect(onText).not.toHaveBeenCalled();
    expect(
      client.mock.calls.map(([url, init]) => [url, JSON.parse(String(init?.body)).model]),
    ).toEqual([
      [`${config.base}/chat/completions`, 'openai/gpt-oss-safeguard-20b'],
      [`${config.base}/chat/completions`, config.model],
      [`${config.base}/chat/completions`, 'openai/gpt-oss-safeguard-20b'],
      [`${config.base}/chat/completions`, 'openai/gpt-oss-safeguard-20b'],
    ]);
  });

  it('recovers one malformed safety verdict and does not retry a quota rejection', async () => {
    const valid = () =>
      Response.json({
        choices: [{ finish_reason: 'stop', message: { content: '{"flagged":false}' } }],
      });
    const transport = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ error: { code: 'json_validate_failed' } }, { status: 400 }),
      )
      .mockResolvedValueOnce(valid())
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(valid());
    await expect(
      hostedProvider({ ...config, groqFree: true }, transport).generate({
        messages,
        signal: signal(),
      }),
    ).resolves.toMatchObject({ text: 'One half' });
    const limited = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 429 }));
    await expect(
      hostedProvider({ ...config, groqFree: true }, limited).generate({
        messages,
        signal: signal(),
      }),
    ).rejects.toMatchObject({ status: 429 });
    expect(limited).toHaveBeenCalledTimes(1);
  });

  it('checks untrusted user input before inference and withholds flagged output', async () => {
    const denied = vi.fn<typeof fetch>().mockResolvedValueOnce(flagged());
    await expect(
      hostedProvider(config, denied).generate({ messages, signal: signal() }),
    ).rejects.toMatchObject({ status: 422 });
    expect(denied).toHaveBeenCalledTimes(1);
    const output = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(allowed())
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(flagged());
    const onText = vi.fn();
    await expect(
      hostedProvider(config, output).generate({ messages, signal: signal(), onText }),
    ).rejects.toMatchObject({ status: 422 });
    expect(onText).not.toHaveBeenCalled();
  });

  it('emits compatible assistant output only after both moderation checks', async () => {
    const client = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(allowed())
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(allowed());
    const onText = vi.fn();
    await expect(
      hostedProvider(config, client).generate({ messages, signal: signal(), onText }),
    ).resolves.toEqual({ text: 'One half' });
    expect(onText).toHaveBeenCalledExactlyOnceWith('One half');
    expect(client).toHaveBeenNthCalledWith(
      2,
      `${config.base}/chat/completions`,
      expect.objectContaining({ redirect: 'error' }),
    );
  });
});
