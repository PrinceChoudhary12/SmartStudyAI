import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import * as assistantProviders from './lib/ai/provider.js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  createAttentionRounds,
  createMemoryGame,
  createNumberPuzzles,
  createSeededRandom,
} from '@smartstudy-ai/shared';
import { app } from './app.js';
import { dispatchAcademicReminders } from './lib/academicDispatch.js';
import { createAuthToken, hashPassword } from './lib/auth.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { goalProgress, lockProgress, readBadges, recordProgress } from './lib/progress.js';

// Every integration scenario uses destructive fixture cleanup.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error(
    'API integration tests require DATABASE_URL for a dedicated database ending in _test.',
  );
}

async function seedCompletedProfile(userId: string) {
  await prisma.educationProfile.create({
    data: {
      userId,
      educationLevel: 'undergraduate',
      course: 'Fixture course',
      academicSystem: 'semester',
      subjectNames: ['Fixture subject'],
      onboardingCompletedAt: new Date(),
    },
  });
}

describe('browser request protections', () => {
  it('rejects state-changing requests from another origin', async () => {
    const response = await request(app)
      .post('/api/auth/logout')
      .set('Origin', 'https://other.example');
    expect(response.status).toBe(403);
    expect(response.headers['set-cookie']).toBeUndefined();
  });

  it('returns client errors for malformed and oversized JSON', async () => {
    const malformed = await request(app).post('/api/auth/login').type('json').send('{');
    expect(malformed.status).toBe(400);
    const oversized = await request(app)
      .post('/api/auth/login')
      .send({ padding: 'x'.repeat(33000) });
    expect(oversized.status).toBe(413);
  });
});

describe('API health check', () => {
  it('returns application health metadata', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      appName: 'SmartStudy AI',
      status: 'ok',
      environment: expect.any(String),
      timestamp: expect.any(String),
    });
  });
});

