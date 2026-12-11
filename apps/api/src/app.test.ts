import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import {
  createAttentionRounds,
  createMemoryGame,
  createNumberPuzzles,
  createSeededRandom,
} from '@smartstudy-ai/shared';
import { app } from './app.js';
import { prisma } from './lib/prisma.js';

// Every integration scenario uses destructive fixture cleanup.
const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).pathname.endsWith('_test')) {
  throw new Error(
    'API integration tests require DATABASE_URL for a dedicated database ending in _test.',
  );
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
