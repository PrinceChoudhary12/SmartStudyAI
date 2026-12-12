export const dayMs = 86_400_000;

export function utcDay(date: Date) {
  return new Date(Math.floor(date.getTime() / dayMs) * dayMs);
}

export function periodStart(period: 'daily' | 'weekly', date: Date) {
  const day = utcDay(date);
  return period === 'daily' ? day : new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * dayMs);
}

export function levelProgress(totalXp: number) {
  if (!Number.isSafeInteger(totalXp) || totalXp < 0)
    throw new RangeError('Expected nonnegative integer XP');
  // Each next level adds another 100 XP to the previous level's requirement.
  const n = Math.floor((Math.sqrt(1 + (8 * totalXp) / 100) - 1) / 2);
  const start = 50 * n * (n + 1);
  const span = 100 * (n + 1);
  const titles = [
    'Beginner',
    'Curious Learner',
    'Focused Student',
    'Knowledge Explorer',
    'Dedicated Learner',
    'Study Champion',
    'Academic Master',
  ];
  return {
    level: n + 1,
    totalXp,
    earned: totalXp - start,
    span,
    remaining: start + span - totalXp,
    title: titles[Math.min(n, titles.length - 1)],
  };
}

export const rewards = {
  study: { xp: 20, cap: 4 },
  task: { xp: 10, cap: 5 },
  quiz: { xp: 15, cap: 3 },
  review: { xp: 2, cap: 10 },
  game: { xp: 10, cap: 2 },
} as const;

export const goalLimits = {
  studyMinutes: { daily: 240, weekly: 1680 },
  sessions: { daily: 4, weekly: 28 },
  quizzes: { daily: 3, weekly: 21 },
  reviews: { daily: 10, weekly: 70 },
  tasks: { daily: 5, weekly: 35 },
  games: { daily: 2, weekly: 14 },
} as const;

export const badgeDefinitions = [
  {
    code: 'first-study',
    name: 'First Study Session',
    category: 'Study',
    metric: 'study',
    target: 1,
  },
  {
    code: 'focused-learner',
    name: 'Focused Learner',
    category: 'Study',
    metric: 'study',
    target: 10,
  },
  { code: 'first-quiz', name: 'First Quiz', category: 'Quizzes', metric: 'quiz', target: 1 },
  { code: 'quiz-practice', name: 'Quiz Practice', category: 'Quizzes', metric: 'quiz', target: 10 },
  {
    code: 'first-review',
    name: 'First Review',
    category: 'Flashcards',
    metric: 'review',
    target: 1,
  },
  {
    code: 'revision-expert',
    name: 'Revision Expert',
    category: 'Flashcards',
    metric: 'review',
    target: 50,
  },
  { code: 'first-game', name: 'First Challenge', category: 'Brain Gym', metric: 'game', target: 1 },
  {
    code: 'brain-practice',
    name: 'Brain Gym Practice',
    category: 'Brain Gym',
    metric: 'game',
    target: 15,
  },
  {
    code: 'three-days',
    name: 'Three-Day Streak',
    category: 'Consistency',
    metric: 'streak',
    target: 3,
  },
  {
    code: 'seven-days',
    name: 'Seven-Day Streak',
    category: 'Consistency',
    metric: 'streak',
    target: 7,
  },
  {
    code: 'fourteen-days',
    name: 'Fourteen-Day Streak',
    category: 'Consistency',
    metric: 'streak',
    target: 14,
  },
  {
    code: 'thirty-days',
    name: 'Thirty-Day Streak',
    category: 'Consistency',
    metric: 'streak',
    target: 30,
  },
  {
    code: 'weekly-goal',
    name: 'Weekly Goal Champion',
    category: 'Consistency',
    metric: 'weekly',
    target: 1,
  },
] as const;
