import { describe, expect, it, vi } from 'vitest';
import { loadAiConfig, ollamaProvider } from './provider.js';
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
