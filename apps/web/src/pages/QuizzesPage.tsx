import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { feedback } from '../lib/feedback';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type QuestionType = 'single_choice' | 'true_false';
type QuizSummary = {
  aiGenerated?: boolean;
  id: string;
  title: string;
  description: string | null;
  subjectId: string | null;
  questionCount: number;
  updatedAt: string;
};
type QuizQuestion = {
  id: string;
  questionText: string;
  questionType: QuestionType;
  options: string[];
  points: number;
  order: number;
  explanation: string | null;
};
type QuizDetail = {
  id: string;
  title: string;
  description: string | null;
  subjectId: string | null;
  questions: QuizQuestion[];
  updatedAt: string;
};
type Subject = { id: string; name: string };
type AttemptResult = {
  score: number;
  totalPoints: number;
  percentage: number;
  answers: Array<{ questionId: string; isCorrect: boolean; pointsAwarded: number }>;
};

export function QuizzesPage() {
  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [questionType, setQuestionType] = useState<QuestionType>('single_choice');
  const [optionsText, setOptionsText] = useState('');
  const [correctAnswer, setCorrectAnswer] = useState('');
  const [activeQuiz, setActiveQuiz] = useState<QuizDetail | null>(null);
  const [answers, setAnswers] = useState<Record<string, string | boolean>>({});
  const [result, setResult] = useState<AttemptResult | null>(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [quizResponse, subjectResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/quizzes`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' }),
      ]);
      if (!quizResponse.ok || !subjectResponse.ok)
        throw new Error('Quiz data could not be loaded.');
      const [quizPayload, subjectPayload] = (await Promise.all([
        quizResponse.json(),
        subjectResponse.json(),
      ])) as [{ data?: QuizSummary[] }, { data?: Subject[] }];
      setQuizzes(quizPayload.data ?? []);
      setSubjects(subjectPayload.data ?? []);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Quiz data could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const createQuiz = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    const options = optionsText
      .split(',')
      .map((option) => option.trim())
      .filter(Boolean);
    const question =
      questionType === 'true_false'
        ? { questionText, questionType, correctAnswer: correctAnswer === 'true', points: 1 }
        : { questionText, questionType, options, correctAnswer, points: 1 };
    try {
      const response = await fetch(`${API_BASE_URL}/quizzes`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: description || undefined,
          subjectId: subjectId || undefined,
          questions: [question],
        }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: QuizDetail;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Quiz could not be created.');
      setShowCreate(false);
      setTitle('');
      setDescription('');
      setQuestionText('');
      setOptionsText('');
      setCorrectAnswer('');
      const saved = { ...payload.data, questionCount: payload.data.questions.length };
      setQuizzes((current) => [saved, ...current]);
      feedback('success', 'Quiz created.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Quiz could not be created.');
    } finally {
      setSaving(false);
    }
  };

  const openQuiz = async (quizId: string) => {
    setError('');
    setResult(null);
    setAnswers({});
    try {
      const response = await fetch(`${API_BASE_URL}/quizzes/${quizId}`, { credentials: 'include' });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: QuizDetail;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Quiz could not be opened.');
      setActiveQuiz(payload.data);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Quiz could not be opened.');
    }
  };

  const submitAttempt = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeQuiz || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/quizzes/${activeQuiz.id}/attempts`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: Object.entries(answers).map(([questionId, answer]) => ({ questionId, answer })),
        }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: AttemptResult;
        message?: string;
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Quiz could not be submitted.');
      setResult(payload.data);
      feedback('success', 'Quiz attempt saved.');
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Quiz could not be submitted.',
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteQuiz = async (quiz: QuizSummary) => {
    if (saving || !window.confirm(`Delete “${quiz.title}”?`)) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/quizzes/${quiz.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error();
      setQuizzes((current) => current.filter((item) => item.id !== quiz.id));
      feedback('success', 'Quiz deleted.');
    } catch {
      setError('Quiz could not be deleted. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (activeQuiz) {
    return (
      <div className="page-stack product-page">
        <header className="page-heading">
          <div>
            <p className="eyebrow accent">Quiz practice</p>
            <h2>{activeQuiz.title}</h2>
            <p>{activeQuiz.description || `${activeQuiz.questions.length} questions`}</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setActiveQuiz(null);
              setResult(null);
            }}
          >
            Back to quizzes
          </button>
        </header>
        {error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : null}
        {result ? (
          <section className="learning-panel quiz-result">
            <p className="eyebrow">Attempt result</p>
            <h3>{result.percentage}%</h3>
            <p>
              {result.score} of {result.totalPoints} points
            </p>
            <ol>
              {result.answers.map((answer, index) => (
                <li key={answer.questionId}>
                  <span>Question {index + 1}</span>
                  <strong>{answer.isCorrect ? 'Correct' : 'Incorrect'}</strong>
                </li>
              ))}
            </ol>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setResult(null);
                setAnswers({});
              }}
            >
              Try again
            </button>
          </section>
        ) : (
          <form className="quiz-take-form" onSubmit={(event) => void submitAttempt(event)}>
            {activeQuiz.questions.map((question, index) => (
              <fieldset className="learning-panel quiz-question" key={question.id}>
                <legend>
                  <span>Question {index + 1}</span>
                  <strong>{question.points} pt</strong>
                </legend>
                <h3>{question.questionText}</h3>
                {question.options.map((option) => (
                  <label className="answer-option" key={option}>
                    <input
                      type="radio"
                      name={question.id}
                      required={answers[question.id] === undefined}
                      checked={
                        answers[question.id] ===
                        (question.questionType === 'true_false'
                          ? option.toLocaleLowerCase() === 'true'
                          : option)
                      }
                      onChange={() =>
                        setAnswers((current) => ({
                          ...current,
                          [question.id]:
                            question.questionType === 'true_false'
                              ? option.toLocaleLowerCase() === 'true'
                              : option,
                        }))
                      }
                    />
                    <span>{option}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving || activeQuiz.questions.length === 0}
            >
              {saving ? 'Scoring…' : 'Submit answers'}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Practice</p>
          <h2>Quizzes</h2>
          <p>Create a short assessment or test your understanding.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowCreate((current) => !current)}
        >
          {showCreate ? 'Close form' : 'Create quiz'}
        </button>
        <Link className="btn btn-secondary" to="/assistant?mode=quiz">
          Generate quiz draft
        </Link>
      </header>
      {error ? (
        <p className="inline-error" role="alert">
          {error}
        </p>
      ) : null}
      {showCreate ? (
        <section className="learning-panel">
          <div className="section-heading">
            <div>
              <p className="eyebrow">New assessment</p>
              <h3>Create a quiz</h3>
            </div>
          </div>
          <form className="quiz-create-form" onSubmit={(event) => void createQuiz(event)}>
            <label className="field-label">
              Quiz title
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                minLength={2}
                maxLength={150}
                required
              />
            </label>
            <label className="field-label">
              Description (optional)
              <input
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                maxLength={1000}
              />
            </label>
            <label className="field-label">
              Subject
              <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                <option value="">No subject</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.name}
                  </option>
                ))}
              </select>
            </label>
            <hr />
            <label className="field-label">
              First question
              <input
                value={questionText}
                onChange={(event) => setQuestionText(event.target.value)}
                minLength={2}
                maxLength={2000}
                required
              />
            </label>
            <label className="field-label">
              Question type
              <select
                value={questionType}
                onChange={(event) => {
                  setQuestionType(event.target.value as QuestionType);
                  setCorrectAnswer('');
                }}
              >
                <option value="single_choice">Multiple choice</option>
                <option value="true_false">True or false</option>
              </select>
            </label>
            {questionType === 'single_choice' ? (
              <>
                <label className="field-label">
                  Answer options (comma separated)
                  <input
                    value={optionsText}
                    onChange={(event) => setOptionsText(event.target.value)}
                    placeholder="Option A, Option B, Option C"
                    required
                  />
                </label>
                <label className="field-label">
                  Correct answer
                  <select
                    value={correctAnswer}
                    onChange={(event) => setCorrectAnswer(event.target.value)}
                    required
                  >
                    <option value="">Choose the correct option</option>
                    {optionsText
                      .split(',')
                      .map((option) => option.trim())
                      .filter(Boolean)
                      .map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                  </select>
                </label>
              </>
            ) : (
              <label className="field-label">
                Correct answer
                <select
                  value={correctAnswer}
                  onChange={(event) => setCorrectAnswer(event.target.value)}
                  required
                >
                  <option value="">Choose</option>
                  <option value="true">True</option>
                  <option value="false">False</option>
                </select>
              </label>
            )}
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating…' : 'Save quiz'}
            </button>
          </form>
        </section>
      ) : null}
      <section className="learning-grid" aria-label="Your quizzes">
        {loading ? (
          <p className="inline-state" role="status">
            Loading quizzes…
          </p>
        ) : quizzes.length === 0 ? (
          <div className="empty-state">
            <h3>No quizzes yet</h3>
            <p>Create a question set or add more questions from a quiz after creating it.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(true)}>
              Create your first quiz
            </button>
          </div>
        ) : (
          quizzes.map((quiz) => (
            <article className="learning-card" key={quiz.id}>
              <div className="learning-card-top">
                <span className="learning-card-symbol">✓</span>
                <span className="learning-count">
                  {quiz.questionCount} {quiz.questionCount === 1 ? 'question' : 'questions'}
                </span>
              </div>
              <h3>{quiz.title}</h3>
              {quiz.aiGenerated && <p>AI-generated quiz</p>}
              <p>
                {quiz.description ||
                  (quiz.subjectId
                    ? subjects.find((subject) => subject.id === quiz.subjectId)?.name
                    : 'Personal practice')}
              </p>
              <div className="learning-card-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void openQuiz(quiz.id)}
                >
                  Start quiz
                </button>
                <button
                  type="button"
                  className="text-action text-danger"
                  disabled={saving}
                  onClick={() => void deleteQuiz(quiz)}
                >
                  Delete
                </button>
              </div>
            </article>
          ))
        )}
      </section>
    </div>
  );
}
