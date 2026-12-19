import { expect, it } from 'vitest';
import { resolveHostedQuiz, validateDraft } from './drafts.js';
import { conversationProse } from './hosted.js';

const question = 'What is the simplest form of 18/24?';
const options = ['3/4', '2/3', '9/12'];
const generated = (correctAnswer: string, explained: string) => ({
  title: 'Fractions',
  items: [
    { question, options, correctAnswer, explanation: `Reduce the fraction.\nAnswer: ${explained}` },
  ],
});

it('derives the option index from text and rejects mismatched explanations and math', () => {
  expect(resolveHostedQuiz(generated('3/4', '2/3'))).toBeNull();
  expect(resolveHostedQuiz(generated('1/2', '1/2'))).toBeNull();
  expect(validateDraft('quiz', resolveHostedQuiz(generated('2/3', '2/3')), 1)).toBeNull();
  expect(validateDraft('quiz', resolveHostedQuiz(generated('9/12', '9/12')), 1)).toBeNull();
  expect(
    validateDraft('quiz', resolveHostedQuiz(generated('3/4', '3/4')), 1)?.items[0],
  ).toMatchObject({ correctIndex: 0 });
});

it('accepts a matching final inline answer from the hosted model', () => {
  const payload = generated('3/4', '3/4');
  payload.items[0].explanation = 'Divide both terms by six. Answer: 3/4';
  expect(validateDraft('quiz', resolveHostedQuiz(payload), 1)?.items[0]).toMatchObject({
    correctIndex: 0,
  });
  payload.items[0].explanation = 'Divide both terms by six. Answer: 2/3';
  expect(resolveHostedQuiz(payload)).toBeNull();
});

it('checks supported integer arithmetic while preserving other subjects for review', () => {
  const payload = (question: string) => ({
    title: 'Practice',
    items: [
      { question, options: ['56', '54'], explanation: 'Work out the result.', correctIndex: 1 },
    ],
  });
  expect(validateDraft('quiz', payload('What is 7 × 8?'), 1)).toBeNull();
  expect(validateDraft('quiz', payload('Which is an example of an even integer?'), 1)).toBeTruthy();
});

it('unwraps simple chat envelopes while preserving requested JSON and code', () => {
  const wrapped = '```json\n{"answer":"ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ"}\n```';
  expect(conversationProse(wrapped, 'Say hello in Punjabi')).toBe('ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ');
  expect(conversationProse(wrapped, 'Return JSON')).toBe(wrapped);
  const code = '```python\nprint("hello")\n```';
  expect(conversationProse(code, 'Show Python')).toBe(code);
});
