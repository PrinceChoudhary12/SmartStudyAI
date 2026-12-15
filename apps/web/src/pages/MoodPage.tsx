import { useEffect, useState } from 'react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type Mood = 'happy' | 'focused' | 'calm' | 'tired' | 'stressed' | 'sad' | 'excited';

type MoodEntry = {
  id: string;
  mood: Mood;
  note?: string | null;
  createdAt: string;
};

const studySuggestions: Record<Mood, string> = {
  happy: 'Pick one task to finish while you have momentum.',
  focused: 'Set a timer for the task you want to finish.',
  calm: 'Try reviewing a topic you studied recently.',
  tired: 'Take a short break, or choose a lighter review task.',
  stressed: 'Pick a task you can finish in a few minutes.',
  sad: 'Give yourself time to pause before you plan another session.',
  excited: 'Write down your ideas, then choose one to work on first.',
};

const moodOptions: Mood[] = ['happy', 'focused', 'calm', 'tired', 'stressed', 'sad', 'excited'];

export function MoodPage() {
  const [selectedMood, setSelectedMood] = useState<Mood>('focused');
  const [note, setNote] = useState('');
  const [entries, setEntries] = useState<MoodEntry[]>([]);
  const [statusMessage, setStatusMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadEntries = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/moods`, { credentials: 'include' });
      if (!response.ok) throw new Error('Mood history could not be loaded.');
      const payload = (await response.json()) as { data?: MoodEntry[] };
      setEntries(payload.data ?? []);
    } catch (requestError) {
      setError(
        requestError instanceof Error ? requestError.message : 'Mood history could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatusMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/moods`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ mood: selectedMood, note: note.trim() || undefined }),
      });

      if (!response.ok) {
        const payload = (await response.json()) as { message?: string };
        setStatusMessage(payload.message ?? 'Unable to save mood right now.');
        return;
      }

      setStatusMessage('Mood saved.');
      setNote('');
      await loadEntries();
    } catch {
      setStatusMessage('Unable to save mood right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <h2>Mood check-in</h2>
          <p>A brief, private note to help you reflect before studying.</p>
        </div>
      </header>
      {error ? (
        <div className="inline-error-panel" role="alert">
          <p>{error}</p>
          <Button type="button" variant="secondary" onClick={() => void loadEntries()}>
            Try again
          </Button>
        </div>
      ) : null}

      <div className="content-grid">
        <Card title="How are you feeling?">
          <div className="mood-entry-form">
            <div className="mood-options" role="group" aria-label="Select mood">
              {moodOptions.map((mood) => (
                <Button
                  key={mood}
                  type="button"
                  variant={selectedMood === mood ? 'primary' : 'secondary'}
                  aria-pressed={selectedMood === mood}
                  onClick={() => setSelectedMood(mood)}
                >
                  {mood.charAt(0).toLocaleUpperCase() + mood.slice(1)}
                </Button>
              ))}
            </div>

            <textarea
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={4}
              placeholder="Optional note about your study energy or mindset"
              maxLength={500}
            />

            <Button type="button" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save check-in'}
            </Button>

            {statusMessage ? (
              <p className="inline-state" role="status">
                {statusMessage}
              </p>
            ) : null}
          </div>
        </Card>

        <Card title="Motivation">
          <p className="mood-quote">{studySuggestions[selectedMood]}</p>

          <h3>Recent check-ins</h3>
          {loading ? (
            <p className="inline-state" role="status">
              Loading check-ins…
            </p>
          ) : null}
          {!loading && entries.length === 0 ? (
            <div className="empty-state">
              <p>No check-ins saved yet.</p>
            </div>
          ) : null}
          <ul className="list-panel mood-history-list">
            {entries.slice(0, 5).map((entry) => (
              <li key={entry.id}>
                <div>
                  <strong>{entry.mood}</strong>
                  <p>{entry.note ?? 'No note recorded.'}</p>
                </div>
                <span>{new Date(entry.createdAt).toLocaleDateString()}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
