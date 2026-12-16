import { z } from 'zod';

export const kinds = z.enum(['quiz', 'flashcards', 'plan']);
const text = (max: number) => z.string().trim().min(1).max(max);
const title = text(100);
const quizItem = z
  .object({
    question: text(500),
    options: z.array(text(180)).min(2).max(4),
    correctIndex: z.number().int().min(0).max(3),
    explanation: text(600),
  })
  .strict();
const generatedHostedQuizItem = quizItem
  .omit({ correctIndex: true })
  .extend({
    correctAnswer: text(180),
  })
  .strict();
const generatedHostedQuiz = z
  .object({ title, items: z.array(generatedHostedQuizItem).min(1).max(8) })
  .strict();
const cardItem = z.object({ front: text(500), back: text(1200) }).strict();
const planItem = z
  .object({
    title,
    description: text(600),
    startsAt: z.iso.datetime(),
    durationMinutes: z.number().int().min(5).max(120),
  })
  .strict();
const schemas = {
  quiz: z.object({ title, items: z.array(quizItem).min(1).max(8) }).strict(),
  flashcards: z.object({ title, items: z.array(cardItem).min(1).max(8) }).strict(),
  plan: z.object({ title, items: z.array(planItem).min(1).max(8) }).strict(),
};

const generatedPlan = z
  .object({
    title,
    items: z
      .array(planItem.omit({ startsAt: true }))
      .min(1)
      .max(8),
  })
  .strict();

export function draftShape(
  kind: z.infer<typeof kinds>,
  count: number,
  availableMinutes: number,
  hostedQuiz = false,
) {
  const plan = planItem.omit({ startsAt: true }).extend({
    durationMinutes: z
      .number()
      .int()
      .min(5)
      .max(Math.min(120, Math.floor(availableMinutes / count))),
  });
  const item =
    kind === 'plan'
      ? plan
      : kind === 'quiz'
        ? hostedQuiz
          ? generatedHostedQuizItem
          : quizItem
        : cardItem;
  return z.toJSONSchema(z.object({ title, items: z.array(item).length(count) }).strict(), {
    target: 'draft-7',
  });
}

export function scheduleDraft(raw: unknown, first: Date, deadlines: Date[]) {
  const result = generatedPlan.safeParse(raw);
  if (!result.success) return null;
  const times = deadlines.map((date) => date.getTime());
  let next = first.getTime();
  const items = result.data.items.map((item) => {
    const duration = item.durationMinutes * 60_000;
    // Use the next daily slot when a deadline falls within the proposed session.
    while (times.some((time) => time >= next && time < next + duration)) next += 86_400_000;
    const startsAt = new Date(next).toISOString();
    next += 86_400_000;
    return { ...item, startsAt };
  });
  return { title: result.data.title, items };
}
const normalized = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
const unique = (values: string[]) => new Set(values.map(normalized)).size === values.length;

const statedQuizAnswer = (explanation: string) =>
  explanation.match(/(?:^|\n|[.!?]\s+)Answer:[ \t]*([^\n]+)$/i)?.[1]?.trim();

export function resolveHostedQuiz(input: unknown) {
  const parsed = generatedHostedQuiz.safeParse(input);
  if (!parsed.success) return null;
  const items = parsed.data.items.map(({ correctAnswer, ...item }) => {
    const correctIndex = item.options.findIndex(
      (option) => normalized(option) === normalized(correctAnswer),
    );
    const stated = statedQuizAnswer(item.explanation);
    return correctIndex >= 0 && stated && normalized(stated) === normalized(correctAnswer)
      ? { ...item, correctIndex }
      : null;
  });
  return items.every((item) => item !== null) ? { title: parsed.data.title, items } : null;
}

function checkQuizCalculation(question: string, selected: string) {
  const arithmetic = question.match(
    /^(?:what is |calculate |evaluate )?(-?\d{1,6})\s*([+−×÷*/-])\s*(-?\d{1,6})[?.]?$/i,
  );
  if (arithmetic) {
    const [, lhs, operator, rhs] = arithmetic;
    const a = Number(lhs);
    const b = Number(rhs);
    const expected =
      operator === '+'
        ? a + b
        : operator === '-' || operator === '−'
          ? a - b
          : operator === '*' || operator === '×'
            ? a * b
            : b === 0
              ? Number.NaN
              : a / b;
    // Fractions and rounded or non-terminating decimals require human review.
    if (Number.isInteger(expected) && /^[-+]?\d+(?:\.0+)?$/.test(selected))
      return Number(selected) === expected;
  }
  if (!/\b(simplify|simplest form|lowest terms|reduce)\b/i.test(question)) return true;
  const fractions = [...question.matchAll(/\b(\d{1,6})\s*\/\s*(\d{1,6})\b/g)];
  const result = selected.match(/^(\d{1,6})\s*\/\s*(\d{1,6})$/);
  if (fractions.length !== 1 || !result) return true;
  const [, n, d] = fractions[0].map(Number);
  const [, x, y] = result.map(Number);
  if (!d || !y || n * y !== d * x) return false;
  let a = x,
    b = y;
  while (b) [a, b] = [b, a % b];
  return a === 1;
}

export function validateDraft(
  kind: z.infer<typeof kinds>,
  input: unknown,
  max: number,
  now = new Date(),
  availableMinutes = 960,
) {
  if (kind === 'quiz') {
    const result = schemas.quiz.safeParse(input);
    if (
      !result.success ||
      result.data.items.length > max ||
      !unique(result.data.items.map((item) => item.question)) ||
      result.data.items.some(
        (item) =>
          item.correctIndex >= item.options.length ||
          !unique(item.options) ||
          !checkQuizCalculation(item.question, item.options[item.correctIndex]),
      )
    )
      return null;
    return { kind, ...result.data };
  }
  if (kind === 'flashcards') {
    const result = schemas.flashcards.safeParse(input);
    if (
      !result.success ||
      result.data.items.length > max ||
      !unique(result.data.items.map((item) => item.front))
    )
      return null;
    return { kind, ...result.data };
  }
  const result = schemas.plan.safeParse(input);
  if (
    !result.success ||
    result.data.items.length > max ||
    result.data.items.reduce((total, item) => total + item.durationMinutes, 0) > availableMinutes
  )
    return null;
  const items = result.data.items.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const horizon = now.getTime() + 90 * 86_400_000;
  if (
    items.some((item, index) => {
      const start = Date.parse(item.startsAt);
      const previous = items[index - 1];
      return (
        start < now.getTime() ||
        start + item.durationMinutes * 60_000 > horizon ||
        (previous &&
          Date.parse(previous.startsAt) + previous.durationMinutes * 60_000 + 5 * 60_000 > start)
      );
    })
  )
    return null;
  return { kind, title: result.data.title, items };
}
