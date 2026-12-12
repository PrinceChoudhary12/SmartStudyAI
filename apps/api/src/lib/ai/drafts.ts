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

export function draftShape(kind: z.infer<typeof kinds>, count: number, availableMinutes: number) {
  const plan = planItem.omit({ startsAt: true }).extend({
    durationMinutes: z
      .number()
      .int()
      .min(5)
      .max(Math.min(120, Math.floor(availableMinutes / count))),
  });
  const item = kind === 'plan' ? plan : kind === 'quiz' ? quizItem : cardItem;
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
        (item) => item.correctIndex >= item.options.length || !unique(item.options),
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
