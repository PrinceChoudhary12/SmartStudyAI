import { Link } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { feedback } from '../lib/feedback';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type Deck = {
  aiGenerated?: boolean;
  id: string;
  title: string;
  description: string | null;
  cardCount: number;
  subjectId: string | null;
  updatedAt: string;
};
type ReviewCard = {
  id: string;
  front: string;
  back: string;
  hint: string | null;
  reviewStatus: string;
  nextReviewAt: string | null;
};
type Subject = { id: string; name: string };

export function FlashcardsPage() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [activeDeck, setActiveDeck] = useState<Deck | null>(null);
  const [queue, setQueue] = useState<ReviewCard[]>([]);
  const [cardIndex, setCardIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [deckResponse, subjectResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/flashcard-decks`, { credentials: 'include' }),
        fetch(`${API_BASE_URL}/subjects`, { credentials: 'include' }),
      ]);
      if (!deckResponse.ok || !subjectResponse.ok)
        throw new Error('Flashcard data could not be loaded.');
      const [deckPayload, subjectPayload] = (await Promise.all([
        deckResponse.json(),
        subjectResponse.json(),
      ])) as [{ data?: Deck[] }, { data?: Subject[] }];
      setDecks(deckPayload.data ?? []);
      setSubjects(subjectPayload.data ?? []);
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Flashcard data could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => {
    void load();
  }, []);

  const openDeck = async (deck: Deck) => {
    if (saving) return;
    setError('');
    setMessage('');
    setSaving(true);
    setCardIndex(0);
    setRevealed(false);
    try {
      const response = await fetch(`${API_BASE_URL}/flashcard-decks/${deck.id}/review`, {
        credentials: 'include',
      });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: ReviewCard[];
        message?: string;
      };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Review queue could not be loaded.');
      setQueue(payload.data ?? []);
      setActiveDeck(deck);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Review queue could not be loaded.',
      );
    } finally {
      setSaving(false);
    }
  };

  const createDeck = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/flashcard-decks`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: description || undefined,
          subjectId: subjectId || undefined,
          cards: [{ front, back }],
        }),
      });
      const payload = (await response.json()) as {
        success?: boolean;
        message?: string;
        data?: Deck & { cards: ReviewCard[] };
      };
      if (!response.ok || !payload.success || !payload.data)
        throw new Error(payload.message ?? 'Deck could not be created.');
      setTitle('');
      setDescription('');
      setSubjectId('');
      setFront('');
      setBack('');
      setShowCreate(false);
      const saved = { ...payload.data, cardCount: payload.data.cards.length };
      setDecks((current) => [saved, ...current]);
      feedback('success', 'Flashcard deck created.');
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Deck could not be created.');
    } finally {
      setSaving(false);
    }
  };

  const rateCard = async (rating: 'again' | 'hard' | 'good') => {
    const card = queue[cardIndex];
    if (!card || !revealed || saving) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/flashcards/${card.id}/review`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ result: rating }),
      });
      const payload = (await response.json()) as { success?: boolean; message?: string };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Review could not be saved.');
      setMessage(
        rating === 'good'
          ? 'Review saved. Nice work.'
          : 'Review saved. This card will return sooner.',
      );
      feedback('success', 'Flashcard review saved.');
      setCardIndex((current) => current + 1);
      setRevealed(false);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Review could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const deleteDeck = async (deck: Deck) => {
    if (saving || !window.confirm(`Delete “${deck.title}”?`)) return;
    setSaving(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/flashcard-decks/${deck.id}`, {
        method: 'DELETE',
        credentials: 'include',
      });
      if (!response.ok) throw new Error();
      setDecks((current) => current.filter((item) => item.id !== deck.id));
      feedback('success', 'Flashcard deck deleted.');
    } catch {
      setError('Flashcard deck could not be deleted. Try again.');
    } finally {
      setSaving(false);
    }
  };

  if (activeDeck) {
    const card = queue[cardIndex];
    return (
      <div className="page-stack product-page">
        <header className="page-heading">
          <div>
            <p className="eyebrow accent">Review session</p>
            <h2>{activeDeck.title}</h2>
            <p>
              {queue.length
                ? `Card ${Math.min(cardIndex + 1, queue.length)} of ${queue.length} due`
                : 'Due cards in this deck'}
            </p>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setActiveDeck(null);
              setQueue([]);
              setCardIndex(0);
            }}
          >
            Back to decks
          </button>
        </header>
        {error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : null}
        {card ? (
          <section className="flashcard-review" aria-live="polite">
            <p className="eyebrow">{card.reviewStatus}</p>
            <h3>{card.front}</h3>
            {card.hint ? <p className="flashcard-hint">Hint: {card.hint}</p> : null}
            {revealed ? (
              <div className="flashcard-answer">
                <p className="eyebrow">Answer</p>
                <p>{card.back}</p>
              </div>
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setRevealed(true)}>
                Reveal answer
              </button>
            )}
            {revealed ? (
              <div className="review-ratings">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => void rateCard('again')}
                >
                  Again
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={saving}
                  onClick={() => void rateCard('hard')}
                >
                  Hard
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={saving}
                  onClick={() => void rateCard('good')}
                >
                  Good
                </button>
              </div>
            ) : null}
            <p className="inline-state" role="status">
              {message}
            </p>
          </section>
        ) : queue.length === 0 ? (
          <div className="empty-state">
            <h3>You’re all caught up</h3>
            <p>This deck has no cards due for review right now.</p>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => void openDeck(activeDeck)}
            >
              Check again
            </button>
          </div>
        ) : (
          <div className="empty-state">
            <h3>Review complete</h3>
            <p>You finished the cards that were due.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void openDeck(activeDeck)}
            >
              Review again
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Practice</p>
          <h2>Flashcards</h2>
          <p>Review due cards and keep learning at your pace.</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setShowCreate((current) => !current)}
        >
          {showCreate ? 'Close form' : 'Create deck'}
        </button>
        <Link className="btn btn-secondary" to="/assistant?mode=flashcards">
          Generate flashcard draft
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
              <p className="eyebrow">New deck</p>
              <h3>Create a deck with its first card</h3>
            </div>
          </div>
          <form className="quiz-create-form" onSubmit={(event) => void createDeck(event)}>
            <label className="field-label">
              Deck title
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
            <div className="planner-form-row">
              <label className="field-label">
                Front
                <input
                  value={front}
                  onChange={(event) => setFront(event.target.value)}
                  minLength={2}
                  maxLength={1000}
                  required
                />
              </label>
              <label className="field-label">
                Back
                <input
                  value={back}
                  onChange={(event) => setBack(event.target.value)}
                  minLength={2}
                  maxLength={2000}
                  required
                />
              </label>
            </div>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving…' : 'Create deck'}
            </button>
          </form>
        </section>
      ) : null}
      <section className="learning-grid" aria-label="Your flashcard decks">
        {loading ? (
          <p className="inline-state" role="status">
            Loading decks…
          </p>
        ) : decks.length === 0 ? (
          <div className="empty-state">
            <h3>No decks yet</h3>
            <p>Create a deck to start building your review history.</p>
            <button type="button" className="btn btn-secondary" onClick={() => setShowCreate(true)}>
              Create your first deck
            </button>
          </div>
        ) : (
          decks.map((deck) => (
            <article className="learning-card" key={deck.id}>
              <div className="learning-card-top">
                <span className="learning-card-symbol">▱</span>
                <span className="learning-count">
                  {deck.cardCount} {deck.cardCount === 1 ? 'card' : 'cards'}
                </span>
              </div>
              <h3>{deck.title}</h3>
              {deck.aiGenerated && <p>AI-generated deck</p>}
              <p>
                {deck.description ||
                  (deck.subjectId
                    ? subjects.find((subject) => subject.id === deck.subjectId)?.name
                    : 'Personal deck')}
              </p>
              <div className="learning-card-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={deck.cardCount === 0}
                  onClick={() => void openDeck(deck)}
                >
                  Review due
                </button>
                <button
                  type="button"
                  className="text-action text-danger"
                  disabled={saving}
                  onClick={() => void deleteDeck(deck)}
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