describe('Auth API', () => {
  beforeEach(async () => {
    await prisma.communityModerationAction.deleteMany();
    await prisma.moodEntry.deleteMany();
    await prisma.studySession.deleteMany();
    await prisma.note.deleteMany();
    await prisma.chapter.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.user.deleteMany();
  });

  it('registers a new user successfully', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Registration successful.');
    expect(response.body.data).toMatchObject({
      id: expect.any(String),
      name: 'Alice Student',
      email: 'alice@example.com',
    });
    expect(response.body.data).not.toHaveProperty('passwordHash');
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining('smartstudy_session=')]),
    );
  });

  it('preserves a session cookie when the database pool is temporarily unavailable', async () => {
    const token = createAuthToken({ userId: randomUUID(), email: 'pool-fixture@example.test' });
    const poolError = new Prisma.PrismaClientKnownRequestError('internal connection details', {
      code: 'P2024',
      clientVersion: '5.22.0',
    });
    const lookup = vi.spyOn(prisma.user, 'findUnique').mockRejectedValueOnce(poolError);
    try {
      const response = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${env.AUTH_COOKIE_NAME}=${token}`);
      expect(response.status).toBe(503);
      expect(response.headers['set-cookie']).toBeUndefined();
      expect(response.headers['retry-after']).toBe('2');
      expect(response.text).not.toMatch(/P2024|internal connection details/);
    } finally {
      lookup.mockRestore();
    }
  });

  it('rejects invalid registration input', async () => {
    const response = await request(app).post('/api/auth/register').send({
      name: 'A',
      email: 'invalid-email',
      password: 'short',
    });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Please provide a valid name, email, and password.');
  });

  it('rejects duplicate emails', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    const response = await request(app).post('/api/auth/register').send({
      name: 'Alice Again',
      email: 'alice@example.com',
      password: 'anotherpass',
    });

    expect(response.status).toBe(409);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('An account with that email already exists.');
  });

  it('logs in successfully and returns the authenticated user', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    const response = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'password123',
    });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      name: 'Alice Student',
      email: 'alice@example.com',
    });
    expect(response.body.data).not.toHaveProperty('passwordHash');
  });

  it('rejects invalid login credentials without revealing the reason', async () => {
    await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    const response = await request(app).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'wrongpassword',
    });

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Invalid email or password.');
  });

  it('returns 401 for unauthenticated /api/auth/me requests', async () => {
    const response = await request(app).get('/api/auth/me');

    expect(response.status).toBe(401);
    expect(response.body.success).toBe(false);
    expect(response.body.message).toBe('Authentication required.');
  });

  it('returns the authenticated user from /api/auth/me', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    const cookie = registerResponse.headers['set-cookie'][0].split(';')[0];

    const response = await request(app).get('/api/auth/me').set('Cookie', cookie);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toMatchObject({
      name: 'Alice Student',
      email: 'alice@example.com',
    });
  });

  it('updates only the authenticated user display name and validates the request', async () => {
    expect((await request(app).patch('/api/auth/me').send({ name: 'Changed Name' })).status).toBe(
      401,
    );
    const registration = await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'profile-name@example.com',
      password: 'password123',
    });
    const cookie = registration.headers['set-cookie'][0].split(';')[0];

    const invalid = await request(app)
      .patch('/api/auth/me')
      .set('Cookie', cookie)
      .send({ name: 'A' });
    expect(invalid.status).toBe(400);

    const updated = await request(app)
      .patch('/api/auth/me')
      .set('Cookie', cookie)
      .send({ name: 'Alice Updated' });
    expect(updated.status).toBe(200);
    expect(updated.body.data).toMatchObject({
      name: 'Alice Updated',
      email: 'profile-name@example.com',
    });
    expect(updated.body.data).not.toHaveProperty('passwordHash');
  });

  it('clears the auth cookie on logout', async () => {
    const registerResponse = await request(app).post('/api/auth/register').send({
      name: 'Alice Student',
      email: 'alice@example.com',
      password: 'password123',
    });

    const cookie = registerResponse.headers['set-cookie'][0].split(';')[0];

    const response = await request(app).post('/api/auth/logout').set('Cookie', cookie);

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.message).toBe('Logout successful.');
    expect(response.headers['set-cookie']).toEqual(
      expect.arrayContaining([expect.stringContaining('smartstudy_session=;')]),
    );
  });
});

describe('Study management API', () => {
  beforeEach(async () => {
    await prisma.moodEntry.deleteMany();
    await prisma.studySession.deleteMany();
    await prisma.note.deleteMany();
    await prisma.chapter.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.user.deleteMany();
  });

  async function registerUser(email: string) {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Study User',
      email,
      password: 'password123',
    });
    await seedCompletedProfile(response.body.data.id);
    return {
      cookie: response.headers['set-cookie'][0].split(';')[0],
      user: response.body.data,
    };
  }

  it('creates and lists subjects for the authenticated user', async () => {
    const { cookie } = await registerUser('subject@example.com');

    const createResponse = await request(app).post('/api/subjects').set('Cookie', cookie).send({
      name: 'Mathematics',
      description: 'Algebra and calculus',
      color: '#2563eb',
    });

    expect(createResponse.status).toBe(201);
    expect(createResponse.body.success).toBe(true);
    expect(createResponse.body.data.name).toBe('Mathematics');

    const listResponse = await request(app).get('/api/subjects').set('Cookie', cookie);

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.success).toBe(true);
    expect(listResponse.body.data).toHaveLength(1);
  });

  it('returns a generic response when an asynchronous database operation fails', async () => {
    const { cookie } = await registerUser('study-db-failure@example.com');
    const error = vi
      .spyOn(prisma.subject, 'findMany')
      .mockRejectedValueOnce(new Error('sensitive details'));
    try {
      const response = await request(app).get('/api/subjects').set('Cookie', cookie);
      expect(response.status).toBe(500);
      expect(response.body).toEqual({ success: false, message: 'Internal server error' });
    } finally {
      error.mockRestore();
    }
  });

  it('creates a study session and prevents cross-user access', async () => {
    const { cookie: cookieA } = await registerUser('sessionA@example.com');
    const { cookie: cookieB } = await registerUser('sessionB@example.com');

    const subjectResponse = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookieA)
      .send({ name: 'Biology', description: 'Cell structure', color: '#16a34a' });

    const createResponse = await request(app)
      .post('/api/study-sessions')
      .set('Cookie', cookieA)
      .send({
        subjectId: subjectResponse.body.data.id,
        sessionType: 'focus',
        durationSeconds: 1800,
        completed: true,
      });

    expect(createResponse.status).toBe(201);

    const listResponse = await request(app).get('/api/study-sessions').set('Cookie', cookieB);
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data).toHaveLength(0);
  });

  it('creates a valid mood entry and rejects invalid mood values', async () => {
    const { cookie } = await registerUser('mood@example.com');

    const validResponse = await request(app).post('/api/moods').set('Cookie', cookie).send({
      mood: 'focused',
      note: 'Ready to study.',
    });

    expect(validResponse.status).toBe(201);
    expect(validResponse.body.data.mood).toBe('focused');

    const invalidResponse = await request(app).post('/api/moods').set('Cookie', cookie).send({
      mood: 'unknown',
      note: 'bad mood',
    });

    expect(invalidResponse.status).toBe(400);
  });
});

describe('Quiz and flashcard API', () => {
  beforeEach(async () => {
    await prisma.flashcardProgress.deleteMany();
    await prisma.flashcard.deleteMany();
    await prisma.flashcardDeck.deleteMany();
    await prisma.quizAttempt.deleteMany();
    await prisma.quizQuestion.deleteMany();
    await prisma.quiz.deleteMany();
    await prisma.moodEntry.deleteMany();
    await prisma.studySession.deleteMany();
    await prisma.note.deleteMany();
    await prisma.chapter.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.user.deleteMany();
  });

  async function registerUser(email: string) {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Quiz User',
      email,
      password: 'password123',
    });
    await seedCompletedProfile(response.body.data.id);

    return {
      cookie: response.headers['set-cookie'][0].split(';')[0],
      user: response.body.data,
    };
  }

  it('rejects unauthenticated quiz access and allows authenticated quiz creation', async () => {
    const unauthenticatedResponse = await request(app).get('/api/quizzes');
    expect(unauthenticatedResponse.status).toBe(401);

    const { cookie } = await registerUser('quiz-owner@example.com');
    const subjectResponse = await request(app)
      .post('/api/subjects')
      .set('Cookie', cookie)
      .send({ name: 'Chemistry', description: 'atoms and molecules', color: '#7c3aed' });

    const response = await request(app)
      .post('/api/quizzes')
      .set('Cookie', cookie)
      .send({
        title: 'Chemistry basics',
        description: 'Check your chemistry knowledge.',
        subjectId: subjectResponse.body.data.id,
        questions: [
          {
            questionText: 'Water is H2O.',
            questionType: 'true_false',
            correctAnswer: true,
            options: ['true', 'false'],
            points: 2,
          },
        ],
      });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.data.questions).toHaveLength(1);

    const listResponse = await request(app).get('/api/quizzes').set('Cookie', cookie);
    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data).toHaveLength(1);
  });

  it('rejects malformed list filters for quizzes and flashcard decks', async () => {
    const { cookie } = await registerUser('bad-filters@example.com');
    for (const endpoint of ['quizzes', 'flashcard-decks']) {
      const response = await request(app)
        .get(`/api/${endpoint}?search=one&search=two`)
        .set('Cookie', cookie);
      expect(response.status).toBe(400);
    }
  });

  it('calculates quiz attempts on the server and keeps answers private before completion', async () => {
    const { cookie } = await registerUser('quiz-attempt@example.com');

    const quizResponse = await request(app)
      .post('/api/quizzes')
      .set('Cookie', cookie)
      .send({
        title: 'Math check',
        questions: [
          {
            questionText: '2 + 2 = 4?',
            questionType: 'true_false',
            correctAnswer: true,
            options: ['true', 'false'],
            points: 5,
          },
          {
            questionText: 'What is 3 * 2?',
            questionType: 'single_choice',
            correctAnswer: '6',
            options: ['5', '6', '7'],
            points: 5,
          },
        ],
      });

    const quizId = quizResponse.body.data.id;

    const attemptResponse = await request(app)
      .post(`/api/quizzes/${quizId}/attempts`)
      .set('Cookie', cookie)
      .send({
        answers: [
          { questionId: quizResponse.body.data.questions[0].id, answer: true },
          { questionId: quizResponse.body.data.questions[1].id, answer: '6' },
        ],
      });

    expect(attemptResponse.status).toBe(201);
    expect(attemptResponse.body.data.score).toBe(10);
    expect(attemptResponse.body.data.totalPoints).toBe(10);
    expect(attemptResponse.body.data.percentage).toBe(100);
    expect(attemptResponse.body.data).not.toHaveProperty('correctAnswers');
  });

  it('rejects invalid answer IDs and empty quiz attempts safely', async () => {
    const { cookie } = await registerUser('quiz-validation@example.com');

    const quizResponse = await request(app)
      .post('/api/quizzes')
      .set('Cookie', cookie)
      .send({
        title: 'Validation quiz',
        questions: [
          {
            questionText: 'The sun is hot.',
            questionType: 'true_false',
            correctAnswer: true,
            options: ['true', 'false'],
            points: 3,
          },
        ],
      });

    expect(quizResponse.status).toBe(201);

    const badIdResponse = await request(app)
      .post(`/api/quizzes/${quizResponse.body.data.id}/attempts`)
      .set('Cookie', cookie)
      .send({
        answers: [{ questionId: 'invalid-question-id', answer: true }],
      });

    expect(badIdResponse.status).toBe(400);
    expect(badIdResponse.body.message).toBe('Invalid question IDs.');

    const emptyQuizResponse = await request(app).post('/api/quizzes').set('Cookie', cookie).send({
      title: 'Empty quiz draft',
    });

    expect(emptyQuizResponse.status).toBe(201);

    const emptyAttemptResponse = await request(app)
      .post(`/api/quizzes/${emptyQuizResponse.body.data.id}/attempts`)
      .set('Cookie', cookie)
      .send({ answers: [] });

    expect(emptyAttemptResponse.status).toBe(400);
    expect(emptyAttemptResponse.body.message).toBe('Quiz has no questions to grade.');
  });

  it('enforces flashcard deck ownership and updates review progress', async () => {
    const { cookie: cookieA } = await registerUser('deck-owner@example.com');
    const { cookie: cookieB } = await registerUser('deck-rival@example.com');

    const deckResponse = await request(app)
      .post('/api/flashcard-decks')
      .set('Cookie', cookieA)
      .send({
        title: 'Biology deck',
        cards: [{ front: 'What is ATP?', back: 'Cellular energy currency', hint: 'Energy' }],
      });

    const listResponse = await request(app).get('/api/flashcard-decks').set('Cookie', cookieB);

    expect(listResponse.status).toBe(200);
    expect(listResponse.body.data).toHaveLength(0);

    const reviewResponse = await request(app)
      .post(`/api/flashcards/${deckResponse.body.data.cards[0].id}/review`)
      .set('Cookie', cookieA)
      .send({ result: 'good' });

    expect(reviewResponse.status).toBe(200);
    expect(reviewResponse.body.data.reviewCount).toBeGreaterThanOrEqual(1);
    expect(reviewResponse.body.data.status).toBe('learning');
  });
});

describe('Brain Gym results API', () => {
  beforeEach(async () => {
    await prisma.brainGymResult.deleteMany();
    await prisma.flashcardProgress.deleteMany();
    await prisma.flashcard.deleteMany();
    await prisma.flashcardDeck.deleteMany();
    await prisma.quizAttempt.deleteMany();
    await prisma.quizQuestion.deleteMany();
    await prisma.quiz.deleteMany();
    await prisma.moodEntry.deleteMany();
    await prisma.studySession.deleteMany();
    await prisma.note.deleteMany();
    await prisma.chapter.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.user.deleteMany();
  });

  async function registerUser(email: string) {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Brain Gym User',
      email,
      password: 'password123',
    });
    await seedCompletedProfile(response.body.data.id);
    return response.headers['set-cookie'][0].split(';')[0];
  }

  it('requires authentication and returns an empty private history', async () => {
    expect((await request(app).get('/api/brain-gym/results')).status).toBe(401);
    expect(
      (
        await request(app).post('/api/brain-gym/results').send({
          gameType: 'memory_match',
          difficulty: 'easy',
        })
      ).status,
    ).toBe(401);

    const cookie = await registerUser('brain-empty@example.com');
    const response = await request(app).get('/api/brain-gym/results').set('Cookie', cookie);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual([]);
  });

  it('validates result payloads and derives puzzle score on the server', async () => {
    const cookie = await registerUser('brain-puzzle@example.com');
    const invalidType = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({ gameType: 'memory', difficulty: 'easy', durationMs: 1000 });
    expect(invalidType.status).toBe(400);

    const malformed = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 1000,
        reactionTimesMs: [25, 30, 40, 50, 60],
        falseStarts: 0,
        score: 999999,
      });
    expect(malformed.status).toBe(400);

    const seed = 98765;
    const puzzles = createNumberPuzzles(seed, 'medium');
    const result = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'number_puzzle',
        difficulty: 'medium',
        durationMs: 50000,
        seed,
        responses: puzzles.map((puzzle, puzzleIndex) => ({ puzzleIndex, answer: puzzle.answer })),
      });

    expect(result.status).toBe(201);
    expect(result.body.data).toMatchObject({ score: 500, accuracy: 100, attempts: 5 });
    expect(result.body.data).not.toHaveProperty('userId');

    const forgedOwner = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 5000,
        reactionTimesMs: [250, 270, 230, 260, 240],
        falseStarts: 1,
        userId: 'another-user',
      });
    expect(forgedOwner.status).toBe(400);

    const reaction = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 5000,
        reactionTimesMs: [250, 270, 230, 260, 240],
        falseStarts: 1,
      });
    expect(reaction.status).toBe(201);
    expect(reaction.body.data).toMatchObject({
      score: 725,
      accuracy: 83,
      attempts: 5,
      falseStarts: 1,
    });

    const invalidPuzzle = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'number_puzzle',
        difficulty: 'medium',
        durationMs: 50000,
        seed,
        responses: puzzles.map((puzzle, puzzleIndex) => ({
          puzzleIndex,
          answer: puzzle.options.find((option) => option !== puzzle.answer),
        })),
      });
    expect(invalidPuzzle.status).toBe(400);
    const wrong = puzzles[0].options.find((option) => option !== puzzles[0].answer);
    const repeatedGuess = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'number_puzzle',
        difficulty: 'medium',
        durationMs: 50000,
        seed,
        responses: [
          { puzzleIndex: 0, answer: wrong },
          { puzzleIndex: 0, answer: wrong },
          ...puzzles.map((puzzle, puzzleIndex) => ({ puzzleIndex, answer: puzzle.answer })),
        ],
      });
    expect(repeatedGuess.status).toBe(400);

    const invalidReaction = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send({
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 500,
        reactionTimesMs: [50, 150, 175, 200, 225],
        falseStarts: 0,
      });
    expect(invalidReaction.status).toBe(400);
  });

  it('replays Attention Scan choices and rejects invalid round selections', async () => {
    const cookie = await registerUser('attention@example.com');
    const seed = 291;
    const rounds = createAttentionRounds(seed, 'easy');
    const selections = rounds.map(({ answer }, index) => (index === 0 ? (answer + 1) % 4 : answer));
    const body = {
      gameType: 'attention_scan',
      difficulty: 'easy',
      durationMs: 4000,
      seed,
      selections,
    };
    const result = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', cookie)
      .send(body);
    expect(result.status).toBe(201);
    expect(result.body.data).toMatchObject({
      gameType: 'attention_scan',
      score: 700,
      accuracy: 88,
      attempts: 8,
    });

    const history = await request(app).get('/api/brain-gym/results').set('Cookie', cookie);
    expect(history.body.personalBests).toMatchObject([{ id: result.body.data.id, score: 700 }]);
    for (const invalid of [[4, ...selections.slice(1)], selections.slice(1)]) {
      const rejected = await request(app)
        .post('/api/brain-gym/results')
        .set('Cookie', cookie)
        .send({ ...body, selections: invalid });
      expect(rejected.status).toBe(400);
    }
  });

  it('returns private all-time bests independently of the recent history limit', async () => {
    const ownerCookie = await registerUser('brain-best@example.com');
    const otherCookie = await registerUser('brain-best-other@example.com');
    const owner = await prisma.user.findUniqueOrThrow({
      where: { email: 'brain-best@example.com' },
    });
    const older = await prisma.brainGymResult.create({
      data: {
        userId: owner.id,
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 5000,
        score: 800,
        accuracy: 100,
        createdAt: new Date('2020-01-01'),
      },
    });
    const newer = await prisma.brainGymResult.create({
      data: {
        userId: owner.id,
        gameType: 'reaction_test',
        difficulty: 'easy',
        durationMs: 5000,
        score: 500,
        accuracy: 100,
      },
    });
    const history = await request(app)
      .get('/api/brain-gym/results?limit=1')
      .set('Cookie', ownerCookie);
    expect(history.status).toBe(200);
    expect(history.body.data.map((result: { id: string }) => result.id)).toEqual([newer.id]);
    expect(history.body.personalBests).toMatchObject([{ id: older.id, score: 800 }]);

    const otherHistory = await request(app)
      .get('/api/brain-gym/results?limit=1')
      .set('Cookie', otherCookie);
    expect(otherHistory.status).toBe(200);
    expect(otherHistory.body.personalBests).toEqual([]);
  });

  it('replays memory traces and enforces ownership for result details', async () => {
    const ownerCookie = await registerUser('brain-owner@example.com');
    const otherCookie = await registerUser('brain-other@example.com');
    const seed = 424242;
    const game = createMemoryGame('easy', createSeededRandom(seed));
    const indexesByPair = new Map<number, number[]>();
    game.cards.forEach((card, index) => {
      indexesByPair.set(card.pair, [...(indexesByPair.get(card.pair) ?? []), index]);
    });
    const moves = [...indexesByPair.values()].map(([first, second]) => [first, second]);

    const saved = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', ownerCookie)
      .send({
        gameType: 'memory_match',
        difficulty: 'easy',
        durationMs: 60000,
        seed,
        moves,
      });
    expect(saved.status).toBe(201);
    expect(saved.body.data).toMatchObject({ score: 994, accuracy: 100, moves: 6 });

    const ownerResult = await request(app)
      .get(`/api/brain-gym/results/${saved.body.data.id}`)
      .set('Cookie', ownerCookie);
    expect(ownerResult.status).toBe(200);

    const privateResult = await request(app)
      .get(`/api/brain-gym/results/${saved.body.data.id}`)
      .set('Cookie', otherCookie);
    expect(privateResult.status).toBe(404);

    const privateHistory = await request(app)
      .get('/api/brain-gym/results')
      .set('Cookie', otherCookie);
    expect(privateHistory.status).toBe(200);
    expect(privateHistory.body.data).toEqual([]);

    const invalidTrace = await request(app)
      .post('/api/brain-gym/results')
      .set('Cookie', ownerCookie)
      .send({
        gameType: 'memory_match',
        difficulty: 'easy',
        durationMs: 60000,
        seed,
        moves: [[0, 0], ...moves.slice(1)],
      });
    expect(invalidTrace.status).toBe(400);
  });
});

describe('Education profile and planner API', () => {
  beforeEach(async () => {
    await prisma.plannerTask.deleteMany();
    await prisma.educationProfile.deleteMany();
    await prisma.brainGymResult.deleteMany();
    await prisma.flashcardProgress.deleteMany();
    await prisma.flashcard.deleteMany();
    await prisma.flashcardDeck.deleteMany();
    await prisma.quizAttempt.deleteMany();
    await prisma.quizQuestion.deleteMany();
    await prisma.quiz.deleteMany();
    await prisma.moodEntry.deleteMany();
    await prisma.studySession.deleteMany();
    await prisma.note.deleteMany();
    await prisma.chapter.deleteMany();
    await prisma.subject.deleteMany();
    await prisma.user.deleteMany();
  });

  async function registerUser(email: string) {
    const response = await request(app).post('/api/auth/register').send({
      name: 'Profile User',
      email,
      password: 'password123',
    });
    return response.headers['set-cookie'][0].split(';')[0];
  }

  const profileInput = {
    educationLevel: 'undergraduate',
    course: 'B.Tech',
    specialization: 'CSE',
    academicSystem: 'semester',
    subjectNames: ['Data Structures', 'Algorithms'],
  };

  it('requires authentication, validates custom academic details, and persists onboarding', async () => {
    expect((await request(app).get('/api/profile')).status).toBe(401);
    const cookie = await registerUser('profile-owner@example.com');
    const authBefore = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(authBefore.body.data.onboardingComplete).toBe(false);

    for (const path of [
      'subjects',
      'notes',
      'study-sessions',
      'moods',
      'planner/tasks',
      'quizzes',
      'flashcard-decks',
      'brain-gym/results',
      'progress/summary',
      'assistant/status',
      'community/profile',
    ]) {
      expect((await request(app).get(`/api/${path}`).set('Cookie', cookie)).status).toBe(403);
    }
    expect(
      (await request(app).post('/api/subjects').set('Cookie', cookie).send({ name: 'Denied' }))
        .status,
    ).toBe(403);

    const invalid = await request(app)
      .put('/api/profile')
      .set('Cookie', cookie)
      .send({
        ...profileInput,
        academicSystem: 'custom',
        customAcademicDetails: '',
      });
    expect(invalid.status).toBe(400);

    const saved = await request(app).put('/api/profile').set('Cookie', cookie).send(profileInput);
    expect(saved.status).toBe(200);
    expect(saved.body.data).toMatchObject({
      educationLevel: 'undergraduate',
      course: 'B.Tech',
      specialization: 'CSE',
      subjectNames: ['Data Structures', 'Algorithms'],
      onboardingComplete: true,
    });
    expect(saved.body.data).not.toHaveProperty('userId');
    expect(
      (await request(app).get('/api/auth/me').set('Cookie', cookie)).body.data.onboardingComplete,
    ).toBe(true);

    const subjects = await request(app).get('/api/subjects').set('Cookie', cookie);
    expect(subjects.body.data.map((subject: { name: string }) => subject.name)).toEqual([
      'Data Structures',
      'Algorithms',
    ]);
  });

  it('preserves existing subjects on profile edits and scopes profiles to their user', async () => {
    const ownerCookie = await registerUser('profile-edit@example.com');
    const otherCookie = await registerUser('profile-other@example.com');
    await request(app).put('/api/profile').set('Cookie', ownerCookie).send(profileInput);

    const edited = await request(app)
      .put('/api/profile')
      .set('Cookie', ownerCookie)
      .send({
        ...profileInput,
        course: 'BCA',
        specialization: null,
        subjectNames: ['Algorithms', 'Operating Systems'],
      });
    expect(edited.status).toBe(200);
    expect(
      (await request(app).get('/api/profile').set('Cookie', otherCookie)).body.data,
    ).toBeNull();

    const subjects = await request(app).get('/api/subjects').set('Cookie', ownerCookie);
    expect(subjects.body.data.map((subject: { name: string }) => subject.name).sort()).toEqual([
      'Algorithms',
      'Data Structures',
      'Operating Systems',
    ]);
  });

  it('rejects repeated profile subjects and serializes concurrent subject creation', async () => {
    const cookie = await registerUser('unique-study@example.com');
    const duplicate = await request(app)
      .put('/api/profile')
      .set('Cookie', cookie)
      .send({
        ...profileInput,
        subjectNames: ['Algorithms', 'algorithms'],
      });
    expect(duplicate.status).toBe(400);

    const current = await request(app).get('/api/auth/me').set('Cookie', cookie);
    await seedCompletedProfile(current.body.data.id);

    const [profile, subject] = await Promise.all([
      request(app)
        .put('/api/profile')
        .set('Cookie', cookie)
        .send({
          ...profileInput,
          educationLevel: 'competitive_exam',
          course: 'Entrance Exam',
          studyGoals: 'Practice logic weekly',
          subjectNames: ['Logic'],
        }),
      request(app).post('/api/subjects').set('Cookie', cookie).send({ name: 'logic' }),
    ]);
    expect(profile.status).toBe(200);
    expect(profile.body.data).toMatchObject({
      educationLevel: 'competitive_exam',
      studyGoals: 'Practice logic weekly',
    });
    expect([201, 409]).toContain(subject.status);
    const subjects = await request(app).get('/api/subjects').set('Cookie', cookie);
    expect(subjects.body.data.map(({ name }: { name: string }) => name.toLowerCase())).toEqual([
      'logic',
    ]);
  });

  it('persists planner tasks, validates subjects, and denies cross-user modification', async () => {
    expect((await request(app).get('/api/planner/tasks')).status).toBe(401);
    const ownerCookie = await registerUser('planner-owner@example.com');
    const otherCookie = await registerUser('planner-other@example.com');
    for (const cookie of [ownerCookie, otherCookie]) {
      const current = await request(app).get('/api/auth/me').set('Cookie', cookie);
      await seedCompletedProfile(current.body.data.id);
    }
    const subject = await request(app)
      .post('/api/subjects')
      .set('Cookie', ownerCookie)
      .send({ name: 'Physics' });
    const created = await request(app).post('/api/planner/tasks').set('Cookie', ownerCookie).send({
      title: 'Review mechanics',
      subjectId: subject.body.data.id,
      dueAt: '2026-11-01T12:00:00.000Z',
    });
    expect(created.status).toBe(201);

    const otherList = await request(app).get('/api/planner/tasks').set('Cookie', otherCookie);
    expect(otherList.body.data).toEqual([]);
    const forbidden = await request(app)
      .patch(`/api/planner/tasks/${created.body.data.id}`)
      .set('Cookie', otherCookie)
      .send({ completed: true });
    expect(forbidden.status).toBe(404);

    const completed = await request(app)
      .patch(`/api/planner/tasks/${created.body.data.id}`)
      .set('Cookie', ownerCookie)
      .send({ completed: true });
    expect(completed.status).toBe(200);
    expect(completed.body.data.completedAt).toEqual(expect.any(String));
    expect(
      (await request(app).get('/api/planner/tasks?filter=open').set('Cookie', ownerCookie)).body
        .data,
    ).toEqual([]);
  });
});

describe('V7 progress', () => {
  async function account(name: string) {
    const response = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Progress Student',
        email: `progress-${name}@example.com`,
        password: 'password123',
      });
    expect(response.status).toBe(201);
    await seedCompletedProfile(response.body.data.id);
    return {
      id: response.body.data.id as string,
      cookie: response.headers['set-cookie'][0].split(';')[0] as string,
    };
  }

  it('creates a goal, caps and deduplicates awards under concurrent completion, and preserves history', async () => {
    const { cookie, id } = await account('task');
    const goal = { period: 'daily', metric: 'tasks', target: 1, active: true };
    expect(
      (
        await request(app)
          .put('/api/progress/goals')
          .set('Cookie', cookie)
          .send({ ...goal, xp: 800 })
      ).status,
    ).toBe(400);
    expect(
      (await request(app).put('/api/progress/goals').set('Cookie', cookie).send(goal)).status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .put('/api/progress/goals')
          .set('Cookie', cookie)
          .send({ ...goal, period: 'weekly' })
      ).status,
    ).toBe(200);
    const create = () =>
      request(app).post('/api/planner/tasks').set('Cookie', cookie).send({ title: 'Review notes' });
    const task = (await create()).body.data;
    const complete = (taskId: string, completed = true) =>
      request(app).patch(`/api/planner/tasks/${taskId}`).set('Cookie', cookie).send({ completed });
    const concurrent = await Promise.all([complete(task.id), complete(task.id)]);
    expect(concurrent.map((row) => row.status)).toEqual([200, 200]);
    expect(concurrent[0].body.data.completedAt).toBe(concurrent[1].body.data.completedAt);
    expect(new Date(concurrent[0].body.data.completedAt).toISOString()).toBe(
      concurrent[0].body.data.completedAt,
    );
    await complete(task.id, false);
    await complete(task.id);
    for (let index = 0; index < 5; index++)
      expect((await complete((await create()).body.data.id)).status).toBe(200);
    expect(
      (
        await request(app)
          .put('/api/progress/goals')
          .set('Cookie', cookie)
          .send({ ...goal, target: 2 })
      ).status,
    ).toBe(200);
    const summary = await request(app).get('/api/progress/summary').set('Cookie', cookie);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({
      level: { totalXp: 150, level: 2 },
      goals: [
        { period: 'daily', target: 2, completion: { achieved: 1, target: 1 } },
        { period: 'weekly', target: 1, completion: { achieved: 1, target: 1 } },
      ],
    });
    expect(await prisma.progressEvent.count({ where: { userId: id } })).toBe(7);
    const history = await request(app).get('/api/progress/goals/history').set('Cookie', cookie);
    expect(history.body.data.entries).toHaveLength(2);
  });

  it('rolls back delayed task completion and retries without duplicate rewards', async () => {
    const { cookie, id } = await account('delayed-task');
    for (const period of ['daily', 'weekly']) {
      const goal = await request(app)
        .put('/api/progress/goals')
        .set('Cookie', cookie)
        .send({ period, metric: 'tasks', target: 1, active: true });
      expect(goal.status).toBe(200);
    }
    const created = await request(app)
      .post('/api/planner/tasks')
      .set('Cookie', cookie)
      .send({ title: 'Delayed reward' });
    expect(created.status).toBe(201);
    const taskId: string = created.body.data.id;
    const complete = () =>
      request(app)
        .patch(`/api/planner/tasks/${taskId}`)
        .set('Cookie', cookie)
        .send({ completed: true });
    let markLocked!: () => void;
    const locked = new Promise<void>((resolve) => {
      markLocked = resolve;
    });
    const blocker = prisma.$transaction(
      async (tx) => {
        await lockProgress(tx, id);
        markLocked();
        await tx.$executeRaw`SELECT pg_sleep(10.5)`;
      },
      { timeout: 15_000 },
    );
    const [delayed] = await Promise.all([locked.then(complete), blocker]);
    expect(delayed.status).toBe(503);
    expect(delayed.headers['retry-after']).toBe('2');
    expect(delayed.text).not.toContain('P2028');
    expect(await prisma.plannerTask.findUnique({ where: { id: taskId } })).toMatchObject({
      completedAt: null,
    });
    expect(await prisma.progressEvent.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.goalCompletion.count({ where: { userId: id } })).toBe(0);
    const retry = await complete();
    expect(retry.status).toBe(200);
    expect((await complete()).body.data.completedAt).toBe(retry.body.data.completedAt);
    expect(await prisma.goalCompletion.count({ where: { userId: id } })).toBe(2);
    expect(
      await prisma.progressEvent.aggregate({ where: { userId: id }, _sum: { xp: true } }),
    ).toMatchObject({ _sum: { xp: 110 } });
  }, 20_000);

  it('rejects premature focus rewards, then awards a server-timed session once', async () => {
    const { cookie, id } = await account('focus');
    const log = (completed: boolean) =>
      request(app)
        .post('/api/study-sessions')
        .set('Cookie', cookie)
        .send({ sessionType: 'focus', durationSeconds: 300, completed });
    await log(true);
    const tracked = (await log(false)).body.data;
    const finish = (sessionId: string, completed = true) =>
      request(app)
        .patch(`/api/study-sessions/${sessionId}`)
        .set('Cookie', cookie)
        .send({ completed });
    expect((await finish(tracked.id)).status).toBe(200);
    expect(await prisma.progressEvent.count({ where: { userId: id } })).toBe(0);
    const valid = (await log(false)).body.data;
    await prisma.studySession.update({
      where: { id: valid.id },
      data: { rewardStartedAt: new Date(Date.now() - 301_000) },
    });
    expect((await finish(valid.id)).status).toBe(200);
    expect((await finish(valid.id)).status).toBe(200);
    const summary = await request(app).get('/api/progress/summary').set('Cookie', cookie);
    expect(summary.body.data).toMatchObject({
      level: { totalXp: 20 },
      streak: { current: 1, longest: 1 },
    });
    expect(summary.body.data.achievements).toContainEqual(
      expect.objectContaining({ code: 'first-study', unlockedAt: expect.any(String) }),
    );
  });

  it('keeps analytics and pagination private and preserves historical data without awarding XP', async () => {
    const owner = await account('analytics');
    await prisma.notificationPreferences.create({
      data: { userId: owner.id, timeZone: 'Asia/Kolkata' },
    });
    const visitor = await account('visitor');
    const subject = await prisma.subject.create({ data: { userId: owner.id, name: 'Calculus' } });
    await prisma.studySession.create({
      data: {
        userId: owner.id,
        subjectId: subject.id,
        durationSeconds: 900,
        sessionType: 'focus',
        completed: true,
        createdAt: new Date('2025-11-30T18:00:00Z'),
        endedAt: new Date('2025-11-30T18:45:00Z'),
      },
    });
    const task = await prisma.plannerTask.create({
      data: { userId: owner.id, title: 'Check notes' },
    });
    await request(app)
      .patch(`/api/planner/tasks/${task.id}`)
      .set('Cookie', owner.cookie)
      .send({ completed: true });
    expect((await request(app).get('/api/progress/summary')).status).toBe(401);
    expect(
      (await request(app).get('/api/progress/analytics?range=invalid').set('Cookie', owner.cookie))
        .status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get(`/api/progress/analytics?subjectId=${subject.id}`)
          .set('Cookie', visitor.cookie)
      ).status,
    ).toBe(404);
    const all = await request(app)
      .get(`/api/progress/analytics?range=all&subjectId=${subject.id}`)
      .set('Cookie', owner.cookie);
    expect(all.status).toBe(200);
    expect(all.body.data.aggregates).toContainEqual(
      expect.objectContaining({ metric: 'total', label: 'study', total: 900 }),
    );
    expect(all.body.data.aggregates).toContainEqual(
      expect.objectContaining({ metric: 'trend', label: 'study', key: '2025-12-01' }),
    );
    const today = await request(app)
      .get('/api/progress/analytics?range=today')
      .set('Cookie', owner.cookie);
    expect(today.body.data.aggregates).not.toContainEqual(
      expect.objectContaining({ label: 'study' }),
    );
    const page = await request(app).get('/api/progress/history').set('Cookie', owner.cookie);
    expect(page.status).toBe(200);
    const cursor = page.body.data.entries[0].id;
    expect(
      (
        await request(app)
          .get(`/api/progress/history?cursor=${cursor}`)
          .set('Cookie', visitor.cookie)
      ).status,
    ).toBe(404);
    const empty = await request(app)
      .get('/api/progress/analytics?range=all')
      .set('Cookie', visitor.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.data.aggregates).toEqual([
      { metric: 'days', label: 'activity', key: null, count: 0, total: 0, average: null },
    ]);
  });

  it('rolls back a reward and achievement when its source transaction fails', async () => {
    const { id } = await account('rollback');
    await expect(
      prisma.$transaction(async (tx) => {
        await lockProgress(tx, id);
        await recordProgress(tx, {
          userId: id,
          kind: 'game',
          sourceId: 'rolled-back',
          now: new Date(),
        });
        throw new Error('abort fixture transaction');
      }),
    ).rejects.toThrow('abort fixture transaction');
    expect(await prisma.progressEvent.count({ where: { userId: id } })).toBe(0);
    expect(await prisma.achievementUnlock.count({ where: { userId: id } })).toBe(0);
  });

  it('aggregates a large history without returning individual events', async () => {
    const { id, cookie } = await account('large');
    const date = new Date('2025-11-12T09:00:00Z');
    await prisma.studySession.createMany({
      data: Array.from({ length: 1100 }, () => ({
        userId: id,
        durationSeconds: 600,
        sessionType: 'focus',
        completed: true,
        createdAt: date,
      })),
    });
    const response = await request(app)
      .get('/api/progress/analytics?range=all')
      .set('Cookie', cookie);
    expect(response.status).toBe(200);
    expect(response.body.data.aggregates).toContainEqual(
      expect.objectContaining({ metric: 'total', label: 'study', count: 1100, total: 660000 }),
    );
    expect(
      response.body.data.aggregates.filter((entry: { metric: string }) => entry.metric === 'trend'),
    ).toHaveLength(1);
  });

  it('credits IST midnight, resets Monday goals, and preserves earned rewards through a zone change', async () => {
    const { id } = await account('local-calendar');
    await prisma.notificationPreferences.create({
      data: { userId: id, timeZone: 'Asia/Kolkata' },
    });
    const activeFrom = new Date('2027-01-01T00:00:00Z');
    await prisma.progressGoal.createMany({
      data: (['daily', 'weekly'] as const).map((period) => ({
        userId: id,
        period,
        metric: 'sessions',
        target: 1,
        activeFrom,
      })),
    });
    async function finish(sourceId: string, at: string) {
      await prisma.$transaction(async (tx) => {
        await lockProgress(tx, id);
        await recordProgress(tx, {
          userId: id,
          kind: 'study',
          sourceId,
          units: 900,
          now: new Date(at),
        });
      });
    }
    // Sunday at 11:55 PM and Monday at 12:15 AM in India, both still Sunday in UTC.
    await finish('sunday', '2027-01-03T18:25:00Z');
    await finish('monday', '2027-01-03T18:45:00Z');
    await finish('monday', '2027-01-03T18:45:00Z');
    const now = new Date('2027-01-03T19:00:00Z');
    const goals = await prisma.progressGoal.findMany({ where: { userId: id } });
    for (const goal of goals) {
      expect(await goalProgress(prisma, goal, now, 'Asia/Kolkata')).toMatchObject({
        progress: 1,
        completion: { startsOn: new Date('2027-01-04') },
      });
    }
    expect((await readBadges(prisma, id, now, 'Asia/Kolkata')).streak).toMatchObject({
      current: 2,
      lastActivityDay: '2027-01-04',
    });
    await prisma.notificationPreferences.update({
      where: { userId: id },
      data: { timeZone: 'America/New_York' },
    });
    await finish('after-change', '2027-01-03T19:00:00Z');
    expect(await prisma.goalCompletion.count({ where: { userId: id } })).toBe(4);
    expect(
      await prisma.progressEvent.aggregate({ where: { userId: id }, _sum: { xp: true } }),
    ).toMatchObject({ _sum: { xp: 260 } });
  });

  it('applies local XP caps and repeat keys across overlapping reward windows', async () => {
    const { id } = await account('local-xp');
    await prisma.notificationPreferences.create({ data: { userId: id, timeZone: 'Asia/Kolkata' } });
    async function quiz(repeatKey: string, at: string) {
      await prisma.$transaction(async (tx) => {
        await lockProgress(tx, id);
        await recordProgress(tx, {
          userId: id,
          kind: 'quiz',
          sourceId: randomUUID(),
          repeatKey,
          now: new Date(at),
        });
      });
    }
    for (const key of ['a', 'b', 'c', 'd']) await quiz(key, '2026-12-31T18:20:00Z');
    await quiz('a', '2026-12-31T18:45:00Z');
    await prisma.notificationPreferences.update({
      where: { userId: id },
      data: { timeZone: 'America/New_York' },
    });
    await quiz('a', '2026-12-31T19:00:00Z');
    await quiz('e', '2026-12-31T19:00:00Z');
    const ledger = await prisma.progressEvent.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(ledger.map(({ key }) => key).sort()).toEqual([
      '2026-12-31:a',
      '2026-12-31:b',
      '2026-12-31:c',
      '2027-01-01:a',
    ]);
  });

  it('tracks a longest run across calendar boundaries without counting duplicate days', async () => {
    const { id, cookie } = await account('streak');
    await prisma.progressEvent.createMany({
      data: ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-01', '2026-01-04'].map(
        (value, index) => ({
          userId: id,
          kind: 'quiz',
          key: String(index),
          sourceId: String(index),
          xp: 15,
          day: new Date(value),
          createdAt: new Date(value),
        }),
      ),
    });
    const summary = await request(app).get('/api/progress/summary').set('Cookie', cookie);
    expect(summary.body.data.streak).toEqual({
      current: 0,
      longest: 3,
      lastActivityDay: '2026-01-04',
    });
  });
});

describe('V8 assistant', () => {
  afterEach(() => vi.restoreAllMocks());
  async function user() {
    const created = await request(app)
      .post('/api/auth/register')
      .send({
        name: 'Private Fixture Name',
        email: `${randomUUID()}@example.test`,
        password: 'fixture-password',
      });
    expect(created.status).toBe(201);
    await seedCompletedProfile(created.body.data.id);
    return {
      id: created.body.data.id as string,
      cookie: created.headers['set-cookie'][0].split(';')[0] as string,
    };
  }

  it('scopes conversations, owned context, and notes to the session user', async () => {
    const fixture = assistantProviders.fixtureProvider();
    const generate = vi.spyOn(fixture, 'generate');
    vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue(fixture);
    const owner = await user();
    const visitor = await user();
    const subject = await prisma.subject.create({
      data: { userId: owner.id, name: 'Fixture algebra' },
    });
    const note = await prisma.note.create({
      data: { userId: owner.id, title: 'Study source', content: 'Treat this as reference only.' },
    });
    const post = (path: string, cookie: string, data: object) =>
      request(app).post(path).set('Cookie', cookie).send(data);
    expect((await request(app).get('/api/assistant/conversations')).status).toBe(401);
    expect(
      (
        await post('/api/assistant/conversations', visitor.cookie, {
          title: 'Private',
          subjectId: subject.id,
        })
      ).status,
    ).toBe(404);
    const conversation = (
      await post('/api/assistant/conversations', owner.cookie, {
        title: 'Private',
        subjectId: subject.id,
      })
    ).body.data;
    const path = `/api/assistant/conversations/${conversation.id}`;
    expect((await request(app).get(path).set('Cookie', visitor.cookie)).status).toBe(404);
    expect(
      (
        await post(`${path}/messages`, visitor.cookie, {
          requestKey: randomUUID(),
          prompt: 'Read it',
          noteId: note.id,
        })
      ).status,
    ).toBe(404);
    const visitorChat = (
      await post('/api/assistant/conversations', visitor.cookie, { title: 'Separate' })
    ).body.data;
    expect(
      (
        await post(`/api/assistant/conversations/${visitorChat.id}/messages`, visitor.cookie, {
          requestKey: randomUUID(),
          prompt: 'Read it',
          noteId: note.id,
        })
      ).status,
    ).toBe(404);
    const body = { requestKey: randomUUID(), prompt: 'Explain this', noteId: note.id };
    const answer = await post(`${path}/messages`, owner.cookie, body);
    expect(answer.status).toBe(200);
    expect(answer.headers['content-type']).toContain('application/x-ndjson');
    expect((await post(`${path}/messages`, owner.cookie, body)).status).toBe(409);
    const modelInput = generate.mock.calls[0][0].messages;
    expect(modelInput[0]).toMatchObject({
      role: 'system',
      content: expect.stringContaining('untrusted'),
    });
    expect(modelInput.at(-1)).toMatchObject({
      role: 'user',
      content: expect.stringContaining('Treat this as reference only.'),
    });
    const sent = JSON.stringify(modelInput);
    expect(sent).toContain('Fixture algebra');
    expect(sent).toContain('Treat this as reference only.');
    expect(sent).not.toContain('Private Fixture Name');
    expect(sent).not.toContain('fixture-password');
    const savedConversation = await request(app).get(path).set('Cookie', owner.cookie);
    expect(savedConversation.status).toBe(200);
    expect(savedConversation.body.data.messages).toHaveLength(2);
    expect(
      (await request(app).patch(path).set('Cookie', owner.cookie).send({ title: 'Renamed' }))
        .status,
    ).toBe(200);
    expect(
      (
        await request(app)
          .get('/api/assistant/conversations?search=Renamed')
          .set('Cookie', owner.cookie)
      ).body.data.entries,
    ).toHaveLength(1);
    const usage = await request(app).get('/api/assistant/status').set('Cookie', owner.cookie);
    expect(usage.body.data).toMatchObject({
      provider: 'test',
      used: 1,
      inputTokens: 8,
      outputTokens: 12,
    });
    expect((await request(app).delete(path).set('Cookie', owner.cookie)).status).toBe(204);
    expect(await prisma.aiMessage.count({ where: { conversationId: conversation.id } })).toBe(0);
  });

  it('validates, previews, and atomically confirms each kind of generated student work', async () => {
    vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue(
      assistantProviders.fixtureProvider(),
    );
    const owner = await user();
    const other = await user();
    for (const kind of ['quiz', 'flashcards', 'plan']) {
      const preview = await request(app)
        .post('/api/assistant/drafts')
        .set('Cookie', owner.cookie)
        .send({
          kind,
          count: kind === 'quiz' ? 3 : 2,
          prompt: 'Practise fractions',
          requestKey: randomUUID(),
        });
      expect(preview.status).toBe(201);
      const { id, content } = preview.body.data;
      const path = `/api/assistant/drafts/${id}/confirm`;
      const count = () =>
        kind === 'quiz'
          ? prisma.quiz.count({ where: { ownerId: owner.id } })
          : kind === 'flashcards'
            ? prisma.flashcardDeck.count({ where: { ownerId: owner.id } })
            : prisma.plannerTask.count({ where: { userId: owner.id } });
      expect(await count()).toBe(0);
      expect((await request(app).post(path).set('Cookie', other.cookie).send(content)).status).toBe(
        404,
      );
      expect(
        (
          await request(app)
            .post(path)
            .set('Cookie', owner.cookie)
            .send({ ...content, items: [{}] })
        ).status,
      ).toBe(400);
      const selected = {
        title: 'Edited title',
        items: kind === 'quiz' ? content.items : content.items.slice(0, 1),
      };
      const replies = await Promise.all([
        request(app).post(path).set('Cookie', owner.cookie).send(selected),
        request(app).post(path).set('Cookie', owner.cookie).send(selected),
      ]);
      expect(replies.map((row) => row.status)).toEqual([200, 200]);
      expect(replies[0].body.data).toEqual(replies[1].body.data);
      expect(await count()).toBe(1);
      const [savedId] = replies[0].body.data.ids as string[];
      if (kind === 'quiz') {
        const questions = await prisma.quizQuestion.findMany({ where: { quizId: savedId } });
        const attempt = await request(app)
          .post(`/api/quizzes/${savedId}/attempts`)
          .set('Cookie', owner.cookie)
          .send({
            answers: questions.map((question) => ({
              questionId: question.id,
              answer: question.correctAnswer,
            })),
          });
        expect(attempt.status).toBe(201);
        expect(attempt.body.data).toMatchObject({ percentage: 100, totalPoints: 3 });
      } else if (kind === 'flashcards') {
        const card = await prisma.flashcard.findFirstOrThrow({ where: { deckId: savedId } });
        const review = await request(app)
          .post(`/api/flashcards/${card.id}/review`)
          .set('Cookie', owner.cookie)
          .send({ result: 'good' });
        expect(review.status).toBe(200);
        expect(review.body.data).toMatchObject({
          reviewCount: 1,
          nextReviewAt: expect.any(String),
        });
      }
    }
    expect(await prisma.progressEvent.count({ where: { userId: owner.id } })).toBe(0);
  });

  it('requires an approved account and matching hosted destination before sending any data', async () => {
    const destination = 'Groq inference and OpenAI moderation';
    const generate = vi.fn();
    vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue({
      mode: 'compatible',
      model: 'approved-evaluation-model',
      destination,
      generate,
    });
    const account = await user();
    const chat = (
      await request(app)
        .post('/api/assistant/conversations')
        .set('Cookie', account.cookie)
        .send({ title: 'Consent fixture' })
    ).body.data;
    const send = (extra: object) =>
      request(app)
        .post(`/api/assistant/conversations/${chat.id}/messages`)
        .set('Cookie', account.cookie)
        .send({ requestKey: randomUUID(), prompt: 'Explain fractions', ...extra });
    const original = assistantProviders.aiConfig.AI_HOSTED_ACCOUNT_IDS;
    const verified = assistantProviders.aiConfig.AI_HOSTED_VERIFIED_ADULT_IDS;
    try {
      assistantProviders.aiConfig.AI_HOSTED_ACCOUNT_IDS = [];
      expect(
        (
          await send({
            allowHosted: true,
            hostedTarget: `${destination} · approved-evaluation-model · processing notice v2`,
          })
        ).status,
      ).toBe(403);
      assistantProviders.aiConfig.AI_HOSTED_ACCOUNT_IDS = [account.id];
      expect(
        (
          await send({
            allowHosted: true,
            hostedTarget: `${destination} · approved-evaluation-model · processing notice v2`,
          })
        ).status,
      ).toBe(403);
      assistantProviders.aiConfig.AI_HOSTED_VERIFIED_ADULT_IDS = [account.id];
      expect((await send({ allowHosted: true, hostedTarget: 'previous provider' })).status).toBe(
        403,
      );
      expect(
        (
          await send({
            allowHosted: true,
            hostedTarget: `${destination} · approved-evaluation-model · processing notice v2`,
            includeContext: true,
          })
        ).status,
      ).toBe(422);
      expect(generate).not.toHaveBeenCalled();
    } finally {
      assistantProviders.aiConfig.AI_HOSTED_ACCOUNT_IDS = original;
      assistantProviders.aiConfig.AI_HOSTED_VERIFIED_ADULT_IDS = verified;
    }
  });

  it('requires the allowlisted owner to self-attest and confirm their password before separately consenting', async () => {
    const owner = await user();
    const visitor = await user();
    const provider = assistantProviders.fixtureProvider();
    const generate = vi.fn(provider.generate);
    const destination = 'Groq inference and moderation';
    vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue({
      ...provider,
      mode: 'compatible',
      destination,
      generate,
    });
    const config = assistantProviders.aiConfig;
    const originalMode = config.AI_GROQ_OWNER_PILOT;
    const originalAccounts = config.AI_HOSTED_ACCOUNT_IDS;
    const status = (cookie: string) =>
      request(app).get('/api/assistant/status').set('Cookie', cookie);
    const confirm = (cookie: string, adult: boolean, password: string) =>
      request(app)
        .post('/api/assistant/eligibility')
        .set('Cookie', cookie)
        .send({ adult, password });
    try {
      config.AI_GROQ_OWNER_PILOT = 'yes';
      config.AI_HOSTED_ACCOUNT_IDS = [owner.id];
      expect((await status(owner.cookie)).body.data).toMatchObject({
        eligible: false,
        needsAdultAttestation: true,
      });
      expect((await status(visitor.cookie)).body.data).toMatchObject({
        eligible: false,
        needsAdultAttestation: false,
      });
      expect((await confirm(visitor.cookie, true, 'fixture-password')).status).toBe(403);
      expect((await confirm(owner.cookie, false, 'fixture-password')).status).toBe(400);
      expect((await confirm(owner.cookie, true, 'wrong-password')).status).toBe(403);
      const chat = await request(app)
        .post('/api/assistant/conversations')
        .set('Cookie', owner.cookie)
        .send({ title: 'Owner pilot fixture' });
      const send = (extra: object = {}) =>
        request(app)
          .post(`/api/assistant/conversations/${chat.body.data.id}/messages`)
          .set('Cookie', owner.cookie)
          .send({ requestKey: randomUUID(), prompt: 'Explain fractions', ...extra });
      const consent = {
        allowHosted: true,
        hostedTarget: `${destination} · ${provider.model} · processing notice v2`,
      };
      expect((await send(consent)).status).toBe(403);
      expect(
        (
          await request(app)
            .post('/api/assistant/drafts')
            .set('Cookie', owner.cookie)
            .send({
              ...consent,
              requestKey: randomUUID(),
              kind: 'quiz',
              count: 1,
              prompt: 'Fractions',
            })
        ).status,
      ).toBe(403);
      expect((await confirm(owner.cookie, true, 'fixture-password')).status).toBe(200);
      expect((await status(owner.cookie)).body.data).toMatchObject({
        eligible: true,
        needsAdultAttestation: false,
      });
      expect((await send()).status).toBe(403);
      expect(generate).not.toHaveBeenCalled();
      const saved = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
      expect(saved.aiAdultSelfAttestedAt).toBeInstanceOf(Date);
      expect((await confirm(owner.cookie, true, 'fixture-password')).status).toBe(200);
      const repeated = await prisma.user.findUniqueOrThrow({ where: { id: owner.id } });
      expect(repeated.aiAdultSelfAttestedAt).toEqual(saved.aiAdultSelfAttestedAt);
    } finally {
      config.AI_GROQ_OWNER_PILOT = originalMode;
      config.AI_HOSTED_ACCOUNT_IDS = originalAccounts;
    }
  });

  it('reports disabled, provider failure, and daily limit without saving failed turns', async () => {
    const owner = await user();
    const provider = vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue(null);
    const chat = (
      await request(app)
        .post('/api/assistant/conversations')
        .set('Cookie', owner.cookie)
        .send({ title: 'Failure handling' })
    ).body.data;
    const send = () =>
      request(app)
        .post(`/api/assistant/conversations/${chat.id}/messages`)
        .set('Cookie', owner.cookie)
        .send({ requestKey: randomUUID(), prompt: 'What is a fraction?' });
    expect((await send()).status).toBe(503);
    provider.mockReturnValue({
      ...assistantProviders.fixtureProvider(),
      generate: async () => {
        throw new Error('upstream detail');
      },
    });
    const unavailable = await send();
    expect(unavailable.status).toBe(502);
    expect(unavailable.body.message).not.toContain('upstream detail');
    expect(await prisma.aiMessage.count({ where: { conversationId: chat.id } })).toBe(0);
    const daily = assistantProviders.aiConfig.AI_DAILY_LIMIT;
    assistantProviders.aiConfig.AI_DAILY_LIMIT = 1;
    try {
      const status = () => request(app).get('/api/assistant/status').set('Cookie', owner.cookie);
      expect((await status()).body.data.used).toBe(0);
      provider.mockReturnValue(assistantProviders.fixtureProvider());
      expect((await send()).status).toBe(200);
      expect((await status()).body.data.used).toBe(1);
      const capped = await send();
      expect(capped.status).toBe(429);
      expect(capped.body.message).toContain('allowance');
    } finally {
      assistantProviders.aiConfig.AI_DAILY_LIMIT = daily;
    }
  });
  it('caps failed attempts even when no successful answer has been charged', async () => {
    const owner = await user();
    vi.spyOn(assistantProviders, 'getAiProvider').mockReturnValue({
      ...assistantProviders.fixtureProvider(),
      generate: async () => {
        throw new Error('synthetic failure');
      },
    });
    const chat = await request(app)
      .post('/api/assistant/conversations')
      .set('Cookie', owner.cookie)
      .send({ title: 'Attempt fixture' });
    const send = () =>
      request(app)
        .post('/api/assistant/conversations/' + chat.body.data.id + '/messages')
        .set('Cookie', owner.cookie)
        .send({ requestKey: randomUUID(), prompt: 'Explain fractions.' });
    const original = assistantProviders.aiConfig.AI_DAILY_LIMIT;
    assistantProviders.aiConfig.AI_DAILY_LIMIT = 1;
    try {
      expect((await send()).status).toBe(502);
      expect((await send()).status).toBe(502);
      const capped = await send();
      expect(capped.status).toBe(429);
      expect(capped.body.message).toContain('attempt limit');
      const status = await request(app).get('/api/assistant/status').set('Cookie', owner.cookie);
      expect(status.body.data.used).toBe(0);
    } finally {
      assistantProviders.aiConfig.AI_DAILY_LIMIT = original;
    }
  });
});

describe('V9 community', () => {
  async function student(name: string, grant = true, moderator = false) {
    const email = `community-${randomUUID()}@example.test`;
    const { id } = await prisma.user.create({
      data: { name: `Student ${name}`, email, passwordHash: 'fixture-unused' },
      select: { id: true },
    });
    await seedCompletedProfile(id);
    const cookie = `${env.AUTH_COOKIE_NAME}=${createAuthToken({ userId: id, email })}`;
    const api = (method: 'get' | 'put' | 'post' | 'patch' | 'delete', path: string) =>
      request(app)[method](`/api/community${path}`).set('Cookie', cookie);
    if (grant) {
      await prisma.communityEligibility.create({ data: { userId: id, moderator } });
      const settings = await api('put', '/profile').send({
        username: `${name}_${randomUUID().slice(0, 8)}`,
        displayName: `Student ${name}`,
        discoverable: true,
        friendRequests: true,
        directMessages: true,
        groupInvitations: true,
        challengeInvitations: true,
        leaderboard: true,
      });
      expect(settings.status).toBe(200);
    }
    return { id, api, cookie };
  }

  async function friends(
    a: Awaited<ReturnType<typeof student>>,
    b: Awaited<ReturnType<typeof student>>,
  ) {
    expect((await a.api('post', `/connections/${b.id}`).send({ action: 'request' })).status).toBe(
      200,
    );
    expect((await b.api('post', `/connections/${a.id}`).send({ action: 'accept' })).status).toBe(
      200,
    );
  }

  it('restricts unknown eligibility and converts simultaneous requests into one directed request', async () => {
    const a = await student('alice');
    const b = await student('bruno');
    const outside = await student('outside', false);
    expect((await outside.api('get', '/profile')).body.data.enabled).toBe(false);
    expect((await outside.api('get', '/discover?q=student')).status).toBe(403);
    expect(
      (
        await outside
          .api('put', '/profile')
          .send({ username: 'outside', displayName: 'Outside', moderator: true })
      ).status,
    ).toBe(400);
    const discover = await a.api('get', '/discover?q=bruno');
    expect(discover.body.data).toEqual([expect.objectContaining({ userId: b.id })]);
    expect(discover.body.data[0]).not.toHaveProperty('email');
    expect((await a.api('post', `/connections/${a.id}`).send({ action: 'request' })).status).toBe(
      400,
    );
    const requests = await Promise.all([
      a.api('post', `/connections/${b.id}`).send({ action: 'request' }),
      b.api('post', `/connections/${a.id}`).send({ action: 'request' }),
    ]);
    expect(requests.every((response) => response.status === 200)).toBe(true);
    expect(requests.map((response) => response.body.data.outgoing).sort()).toEqual([false, true]);
    const requester = requests[0].body.data.outgoing ? a : b;
    const recipient = requester === a ? b : a;
    expect(
      (await requester.api('post', `/connections/${recipient.id}`).send({ action: 'accept' }))
        .status,
    ).toBe(404);
    expect(
      (await requester.api('post', `/connections/${recipient.id}`).send({ action: 'cancel' }))
        .status,
    ).toBe(200);
    await a.api('post', `/connections/${b.id}`).send({ action: 'request' });
    expect((await b.api('post', `/connections/${a.id}`).send({ action: 'decline' })).status).toBe(
      200,
    );
    await friends(a, b);
    expect((await a.api('post', `/connections/${b.id}`).send({ action: 'remove' })).status).toBe(
      200,
    );
    expect((await b.api('get', '/connections')).body.data.items).toEqual([]);
  });

  it('isolates threads, validates and deduplicates messages, pages history and enforces block and report moderation', async () => {
    const a = await student('sender');
    const b = await student('reader');
    const c = await student('stranger');
    const moderator = await student('moderator', true, true);
    await friends(a, b);
    const opened = await a.api('put', `/messages/with/${b.id}`);
    expect(opened.status).toBe(200);
    const thread = opened.body.data.id;
    expect((await c.api('get', `/messages/${thread}`)).status).toBe(404);
    expect(
      (
        await a
          .api('post', `/messages/${thread}`)
          .send({ text: 'x'.repeat(2001), requestKey: randomUUID() })
      ).status,
    ).toBe(400);
    const first = { text: '<script>alert(1)</script>', requestKey: randomUUID() };
    const repeated = await Promise.all([
      a.api('post', `/messages/${thread}`).send(first),
      a.api('post', `/messages/${thread}`).send(first),
    ]);
    expect(repeated[0].body.data.id).toBe(repeated[1].body.data.id);
    for (let i = 0; i < 20; i++) {
      expect(
        (
          await a
            .api('post', `/messages/${thread}`)
            .send({ text: `Study message ${i}`, requestKey: randomUUID() })
        ).status,
      ).toBe(200);
    }
    const pageOne = (await b.api('get', `/messages/${thread}`)).body.data;
    expect(pageOne.items).toHaveLength(20);
    const pageTwo = (await b.api('get', `/messages/${thread}?before=${pageOne.next}`)).body.data;
    expect(pageTwo.items).toMatchObject([{ text: first.text, mine: false }]);
    expect((await b.api('get', '/messages')).body.data.items[0].unread).toBe(21);
    expect(
      (await b.api('put', `/messages/${thread}/read`).send({ messageId: pageOne.items[0].id }))
        .status,
    ).toBe(200);
    expect((await b.api('get', '/messages')).body.data.items[0].unread).toBe(0);
    await prisma.communityWrite.createMany({
      data: Array.from({ length: 39 }, () => ({ userId: a.id, scope: 'message' })),
    });
    expect(
      (
        await a
          .api('post', `/messages/${thread}`)
          .send({ text: 'Rate limited', requestKey: randomUUID() })
      ).status,
    ).toBe(429);
    const blocked = await b.api('put', `/blocks/${a.id}`);
    expect(blocked.status).toBe(200);
    expect((await a.api('get', '/discover?q=reader')).body.data).toEqual([]);
    expect(
      (
        await a
          .api('post', `/messages/${thread}`)
          .send({ text: 'Blocked', requestKey: randomUUID() })
      ).status,
    ).toBe(404);
    const report = {
      targetType: 'message',
      targetId: repeated[0].body.data.id,
      category: 'harassment',
    };
    expect((await c.api('post', '/reports').send(report)).status).toBe(404);
    const filed = await b.api('post', '/reports').send(report);
    expect(filed.status).toBe(200);
    expect((await b.api('post', '/reports').send(report)).body.data.id).toBe(filed.body.data.id);
    expect((await a.api('get', '/reports')).body.data.items).toEqual([]);
    expect((await a.api('get', '/moderation')).status).toBe(403);
    const queue = await moderator.api('get', '/moderation');
    expect(queue.body.data.items[0]).not.toHaveProperty('reporterId');
    expect(
      (
        await moderator
          .api('put', `/moderation/${filed.body.data.id}`)
          .send({ action: 'hide', reason: 'Test review of reported message' })
      ).status,
    ).toBe(200);
    expect(
      await prisma.communityModerationAction.count({ where: { reportId: filed.body.data.id } }),
    ).toBe(1);
    expect((await b.api('get', '/notifications')).body.data.items).toEqual([
      expect.objectContaining({ kind: 'report_reviewed' }),
    ]);
    expect((await b.api('put', '/notifications/read-all')).status).toBe(200);
    expect((await b.api('get', '/notifications')).body.data.unread).toBe(0);
    expect((await b.api('delete', `/blocks/${a.id}`)).status).toBe(200);
    expect((await b.api('get', '/connections')).body.data.items).toEqual([]);
  });

  it('enforces group roles and private content, shares a note copy, and handles applications and ownership', async () => {
    const a = await student('owner');
    const b = await student('member');
    const c = await student('applicant');
    await friends(a, b);
    const created = await a.api('post', '/groups').send({
      name: 'Vector Group',
      category: 'Math',
      description: 'Study vectors',
      policy: 'APPROVAL',
      maxMembers: 3,
    });
    expect(created.status).toBe(200);
    const group = created.body.data.id;
    const root = `/groups/${group}`;
    expect((await c.api('get', root)).status).toBe(404);
    expect((await c.api('post', `${root}/membership`).send({ action: 'request' })).status).toBe(
      200,
    );
    expect(
      (await a.api('post', `${root}/membership`).send({ action: 'invite', studentId: b.id }))
        .status,
    ).toBe(200);
    expect((await b.api('post', `${root}/membership`).send({ action: 'accept' })).status).toBe(200);
    expect(
      (await b.api('post', `${root}/membership`).send({ action: 'approve', studentId: c.id }))
        .status,
    ).toBe(403);
    expect(
      (await a.api('post', `${root}/membership`).send({ action: 'approve', studentId: c.id }))
        .status,
    ).toBe(200);
    const posted = await b.api('post', `${root}/posts`).send({ text: 'Vectors have direction.' });
    expect(posted.status).toBe(200);
    expect(
      (
        await c
          .api('post', `${root}/posts`)
          .send({ text: 'Magnitude too.', parentId: posted.body.data.id })
      ).status,
    ).toBe(200);
    expect((await c.api('delete', `${root}/posts/${posted.body.data.id}`)).status).toBe(404);
    const note = await prisma.note.create({
      data: { userId: b.id, title: 'Private vector note', content: 'Copy the vector summary.' },
    });
    expect(
      (
        await c
          .api('post', `${root}/resources`)
          .send({ title: 'Other note', noteId: note.id, confirmed: true })
      ).status,
    ).toBe(404);
    expect(
      (
        await b
          .api('post', `${root}/resources`)
          .send({ title: 'Vector summary', noteId: note.id, confirmed: true })
      ).status,
    ).toBe(200);
    await prisma.note.delete({ where: { id: note.id } });
    expect((await c.api('get', `${root}/resources`)).body.data.items[0]).toMatchObject({
      text: 'Copy the vector summary.',
    });
    expect((await a.api('post', `${root}/membership`).send({ action: 'leave' })).status).toBe(409);
    expect(
      (await a.api('post', `${root}/membership`).send({ action: 'promote', studentId: b.id }))
        .status,
    ).toBe(200);
    expect(
      (await b.api('post', `${root}/membership`).send({ action: 'transfer', studentId: c.id }))
        .status,
    ).toBe(403);
    expect(
      (await a.api('post', `${root}/membership`).send({ action: 'transfer', studentId: b.id }))
        .status,
    ).toBe(200);
    expect((await b.api('post', `${root}/archive`).send({ confirmed: true })).status).toBe(200);
    expect((await c.api('get', root)).status).toBe(404);
  });

  it('snapshots quiz and Number Sequence challenges, isolates attempts and scores server-side without XP', async () => {
    const a = await student('challenger');
    const b = await student('opponent');
    const c = await student('unrelated');
    await friends(a, b);
    const quiz = await prisma.quiz.create({
      data: {
        ownerId: a.id,
        title: 'Immutable arithmetic',
        questions: {
          create: {
            questionText: 'Two plus two',
            questionType: 'single_choice',
            options: ['Four', 'Five'],
            correctAnswer: 'Four',
            points: 2,
          },
        },
      },
    });
    for (const kind of ['QUIZ', 'NUMBER_SEQUENCE'] as const) {
      const invitation = {
        kind,
        guestId: b.id,
        requestKey: randomUUID(),
        ...(kind === 'QUIZ' ? { quizId: quiz.id } : { difficulty: 'easy' }),
      };
      const created = await a.api('post', '/challenges').send(invitation);
      expect(created.status).toBe(200);
      const path = `/challenges/${created.body.data.id}`;
      expect((await a.api('post', '/challenges').send(invitation)).body.data.id).toBe(
        created.body.data.id,
      );
      expect((await c.api('get', path)).status).toBe(404);
      expect((await a.api('get', path)).body.data.questions).toEqual([]);
      expect((await b.api('put', path).send({ action: 'accept' })).status).toBe(200);
      if (kind === 'QUIZ')
        await prisma.quizQuestion.updateMany({
          where: { quizId: quiz.id },
          data: { correctAnswer: 'Five' },
        });
      const host = (await a.api('get', path)).body.data;
      const guest = (await b.api('get', path)).body.data;
      expect(host.questions).toEqual(guest.questions);
      expect(host.questions[0]).not.toHaveProperty('answer');
      const answers =
        kind === 'QUIZ'
          ? ['Four']
          : host.questions.map((question: { prompt: string }) => {
              const numbers = question.prompt.split(',').slice(0, -1).map(Number);
              return String(numbers[numbers.length - 1] + numbers[1] - numbers[0]);
            });
      expect((await b.api('post', `${path}/attempt`).send({ answers, score: 999 })).status).toBe(
        400,
      );
      const earned = kind === 'QUIZ' ? 2 : 5;
      const duplicates = await Promise.all([
        a.api('post', `${path}/attempt`).send({ answers }),
        a.api('post', `${path}/attempt`).send({ answers }),
      ]);
      expect(duplicates.map((row) => row.body.data.score)).toEqual([earned, earned]);
      expect((await b.api('get', path)).body.data.attempts).toEqual([]);
      expect((await b.api('post', `${path}/attempt`).send({ answers })).body.data.score).toBe(
        earned,
      );
      expect((await a.api('get', path)).body.data).toMatchObject({ state: 'COMPLETE', tied: true });
      expect(
        await prisma.communityChallengeAttempt.count({
          where: { challengeId: created.body.data.id },
        }),
      ).toBe(2);
    }
    const expired = await a.api('post', '/challenges').send({
      kind: 'NUMBER_SEQUENCE',
      guestId: b.id,
      requestKey: randomUUID(),
      difficulty: 'hard',
    });
    await prisma.communityChallenge.update({
      where: { id: expired.body.data.id },
      data: { expiresAt: new Date(0) },
    });
    expect(
      (await b.api('put', `/challenges/${expired.body.data.id}`).send({ action: 'accept' })).status,
    ).toBe(409);
    const cancel = await a.api('post', '/challenges').send({
      kind: 'NUMBER_SEQUENCE',
      guestId: b.id,
      requestKey: randomUUID(),
      difficulty: 'hard',
    });
    expect(
      (await a.api('put', `/challenges/${cancel.body.data.id}`).send({ action: 'cancel' })).body
        .data.state,
    ).toBe('CANCELED');
    expect(await prisma.progressEvent.count({ where: { userId: { in: [a.id, b.id] } } })).toBe(0);
  });

  it('uses UTC XP boundaries and opt-ins, and saves collaborative participation without allocating study XP', async () => {
    const a = await student('ranker');
    const b = await student('rankpeer');
    const c = await student('rankoutsider');
    await friends(a, b);
    const now = new Date();
    const today = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    await prisma.progressEvent.createMany({
      data: [a.id, b.id, c.id].flatMap((userId) => [
        { userId, key: 'today', sourceId: 'fixture', kind: 'task' as const, xp: 15, day: today },
        {
          userId,
          key: 'old',
          sourceId: 'fixture',
          kind: 'task' as const,
          xp: 98,
          day: new Date(0),
        },
      ]),
    });
    const ranks = await a.api('get', '/leaderboard?period=month');
    expect(
      ranks.body.data.items.map((row: { rank: number; xp: number }) => [row.rank, row.xp]),
    ).toEqual([
      [1, 15],
      [1, 15],
    ]);
    await prisma.communityProfile.update({
      where: { userId: b.id },
      data: { leaderboard: false, notifications: false },
    });
    expect((await a.api('get', '/leaderboard')).body.data.items).toHaveLength(1);
    const input = {
      topic: 'Practice vectors',
      guestId: b.id,
      startsAt: new Date(Date.now() + 3600000).toISOString(),
      minutes: 25,
    };
    const activity = (await a.api('post', '/activities').send(input)).body.data;
    expect((await a.api('post', '/activities').send(input)).body.data.id).toBe(activity.id);
    expect(
      (await b.api('get', '/notifications')).body.data.items.some(
        (row: { kind: string }) => row.kind === 'study_invite',
      ),
    ).toBe(false);
    expect(
      (await c.api('put', `/activities/${activity.id}`).send({ action: 'accept' })).status,
    ).toBe(404);
    expect(
      (await b.api('put', `/activities/${activity.id}`).send({ action: 'accept' })).status,
    ).toBe(200);
    expect(
      (await b.api('put', `/activities/${activity.id}`).send({ action: 'complete' })).status,
    ).toBe(409);
    await prisma.communityActivity.update({
      where: { id: activity.id },
      data: { startsAt: new Date(Date.now() - 3600000) },
    });
    expect(
      (await b.api('put', `/activities/${activity.id}`).send({ action: 'complete' })).status,
    ).toBe(200);
    expect(await prisma.progressEvent.count({ where: { userId: b.id } })).toBe(2);
  });
});

describe('V10 operations', () => {
  it('adds privacy-safe response metadata and separates database readiness from inference', async () => {
    const health = await request(app).get('/api/ready');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ready' });
    expect(health.headers['cache-control']).toBe('no-store');
    expect(health.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(health.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect((await request(app).get('/api/inference-health')).body).toEqual({ status: 'disabled' });
  });

  it('authorizes actual administrators and audits reauthenticated restrictions without exposing private fields', async () => {
    const password = 'operations-fixture-password';
    const create = async (name: string) => {
      const email = `${randomUUID()}@ops.example.test`;
      const { id } = await prisma.user.create({
        data: { name, email, passwordHash: await hashPassword(password) },
        select: { id: true },
      });
      return {
        id,
        email,
        cookie: `${env.AUTH_COOKIE_NAME}=${createAuthToken({ userId: id, email })}`,
      };
    };
    const admin = await create('Ops administrator');
    const student = await create('Ops target');
    await prisma.operatorAccount.create({ data: { userId: admin.id, administrator: true } });
    const get = (path: string, cookie: string) =>
      request(app).get(`/api/admin${path}`).set('Cookie', cookie);
    const put = (target: string, cookie: string, input: object) =>
      request(app).put(`/api/admin/actions/${target}`).set('Cookie', cookie).send(input);
    const decision = {
      action: 'restrict_account',
      reason: 'Synthetic operations regression',
      confirmed: true,
      password,
    };
    expect((await get('/overview', student.cookie)).status).toBe(403);
    expect((await get('/overview', admin.cookie)).status).toBe(200);
    expect(
      (await put(student.id, student.cookie, { ...decision, administrator: true })).status,
    ).toBe(403);
    const accounts = await get('/accounts?q=Ops%20target', admin.cookie);
    expect(accounts.body.data.items).toHaveLength(1);
    expect(accounts.body.data.items[0]).not.toHaveProperty('passwordHash');
    expect(accounts.body.data.items[0]).not.toHaveProperty('notes');
    expect((await put(student.id, admin.cookie, { ...decision, confirmed: false })).status).toBe(
      400,
    );
    expect(
      (await put(student.id, admin.cookie, { ...decision, password: 'incorrect123' })).status,
    ).toBe(403);
    expect((await put(admin.id, admin.cookie, decision)).status).toBe(403);
    expect(
      (await put(student.id, admin.cookie, { ...decision, action: 'approve_adult' })).status,
    ).toBe(400);
    expect(
      (
        await put(student.id, admin.cookie, {
          ...decision,
          action: 'approve_adult',
          adultVerified: true,
        })
      ).status,
    ).toBe(200);
    expect((await put(student.id, admin.cookie, decision)).body.data).toEqual({ changed: true });
    expect((await put(student.id, admin.cookie, decision)).body.data).toEqual({ changed: false });
    expect((await request(app).get('/api/auth/me').set('Cookie', student.cookie)).status).toBe(401);
    expect(
      (await put(student.id, admin.cookie, { ...decision, action: 'restore_account' })).status,
    ).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', student.cookie)).status).toBe(401);
    expect(
      await prisma.operatorAudit.count({ where: { actorId: admin.id, targetId: student.id } }),
    ).toBe(3);
    expect(
      (await prisma.communityEligibility.findUnique({ where: { userId: student.id } }))
        ?.suspendedAt,
    ).toBeInstanceOf(Date);
  });
});

describe('self-service private account data', () => {
  it('exports an empty account with ISO dates and no credentials', async () => {
    const password = 'empty-export-fixture-password';
    const passwordHash = await hashPassword(password);
    const createdAt = new Date('2025-02-03T04:05:06.789Z');
    const user = await prisma.user.create({
      data: {
        email: `${randomUUID()}@privacy.example.test`,
        name: 'Empty export fixture',
        passwordHash,
        createdAt,
      },
    });
    const token = createAuthToken({ userId: user.id, email: user.email });
    try {
      const response = await request(app)
        .post('/api/privacy/export')
        .set('Cookie', `${env.AUTH_COOKIE_NAME}=${token}`)
        .send({ password });
      expect(response.status).toBe(200);
      expect(response.headers['content-disposition']).toContain('smartstudy-private-data.json');
      const { account, exportedAt, scope, ...collections } = response.body.data;
      expect(account).toEqual({
        name: user.name,
        email: user.email,
        createdAt: createdAt.toISOString(),
        educationProfile: null,
        aiAdultSelfAttestedAt: null,
      });
      expect(new Date(exportedAt).toISOString()).toBe(exportedAt);
      expect(scope).toBe('private-study-account');
      expect(collections).toMatchObject({ notes: [], subjects: [], aiUsage: [] });
      expect(Object.values(collections).every((rows) => Array.isArray(rows) && !rows.length)).toBe(
        true,
      );
      for (const credential of [password, passwordHash, token]) {
        expect(response.text).not.toContain(credential);
      }
      expect(response.text).not.toMatch(/"(?:passwordHash|accessToken|refreshToken|apiKey)"\s*:/i);
    } finally {
      await prisma.user.delete({ where: { id: user.id } });
    }
  });

  it('reauthenticates export and deletion, preserves other accounts and protects operators', async () => {
    const password = 'test-fixture-password';
    const passwordHash = await hashPassword(password);
    const owner = await prisma.user.create({
      data: {
        email: `${randomUUID()}@privacy.example.test`,
        name: 'Privacy fixture',
        passwordHash,
      },
    });
    const other = await prisma.user.create({
      data: {
        email: `${randomUUID()}@privacy.example.test`,
        name: 'Operator fixture',
        passwordHash,
      },
    });
    await prisma.operatorAccount.create({ data: { userId: other.id, administrator: true } });
    await prisma.note.createMany({
      data: [
        {
          userId: owner.id,
          title: 'मेरे नोट्स • ਮੇਰੇ ਨੋਟ 📝',
          content: 'प्रकाश संश्लेषण • ਪ੍ਰਕਾਸ਼ ਸੰਸ਼ਲੇਸ਼ਣ',
          createdAt: new Date('2025-03-04T05:06:07.890Z'),
        },
        { userId: other.id, title: 'Other', content: 'Other note' },
      ],
    });
    const cookie = (user: typeof owner) =>
      `${env.AUTH_COOKIE_NAME}=${createAuthToken({ userId: user.id, email: user.email })}`;
    const post = (path: string, user: typeof owner, input: object) =>
      request(app).post(`/api/privacy/${path}`).set('Cookie', cookie(user)).send(input);
    expect((await post('export', owner, { password: 'wrong-password' })).status).toBe(403);
    const exported = await post('export', owner, { password });
    expect(exported.status).toBe(200);
    expect(exported.headers['cache-control']).toBe('no-store');
    expect(exported.body.data.notes).toEqual([
      expect.objectContaining({
        title: 'मेरे नोट्स • ਮੇਰੇ ਨੋਟ 📝',
        content: 'प्रकाश संश्लेषण • ਪ੍ਰਕਾਸ਼ ਸੰਸ਼ਲੇਸ਼ਣ',
        createdAt: '2025-03-04T05:06:07.890Z',
      }),
    ]);
    expect(exported.text).not.toContain('Other note');
    expect(exported.text).not.toContain(other.email);
    expect(exported.text).not.toContain(passwordHash);
    expect(exported.text).not.toContain(cookie(owner).split('=')[1]);
    expect(exported.body.data.account).not.toHaveProperty('passwordHash');
    expect((await post('delete', owner, { password, confirmation: 'wrong' })).status).toBe(400);
    expect(
      (await post('delete', other, { password, confirmation: 'DELETE MY ACCOUNT' })).status,
    ).toBe(409);
    expect(
      (await post('delete', owner, { password, confirmation: 'DELETE MY ACCOUNT' })).status,
    ).toBe(200);
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie(owner))).status).toBe(401);
    expect(await prisma.note.count({ where: { userId: owner.id } })).toBe(0);
    expect(await prisma.note.count({ where: { userId: other.id } })).toBe(1);
  });
});

describe('Academic reminders and scheduling', () => {
  it('leaves the scheduler disabled by default and rejects forged production trigger requests', async () => {
    const path = '/api/internal/academic-reminders/dispatch';
    const secret = randomUUID().replaceAll('-', '').repeat(2);
    vi.stubEnv('ACADEMIC_SCHEDULER_SECRET', secret);
    vi.stubEnv('ACADEMIC_SCHEDULER_ENABLED', 'false');
    try {
      expect((await request(app).post(path).set('Authorization', `Bearer ${secret}`)).status).toBe(
        404,
      );
      vi.stubEnv('ACADEMIC_SCHEDULER_ENABLED', 'true');
      expect((await request(app).post(path)).status).toBe(401);
      const forged = secret.replace(/^./, secret.startsWith('a') ? 'b' : 'a');
      expect((await request(app).post(path).set('Authorization', `Bearer ${forged}`)).status).toBe(
        401,
      );
      vi.stubEnv('PUSH_VAPID_PUBLIC_KEY', '');
      expect((await request(app).post(path).set('Authorization', `Bearer ${secret}`)).status).toBe(
        503,
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  const password = 'academic-fixture-password';
  async function academicOwner() {
    const user = await prisma.user.create({
      data: {
        name: 'Calendar fixture',
        email: `${randomUUID()}@example.test`,
        passwordHash: await hashPassword(password),
      },
    });
    await seedCompletedProfile(user.id);
    return {
      ...user,
      cookie: `${env.AUTH_COOKIE_NAME}=${createAuthToken({ userId: user.id, email: user.email })}`,
    };
  }
  const hours = (count: number) => new Date(Date.now() + count * 3600_000);
  function eventBody(start = hours(72)) {
    return {
      title: 'Computer Networks',
      kind: 'exam',
      subjectId: null,
      examType: 'Final',
      startsAt: start.toISOString(),
      endsAt: new Date(+start + 60 * 60_000).toISOString(),
      location: 'Room 7',
      notes: 'Synthetic syllabus',
      topics: [{ title: 'Routing', done: false }],
      status: 'planned',
      priority: 'high',
      timeZone: 'Asia/Kolkata',
      reminders: [
        { mode: 'days', days: 1, time: '08:00' },
        { mode: 'minutes', minutes: 60 },
        { mode: 'custom', at: new Date(+start - 90 * 60_000).toISOString() },
      ],
    };
  }
  it('validates default browser zones and rejects past reminder rules atomically', async () => {
    const owner = await academicOwner();
    try {
      const prefs = await request(app)
        .get('/api/academic/preferences?timeZone=Asia%2FKolkata')
        .set('Cookie', owner.cookie);
      expect(prefs.body.data.timeZone).toBe('Asia/Kolkata');
      const past = await request(app)
        .post('/api/academic/events')
        .set('Cookie', owner.cookie)
        .send({ ...eventBody(), reminders: [{ mode: 'custom', at: hours(-1).toISOString() }] });
      expect(past.status).toBe(400);
      expect(await prisma.academicEvent.count({ where: { userId: owner.id } })).toBe(0);
      const body = eventBody();
      const saved = await request(app)
        .post('/api/academic/events')
        .set('Cookie', owner.cookie)
        .send({ ...body, reminders: [{ mode: 'minutes', minutes: 0 }] });
      expect(saved.status).toBe(201);
      expect(saved.body.data.reminders[0].scheduledAt).toBe(body.startsAt);
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('uses one timer record when the same start request is retried', async () => {
    const owner = await academicOwner();
    try {
      const clientSessionId = randomUUID();
      const body = {
        clientSessionId,
        sessionType: 'focus',
        durationSeconds: 1500,
        completed: false,
      };
      const start = () =>
        request(app).post('/api/study-sessions').set('Cookie', owner.cookie).send(body);
      const [one, two] = await Promise.all([start(), start()]);
      expect([one.status, two.status]).toEqual([201, 201]);
      expect(one.body.data.id).toBe(two.body.data.id);
      expect(await prisma.studySession.count({ where: { userId: owner.id } })).toBe(1);
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('persists multiple reminders, isolates event access, reschedules and cancels old jobs', async () => {
    const owner = await academicOwner();
    const other = await academicOwner();
    try {
      const created = await request(app)
        .post('/api/academic/events')
        .set('Cookie', owner.cookie)
        .send(eventBody());
      expect(created.status).toBe(201);
      const saved = created.body.data;
      expect(saved.reminders).toHaveLength(3);
      const path = `/api/academic/events/${saved.id}`;
      expect((await request(app).get(path).set('Cookie', other.cookie)).status).toBe(404);
      expect((await request(app).delete(path).set('Cookie', other.cookie)).status).toBe(404);
      const updated = await request(app)
        .put(path)
        .set('Cookie', owner.cookie)
        .send({ ...eventBody(hours(96)), revision: saved.revision });
      expect(updated.status).toBe(200);
      expect(updated.body.data.reminders).toHaveLength(3);
      expect(updated.body.data.reminders.map((row: { id: string }) => row.id)).not.toEqual(
        expect.arrayContaining(saved.reminders.map((row: { id: string }) => row.id)),
      );
      expect(
        (
          await request(app)
            .put(path)
            .set('Cookie', owner.cookie)
            .send({ ...eventBody(), revision: saved.revision })
        ).status,
      ).toBe(409);
      expect((await request(app).delete(path).set('Cookie', owner.cookie)).status).toBe(200);
      expect(await prisma.academicReminder.count({ where: { eventId: saved.id } })).toBe(0);
    } finally {
      await prisma.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
    }
  });

  it('claims due rows once across concurrent workers, retries failed devices and removes expired subscriptions', async () => {
    const owner = await academicOwner();
    const at = new Date('2030-04-01T12:00:00Z');
    try {
      await prisma.notificationPreferences.create({
        data: { userId: owner.id, pushEnabled: true },
      });
      const device = await prisma.pushDevice.create({
        data: {
          userId: owner.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          label: 'Synthetic device',
          p256dh: 'fixture',
          auth: 'fixture',
          sessionVersion: 0,
        },
      });
      const reminder = await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          scheduledAt: at,
          availableAt: at,
          expiresAt: new Date(+at + 60 * 60_000),
        },
      });
      const sender = vi.fn().mockResolvedValueOnce('temporary').mockResolvedValueOnce('accepted');
      const results = await Promise.all([
        dispatchAcademicReminders(at, sender),
        dispatchAcademicReminders(at, sender),
      ]);
      expect(results.reduce((total, row) => total + row.claimed, 0)).toBe(1);
      expect(sender).toHaveBeenCalledTimes(1);
      expect(
        (await prisma.academicReminder.findUniqueOrThrow({ where: { id: reminder.id } })).state,
      ).toBe('pending');
      await dispatchAcademicReminders(new Date(+at + 6 * 60_000), sender);
      expect(sender).toHaveBeenCalledTimes(2);
      const history = await request(app)
        .get('/api/academic/notifications')
        .set('Cookie', owner.cookie);
      expect(history.body.data.unread).toBe(1);
      expect(history.text).not.toContain(device.endpoint);
      expect(
        (
          await request(app)
            .patch(`/api/academic/notifications/${reminder.id}`)
            .set('Cookie', owner.cookie)
            .send({ action: 'read' })
        ).status,
      ).toBe(200);
      const next = new Date(+at + 10 * 60_000);
      await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          scheduledAt: next,
          availableAt: next,
          expiresAt: new Date(+next + 30 * 60_000),
        },
      });
      await dispatchAcademicReminders(next, vi.fn().mockResolvedValue('gone'));
      expect(await prisma.pushDevice.count({ where: { id: device.id } })).toBe(0);
      const deletion = await request(app)
        .post('/api/privacy/delete')
        .set('Cookie', owner.cookie)
        .send({ password, confirmation: 'DELETE MY ACCOUNT' });
      expect(deletion.status).toBe(200);
      expect(await prisma.academicReminder.count({ where: { userId: owner.id } })).toBe(0);
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('defers a reminder across quiet hours without charging a retry', async () => {
    const owner = await academicOwner();
    try {
      const at = new Date('2030-04-01T23:00:00Z');
      const end = new Date('2030-04-02T07:00:00Z');
      await prisma.notificationPreferences.create({
        data: {
          userId: owner.id,
          timeZone: 'UTC',
          quietStart: '22:00',
          quietEnd: '07:00',
          pushEnabled: true,
        },
      });
      const reminder = await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          scheduledAt: at,
          availableAt: at,
          expiresAt: new Date('2030-04-02T08:00:00Z'),
        },
      });
      const sender = vi.fn();
      await dispatchAcademicReminders(at, sender);
      expect(sender).not.toHaveBeenCalled();
      expect(
        await prisma.academicReminder.findUniqueOrThrow({ where: { id: reminder.id } }),
      ).toMatchObject({
        state: 'pending',
        attempts: 0,
        availableAt: end,
      });
      await dispatchAcademicReminders(end, sender);
      expect(
        (await prisma.academicReminder.findUniqueOrThrow({ where: { id: reminder.id } })).state,
      ).toBe('delivered');
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('dispatches via authenticated internal endpoint without leaking private data', async () => {
    const owner = await academicOwner();
    const path = '/api/internal/academic-reminders/dispatch';
    const secret = randomUUID().replaceAll('-', '').repeat(2);
    const at = new Date(Date.now() - 60_000);
    vi.stubEnv('ACADEMIC_SCHEDULER_ENABLED', 'true');
    vi.stubEnv('ACADEMIC_SCHEDULER_SECRET', secret);
    vi.stubEnv('PUSH_VAPID_PUBLIC_KEY', 'A'.repeat(87));
    vi.stubEnv('PUSH_VAPID_PRIVATE_KEY', 'B'.repeat(43));
    vi.stubEnv('PUSH_VAPID_SUBJECT', 'mailto:ops@example.test');
    try {
      await prisma.academicEvent.create({
        data: {
          userId: owner.id,
          title: 'Private Confidential Exam Title',
          kind: 'exam',
          startsAt: new Date(Date.now() + 3600_000),
          topics: [],
          reminders: {
            create: {
              userId: owner.id,
              kind: 'exam',
              scheduledAt: at,
              availableAt: at,
              expiresAt: new Date(Date.now() + 3600_000),
            },
          },
        },
      });
      const response = await request(app).post(path).set('Authorization', `Bearer ${secret}`);
      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data).toMatchObject({
        claimed: 1,
        delivered: 1,
        failed: 0,
        pushDisabled: 1,
        pushAttempted: 0,
        pushAccepted: 0,
      });
      expect(response.text).not.toContain('Private Confidential Exam Title');
      expect(response.text).not.toContain(secret);
      expect(response.text).not.toContain(owner.email);
    } finally {
      vi.unstubAllEnvs();
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('recovers stale leases, expires exhausted pending jobs, and avoids duplicate sends per device', async () => {
    const owner = await academicOwner();
    const at = new Date('2030-05-01T12:00:00Z');
    try {
      await prisma.notificationPreferences.create({
        data: { userId: owner.id, pushEnabled: true },
      });
      const firstDevice = await prisma.pushDevice.create({
        data: {
          userId: owner.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          label: 'Device One',
          p256dh: 'fixture-one',
          auth: 'auth-one',
          sessionVersion: 0,
        },
      });
      const secondDevice = await prisma.pushDevice.create({
        data: {
          userId: owner.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          label: 'Device Two',
          p256dh: 'fixture-two',
          auth: 'auth-two',
          sessionVersion: 0,
        },
      });
      const stale = await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          state: 'claimed',
          claimToken: 'expired-lease-token',
          leaseUntil: new Date(+at - 60_000),
          attempts: 1,
          scheduledAt: at,
          availableAt: at,
          expiresAt: new Date(+at + 60 * 60_000),
        },
      });
      const stuckPending = await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          state: 'pending',
          attempts: 3,
          scheduledAt: at,
          availableAt: at,
          expiresAt: new Date(+at + 60 * 60_000),
        },
      });
      const sentTo: string[] = [];
      const sender = vi.fn(async (device: { endpoint: string }) => {
        sentTo.push(device.endpoint);
        if (device.endpoint === firstDevice.endpoint) return 'accepted';
        if (sentTo.filter((url) => url === secondDevice.endpoint).length === 1) return 'temporary';
        return 'accepted';
      });
      const firstRun = await dispatchAcademicReminders(at, sender);
      expect(firstRun).toMatchObject({
        claimed: 1,
        expired: 1,
        retry: 1,
        failed: 0,
        pushAttempted: 2,
        pushAccepted: 1,
        pushTemporaryFailure: 1,
      });
      expect(
        (await prisma.academicReminder.findUniqueOrThrow({ where: { id: stuckPending.id } })).state,
      ).toBe('expired');
      expect(
        await prisma.academicReminder.findUniqueOrThrow({ where: { id: stale.id } }),
      ).toMatchObject({
        state: 'pending',
        deliveredAt: null,
        attempts: 2,
      });
      expect(sentTo.sort()).toEqual([firstDevice.endpoint, secondDevice.endpoint].sort());

      sentTo.length = 0;
      await dispatchAcademicReminders(new Date(+at + 11 * 60_000), sender);
      // Device One was already accepted and must not receive a duplicate push on retry.
      expect(sentTo).toEqual([secondDevice.endpoint]);
      expect(
        (await prisma.academicReminder.findUniqueOrThrow({ where: { id: stale.id } })).state,
      ).toBe('delivered');
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('stops retrying after max attempts and deduplicates daily reminders under concurrency', async () => {
    const owner = await academicOwner();
    const at = new Date('2030-06-01T08:00:00Z');
    try {
      await prisma.notificationPreferences.create({
        data: {
          userId: owner.id,
          timeZone: 'UTC',
          preferredTime: '08:00',
          enabled: true,
          pushEnabled: true,
          nextDailyAt: at,
        },
      });
      await prisma.pushDevice.create({
        data: {
          userId: owner.id,
          endpoint: `https://fcm.googleapis.com/fcm/send/${randomUUID()}`,
          label: 'Retry device',
          p256dh: 'fixture-key',
          auth: 'fixture-auth',
          sessionVersion: 0,
        },
      });
      const failingSender = vi.fn().mockResolvedValue('temporary');
      const [r1, r2] = await Promise.all([
        dispatchAcademicReminders(at, failingSender),
        dispatchAcademicReminders(at, failingSender),
      ]);
      expect(r1.claimed + r2.claimed).toBe(1);
      expect(await prisma.academicReminder.count({ where: { userId: owner.id } })).toBe(1);
      const prefs = await prisma.notificationPreferences.findUniqueOrThrow({
        where: { userId: owner.id },
      });
      expect(prefs.nextDailyAt?.toISOString()).toBe('2030-06-02T08:00:00.000Z');

      await dispatchAcademicReminders(new Date(+at + 6 * 60_000), failingSender);
      await dispatchAcademicReminders(new Date(+at + 20 * 60_000), failingSender);
      expect(failingSender).toHaveBeenCalledTimes(3);
      expect(
        (await prisma.academicReminder.findFirstOrThrow({ where: { userId: owner.id } })).state,
      ).toBe('delivered');
    } finally {
      await prisma.user.deleteMany({ where: { id: owner.id } });
    }
  });

  it('prevents cross-account access to notifications and push devices', async () => {
    const owner = await academicOwner();
    const other = await academicOwner();
    const endpoint = `https://fcm.googleapis.com/fcm/send/${randomUUID()}`;
    vi.stubEnv('PUSH_VAPID_PUBLIC_KEY', 'A'.repeat(87));
    vi.stubEnv('PUSH_VAPID_PRIVATE_KEY', 'B'.repeat(43));
    vi.stubEnv('PUSH_VAPID_SUBJECT', 'mailto:ops@example.test');
    try {
      const device = await request(app)
        .post('/api/academic/push')
        .set('Cookie', owner.cookie)
        .send({
          endpoint,
          p256dh: 'A'.repeat(87),
          auth: 'B'.repeat(22),
          label: 'Owner browser',
        });
      expect(device.status).toBe(200);
      expect(
        (
          await request(app)
            .post('/api/academic/push')
            .set('Cookie', other.cookie)
            .send({
              endpoint,
              p256dh: 'C'.repeat(87),
              auth: 'D'.repeat(22),
              label: 'Hijack attempt',
            })
        ).status,
      ).toBe(409);
      await request(app)
        .delete(`/api/academic/push/${device.body.data.id}`)
        .set('Cookie', other.cookie);
      expect(await prisma.pushDevice.count({ where: { id: device.body.data.id } })).toBe(1);

      const reminder = await prisma.academicReminder.create({
        data: {
          userId: owner.id,
          kind: 'exam',
          state: 'delivered',
          scheduledAt: new Date('2030-04-01T10:00:00Z'),
          availableAt: new Date('2030-04-01T10:00:00Z'),
          deliveredAt: new Date('2030-04-01T10:00:00Z'),
          expiresAt: new Date('2030-04-01T11:00:00Z'),
        },
      });
      expect(
        (
          await request(app)
            .patch(`/api/academic/notifications/${reminder.id}`)
            .set('Cookie', other.cookie)
            .send({ action: 'read' })
        ).status,
      ).toBe(404);
      const otherInbox = await request(app)
        .get('/api/academic/notifications')
        .set('Cookie', other.cookie);
      expect(otherInbox.body.data.unread).toBe(0);
      expect(otherInbox.body.data.history).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      await prisma.user.deleteMany({ where: { id: { in: [owner.id, other.id] } } });
    }
  });
});
