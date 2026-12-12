import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
const modes = {
  explain: 'Explain a concept',
  doubt: 'Solve a doubt',
  exam: 'Prepare for an exam',
  notes: 'Summarize notes',
  quiz: 'Generate a quiz',
  flashcards: 'Generate flashcards',
  plan: 'Create a study plan',
} as const;
type Mode = keyof typeof modes;
type Kind = 'quiz' | 'flashcards' | 'plan';
type Choice = { id: string; name: string };
type Chat = { id: string; title: string; subjectId: string | null };
type Message = { id: string; role: 'user' | 'assistant'; text: string };
type DraftItem =
  | { question: string; options: string[]; correctIndex: number; explanation: string }
  | { front: string; back: string }
  | { title: string; description: string; startsAt: string; durationMinutes: number };
type Draft = {
  id: string;
  kind: Kind;
  content: { title: string; items: DraftItem[] };
  saved: { ids: string[] } | null;
};
type Status = {
  provider: 'disabled' | 'ollama' | 'test';
  model: string | null;
  used: number;
  limit: number;
  inputTokens: number | null;
  outputTokens: number | null;
};
type Recommendations = {
  reviews: number;
  tasks: number;
  attempts: { percentage: number; quiz: { title: string } }[];
};
type Page<T> = { entries: T[]; hasMore: boolean };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${base}${path}`, { credentials: 'include', ...init });
  if (response.status === 204) return undefined as T;
  const payload = await response.json();
  if (!response.ok || !payload.success) throw new Error(payload.message ?? 'Request failed.');
  return payload.data as T;
}
function json(method: string, value: unknown, signal?: AbortSignal): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(value),
    signal,
  };
}
const isDraft = (mode: Mode): mode is Kind =>
  mode === 'quiz' || mode === 'flashcards' || mode === 'plan';
const readable = (error: unknown) => (error instanceof Error ? error.message : 'Request failed.');

// Render a small Markdown subset as React text nodes. Provider HTML, URLs, and
// scripts are never parsed, loaded, or executed.
function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
        .map((part, index) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={index}>{part.slice(2, -2)}</strong>
          ) : part.startsWith('`') && part.endsWith('`') ? (
            <code key={index}>{part.slice(1, -1)}</code>
          ) : (
            part
          ),
        )}
    </>
  );
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="ai-markdown">
      {text
        .split(/(```[^\n]*\n[\s\S]*?(?:```|$))/g)
        .filter(Boolean)
        .map((block, index) => {
          if (block.startsWith('```'))
            return (
              <pre key={index} tabIndex={0}>
                <code>{block.replace(/^```[^\n]*\n/, '').replace(/```$/, '')}</code>
              </pre>
            );
          const lines = block.split('\n').filter(Boolean);
          if (lines.length > 2 && lines[0].startsWith('|') && /^\|[ :|-]+\|$/.test(lines[1])) {
            const cells = (line: string) =>
              line
                .split('|')
                .slice(1, -1)
                .map((cell) => cell.trim());
            return (
              <div key={index} className="ai-table" tabIndex={0} aria-label="Response table">
                <table>
                  <thead>
                    <tr>
                      {cells(lines[0]).map((cell, i) => (
                        <th key={i} scope="col">
                          <Inline text={cell} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {lines
                      .slice(2)
                      .filter((line) => line.startsWith('|'))
                      .map((line, i) => (
                        <tr key={i}>
                          {cells(line).map((cell, j) => (
                            <td key={j}>
                              <Inline text={cell} />
                            </td>
                          ))}
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            );
          }
          return (
            <div key={index}>
              {lines.map((line, i) =>
                /^#{1,6}\s/.test(line) ? (
                  <h4 key={i}>
                    <Inline text={line.replace(/^#{1,6}\s+/, '')} />
                  </h4>
                ) : (
                  <p key={i}>
                    <Inline text={line} />
                  </p>
                ),
              )}
            </div>
          );
        })}
    </div>
  );
}

function DraftPreview({
  draft,
  onSaved,
  onDeleted,
}: {
  draft: Draft;
  onSaved: () => void;
  onDeleted: () => void;
}) {
  const [name, setName] = useState(draft.content.title);
  const [items, setItems] = useState(draft.content.items);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const update = (index: number, values: Partial<DraftItem>) => {
    setItems((rows) =>
      rows.map((row, i) => (i === index ? ({ ...row, ...values } as DraftItem) : row)),
    );
  };
  async function save(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError('');
    try {
      await request(
        `/assistant/drafts/${draft.id}/confirm`,
        json('POST', { title: name, items: items.filter((_, i) => !excluded.includes(i)) }),
      );
      onSaved();
    } catch (error) {
      setError(readable(error));
    } finally {
      setWorking(false);
    }
  }
  async function remove() {
    setWorking(true);
    try {
      await request(`/assistant/drafts/${draft.id}`, { method: 'DELETE' });
      onDeleted();
    } catch (error) {
      setError(readable(error));
      setWorking(false);
    }
  }
  const destination =
    draft.kind === 'quiz' ? '/quizzes' : draft.kind === 'flashcards' ? '/flashcards' : '/planner';
  return (
    <form className="dashboard-panel ai-preview" onSubmit={save}>
      <h3>{draft.saved ? 'Saved AI draft' : 'Review AI draft'}</h3>
      {draft.saved ? (
        <p>
          <Link className="text-action" to={destination}>
            Open saved work
          </Link>
        </p>
      ) : (
        <>
          <p>Edit the suggestion and select the items to save. Verify details before confirming.</p>
          <label>
            Draft title
            <input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={100}
            />
          </label>
          {items.map((item, index) => (
            <fieldset key={index} className="ai-draft-item">
              <legend>Item {index + 1}</legend>
              <label className="ai-check">
                <input
                  type="checkbox"
                  checked={!excluded.includes(index)}
                  onChange={() =>
                    setExcluded((old) =>
                      old.includes(index) ? old.filter((i) => i !== index) : [...old, index],
                    )
                  }
                />{' '}
                Include
              </label>
              {!excluded.includes(index) &&
                ('question' in item ? (
                  <>
                    <label>
                      Question
                      <textarea
                        required
                        maxLength={500}
                        value={item.question}
                        onChange={(event) => update(index, { question: event.target.value })}
                      />
                    </label>
                    {item.options.map((option, i) => (
                      <label key={i}>
                        Option {i + 1}
                        <input
                          required
                          maxLength={180}
                          value={option}
                          onChange={(event) =>
                            update(index, {
                              options: item.options.map((value, j) =>
                                i === j ? event.target.value : value,
                              ),
                            })
                          }
                        />
                      </label>
                    ))}
                    <label>
                      Correct option
                      <select
                        value={item.correctIndex}
                        onChange={(event) =>
                          update(index, { correctIndex: Number(event.target.value) })
                        }
                      >
                        {item.options.map((_, i) => (
                          <option key={i} value={i}>
                            {i + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Explanation
                      <textarea
                        required
                        maxLength={600}
                        value={item.explanation}
                        onChange={(event) => update(index, { explanation: event.target.value })}
                      />
                    </label>
                  </>
                ) : 'front' in item ? (
                  <>
                    <label>
                      Front
                      <textarea
                        required
                        maxLength={500}
                        value={item.front}
                        onChange={(event) => update(index, { front: event.target.value })}
                      />
                    </label>
                    <label>
                      Back
                      <textarea
                        required
                        maxLength={1200}
                        value={item.back}
                        onChange={(event) => update(index, { back: event.target.value })}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label>
                      Task title
                      <input
                        required
                        maxLength={100}
                        value={item.title}
                        onChange={(event) => update(index, { title: event.target.value })}
                      />
                    </label>
                    <label>
                      Instructions
                      <textarea
                        required
                        maxLength={600}
                        value={item.description}
                        onChange={(event) => update(index, { description: event.target.value })}
                      />
                    </label>
                    <label>
                      Starts at (UTC)
                      <input
                        type="datetime-local"
                        required
                        value={item.startsAt.slice(0, 16)}
                        onChange={(event) =>
                          update(index, {
                            startsAt: event.target.value ? `${event.target.value}:00.000Z` : '',
                          })
                        }
                      />
                    </label>
                    <label>
                      Duration in minutes
                      <input
                        type="number"
                        required
                        min={5}
                        max={120}
                        value={item.durationMinutes}
                        onChange={(event) =>
                          update(index, { durationMinutes: Number(event.target.value) })
                        }
                      />
                    </label>
                  </>
                ))}
            </fieldset>
          ))}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={working || excluded.length === items.length}
          >
            Save selected items
          </button>
        </>
      )}
      <button
        type="button"
        className="btn btn-secondary"
        disabled={working}
        onClick={() => void remove()}
      >
        Delete draft
      </button>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

async function readStream(response: Response, onText: (chunk: string) => void) {
  if (!response.ok) throw new Error((await response.json()).message ?? 'Generation failed.');
  if (!response.body) throw new Error('Response stream unavailable.');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let done = false;
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      buffer += decoder.decode(chunk.value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines.filter(Boolean)) {
        const data = JSON.parse(line) as { text?: string; done?: boolean; error?: string };
        if (data.error) throw new Error(data.error);
        if (data.text) onText(data.text);
        done ||= data.done === true;
      }
    }
  } finally {
    reader.releaseLock();
  }
  if (!done) throw new Error('Generation ended before the response was saved.');
}

export function AIStudyAssistantPage() {
  const [params] = useSearchParams();
  const selectedMode = params.get('mode');
  const [mode, setMode] = useState<Mode>(
    selectedMode && Object.hasOwn(modes, selectedMode) ? (selectedMode as Mode) : 'explain',
  );
  const [status, setStatus] = useState<Status>();
  const [subjects, setSubjects] = useState<Choice[]>([]);
  const [notes, setNotes] = useState<Choice[]>([]);
  const [recommendations, setRecommendations] = useState<Recommendations>();
  const [chats, setChats] = useState<Chat[]>([]);
  const [chat, setChat] = useState<Chat>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [activeDraft, setActiveDraft] = useState<string>();
  const [search, setSearch] = useState('');
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');
  const [prompt, setPrompt] = useState('');
  const [count, setCount] = useState(3);
  const [difficulty, setDifficulty] = useState('intermediate');
  const [preferredStart, setPreferredStart] = useState('');
  const [availableMinutes, setAvailableMinutes] = useState(120);
  const [style, setStyle] = useState('guided');
  const [language, setLanguage] = useState('English');
  const [includeContext, setIncludeContext] = useState(false);
  const [includeProgress, setIncludeProgress] = useState(false);
  const [noteId, setNoteId] = useState('');
  const [material, setMaterial] = useState('');
  const [fileName, setFileName] = useState('');
  const [rename, setRename] = useState('');
  const [confirmation, setConfirmation] = useState(false);
  const [stream, setStream] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyMore, setHistoryMore] = useState(false);
  const [listPage, setListPage] = useState(1);
  const [listMore, setListMore] = useState(false);
  const [draftPage, setDraftPage] = useState(1);
  const [draftMore, setDraftMore] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const enabled = status && status.provider !== 'disabled';
  const updateStatus = () => request<Status>('/assistant/status').then(setStatus);
  const listChats = (query = search, page = 1) =>
    request<Page<Chat>>(
      `/assistant/conversations?search=${encodeURIComponent(query)}&page=${page}`,
    ).then((result) => {
      setChats(result.entries);
      setListMore(result.hasMore);
      setListPage(page);
    });
  const listDrafts = (page = 1) =>
    request<Page<Draft>>(`/assistant/drafts?page=${page}`).then((result) => {
      setDrafts(result.entries);
      setDraftMore(result.hasMore);
      setDraftPage(page);
    });
  const handle = (action: () => Promise<unknown>) => {
    setError('');
    void action().catch((failure: unknown) => setError(readable(failure)));
  };

  useEffect(() => {
    const abort = new AbortController();
    const config = { signal: abort.signal };
    void Promise.all([
      request<Status>('/assistant/status', config),
      request<Choice[]>('/subjects', config),
      request<{ id: string; title: string }[]>('/notes', config),
      request<Page<Chat>>('/assistant/conversations', config),
      request<Page<Draft>>('/assistant/drafts', config),
      request<Recommendations>('/assistant/recommendations', config),
    ]).then(
      ([configStatus, available, savedNotes, history, previews, suggestions]) => {
        setStatus(configStatus);
        setSubjects(available);
        setNotes(savedNotes.map((note) => ({ id: note.id, name: note.title })));
        setChats(history.entries);
        setListMore(history.hasMore);
        setDrafts(previews.entries);
        setDraftMore(previews.hasMore);
        setRecommendations(suggestions);
      },
      (error: unknown) => {
        if (!abort.signal.aborted) setError(readable(error));
      },
    );
    return () => {
      abort.abort();
      controller.current?.abort();
    };
  }, []);

  async function openChat(id: string, page = 1) {
    const data = await request<{ conversation: Chat; messages: Message[]; hasMore: boolean }>(
      `/assistant/conversations/${id}?page=${page}`,
    );
    setChat(data.conversation);
    setSubjectId(data.conversation.subjectId ?? '');
    setRename(data.conversation.title);
    setMessages((existing) => (page === 1 ? data.messages : [...data.messages, ...existing]));
    setHistoryPage(page);
    setHistoryMore(data.hasMore);
    setConfirmation(false);
    setActiveDraft(undefined);
  }

  function newChat() {
    setChat(undefined);
    setMessages([]);
    setRename('');
    setHistoryMore(false);
    setActiveDraft(undefined);
    setStream('');
    setPrompt('');
    setConfirmation(false);
    setMaterial('');
    setFileName('');
    setNoteId('');
    setError('');
  }

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!enabled || controller.current || !prompt.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    setStream('');
    const current = new AbortController();
    controller.current = current;
    const options = {
      requestKey: crypto.randomUUID(),
      prompt: prompt.trim(),
      includeContext,
      includeProgress,
      style,
      language,
      noteId: noteId || undefined,
      material: material || undefined,
    };
    try {
      if (isDraft(mode)) {
        const draft = await request<Draft>(
          '/assistant/drafts',
          json(
            'POST',
            {
              ...options,
              kind: mode,
              subjectId: subjectId || undefined,
              count,
              difficulty,
              availableMinutes,
              preferredStart: preferredStart ? `${preferredStart}:00.000Z` : undefined,
            },
            current.signal,
          ),
        );
        await listDrafts();
        setActiveDraft(draft.id);
        setNotice('Draft ready for review.');
      } else {
        const conversation =
          chat ??
          (await request<Chat>(
            '/assistant/conversations',
            json(
              'POST',
              { title: prompt.trim().slice(0, 80), subjectId: subjectId || null },
              current.signal,
            ),
          ));
        setChat(conversation);
        setRename(conversation.title);
        const response = await fetch(
          `${base}/assistant/conversations/${conversation.id}/messages`,
          {
            credentials: 'include',
            ...json('POST', { ...options, mode }, current.signal),
          },
        );
        await readStream(response, (chunk) => setStream((old) => old + chunk));
        await openChat(conversation.id);
        await listChats();
        setNotice('Response saved.');
      }
      setPrompt('');
    } catch (error) {
      setError(
        current.signal.aborted
          ? 'Generation stopped. Your prompt is ready to retry.'
          : readable(error),
      );
    } finally {
      setStream('');
      setBusy(false);
      controller.current = null;
      void updateStatus().catch(() => undefined);
    }
  }

  async function importText(file?: File) {
    if (!file) return;
    const supported =
      (!file.type || file.type === 'text/plain') && file.name.toLowerCase().endsWith('.txt');
    if (!supported || !file.size || file.size > 16_384)
      throw new Error('Choose a UTF-8 .txt file of at most 16 KB.');
    const decoded = new TextDecoder('utf-8', { fatal: true })
      .decode(await file.arrayBuffer())
      .trim();
    if (
      !decoded ||
      decoded.length > 3500 ||
      Array.from(decoded).some(
        (character) => character.charCodeAt(0) < 32 && !['\n', '\r', '\t'].includes(character),
      )
    )
      throw new Error('Text materials must contain 1 to 3,500 printable characters.');
    setNoteId('');
    setMaterial(decoded);
    setFileName(file.name);
  }

  const preview = drafts.find((draft) => draft.id === activeDraft);
  const chooseSubject = (value: string) => {
    setSubjectId(value);
    if (chat && !isDraft(mode))
      handle(async () => {
        await request(
          `/assistant/conversations/${chat.id}`,
          json('PATCH', { subjectId: value || null }),
        );
        setChat({ ...chat, subjectId: value || null });
      });
  };
  return (
    <div className="page-stack product-page ai-page">
      <header className="page-heading">
        <div>
          <h2>AI Study Assistant</h2>
          <p>Study, practise, and review with your chosen context.</p>
        </div>
      </header>
      {status?.provider === 'disabled' && (
        <p className="dashboard-panel" role="status">
          The AI provider is disabled. Conversation history and saved drafts remain available.
        </p>
      )}
      {status?.provider === 'test' && (
        <p className="dashboard-panel" role="status">
          Test fixture provider. Responses are for automated testing.
        </p>
      )}
      {status?.provider === 'ollama' && (
        <p>
          Model runs on this application host. Your prompts and selected context are processed by
          local Ollama.
        </p>
      )}
      {error && (
        <p className="inline-error-panel" role="alert">
          {error}
        </p>
      )}
      <div className="ai-workspace">
        <details className="dashboard-panel ai-sidebar" open>
          <summary>Conversations and drafts</summary>
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={newChat}>
            New chat
          </button>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handle(() => listChats());
            }}
          >
            <label>
              Search titles
              <input
                type="search"
                maxLength={80}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </label>
            <button type="submit" className="btn btn-secondary" disabled={busy}>
              Search
            </button>
          </form>
          {chats.length ? (
            <ul className="ai-nav-list">
              {chats.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    aria-current={chat?.id === item.id ? 'true' : undefined}
                    disabled={busy}
                    onClick={() => handle(() => openChat(item.id))}
                  >
                    {item.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No conversations found.</p>
          )}
          <div className="ai-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || listPage === 1}
              onClick={() => handle(() => listChats(search, listPage - 1))}
            >
              Newer chats
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || !listMore}
              onClick={() => handle(() => listChats(search, listPage + 1))}
            >
              Older chats
            </button>
          </div>
          <h3>Drafts</h3>
          {drafts.length ? (
            <ul className="ai-nav-list">
              {drafts.map((draft) => (
                <li key={draft.id}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    aria-current={activeDraft === draft.id ? 'true' : undefined}
                    onClick={() => setActiveDraft(draft.id)}
                  >
                    {draft.content.title}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No drafts yet.</p>
          )}
          <div className="ai-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || draftPage === 1}
              onClick={() => handle(() => listDrafts(draftPage - 1))}
            >
              Newer drafts
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy || !draftMore}
              onClick={() => handle(() => listDrafts(draftPage + 1))}
            >
              Older drafts
            </button>
          </div>
        </details>
        <div className="ai-main">
          {chat && (
            <section
              className="dashboard-panel ai-conversation-controls"
              aria-label="Manage conversation"
            >
              <label>
                Conversation title
                <input
                  value={rename}
                  maxLength={100}
                  onChange={(event) => setRename(event.target.value)}
                />
              </label>
              <div className="ai-actions">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy || !rename.trim()}
                  onClick={() =>
                    handle(async () => {
                      await request(
                        `/assistant/conversations/${chat.id}`,
                        json('PATCH', { title: rename.trim() }),
                      );
                      await openChat(chat.id);
                      await listChats();
                    })
                  }
                >
                  Rename chat
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => setConfirmation(true)}
                >
                  Delete chat
                </button>
              </div>
              {confirmation && (
                <div>
                  <p>Delete this conversation and its messages?</p>
                  <div className="ai-actions">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setConfirmation(false)}
                    >
                      Keep chat
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() =>
                        handle(async () => {
                          await request(`/assistant/conversations/${chat.id}`, {
                            method: 'DELETE',
                          });
                          newChat();
                          await listChats();
                        })
                      }
                    >
                      Confirm deletion
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}
          {preview && (
            <DraftPreview
              key={`${preview.id}:${Boolean(preview.saved)}`}
              draft={preview}
              onSaved={() => handle(() => listDrafts())}
              onDeleted={() => {
                setActiveDraft(undefined);
                handle(() => listDrafts());
              }}
            />
          )}
          <section className="dashboard-panel ai-transcript" aria-label="Conversation history">
            {historyMore && chat && (
              <button
                type="button"
                disabled={busy}
                className="btn btn-secondary"
                onClick={() => handle(() => openChat(chat.id, historyPage + 1))}
              >
                Load older messages
              </button>
            )}
            {!messages.length && !stream && (
              <>
                <h3>What would you like to study?</h3>
                <div className="ai-actions">
                  {[
                    'Explain fractions with an example',
                    'Help me revise for a short-answer exam',
                  ].map((sample) => (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={!enabled || busy}
                      key={sample}
                      onClick={() => setPrompt(sample)}
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </>
            )}
            {messages.map((message) => (
              <article key={message.id}>
                <h3>{message.role === 'user' ? 'You' : 'Study Assistant'}</h3>
                <Markdown text={message.text} />
                {message.role === 'assistant' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() =>
                      handle(async () => {
                        await navigator.clipboard.writeText(message.text);
                        setNotice('Response copied.');
                      })
                    }
                  >
                    Copy response
                  </button>
                )}
              </article>
            ))}
            {stream && (
              <article aria-busy="true">
                <h3>Study Assistant</h3>
                <Markdown text={stream} />
              </article>
            )}
            {busy && (
              <p role="status">
                {isDraft(mode) ? 'Generating a draft…' : 'Generating a response…'}
              </p>
            )}
            {notice && <p role="status">{notice}</p>}
          </section>
          <form className="dashboard-panel ai-composer" onSubmit={send}>
            <div className="ai-fields">
              <label>
                Study mode
                <select
                  disabled={busy}
                  value={mode}
                  onChange={(event) => setMode(event.target.value as Mode)}
                >
                  {Object.entries(modes).map(([value, label]) => (
                    <option value={value} key={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Assistant subject
                <select
                  disabled={busy}
                  value={subjectId}
                  onChange={(event) => chooseSubject(event.target.value)}
                >
                  <option value="">No subject</option>
                  {subjects.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              {isDraft(mode) && (
                <>
                  <label>
                    Items
                    <input
                      type="number"
                      min={1}
                      max={8}
                      required
                      disabled={busy}
                      value={count}
                      onChange={(event) => setCount(Number(event.target.value))}
                    />
                  </label>
                  {mode === 'quiz' && (
                    <label>
                      Difficulty
                      <select
                        value={difficulty}
                        disabled={busy}
                        onChange={(event) => setDifficulty(event.target.value)}
                      >
                        <option>introductory</option>
                        <option>intermediate</option>
                        <option>challenging</option>
                      </select>
                    </label>
                  )}
                  {mode === 'plan' && (
                    <label>
                      Available minutes
                      <input
                        type="number"
                        min={5}
                        max={960}
                        required
                        disabled={busy}
                        value={availableMinutes}
                        onChange={(event) => setAvailableMinutes(Number(event.target.value))}
                      />
                    </label>
                  )}
                </>
              )}
            </div>
            <details>
              <summary>Context and response preferences</summary>
              <div className="ai-fields">
                <label className="ai-check">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={includeContext}
                    onChange={(event) => setIncludeContext(event.target.checked)}
                  />{' '}
                  Include academic profile
                </label>
                <label className="ai-check">
                  <input
                    type="checkbox"
                    disabled={busy}
                    checked={includeProgress}
                    onChange={(event) => setIncludeProgress(event.target.checked)}
                  />{' '}
                  Include recent study indicators
                </label>
                <label>
                  Saved note
                  <select
                    disabled={busy}
                    value={noteId}
                    onChange={(event) => {
                      setNoteId(event.target.value);
                      if (event.target.value) {
                        setMaterial('');
                        setFileName('');
                      }
                    }}
                  >
                    <option value="">No note</option>
                    {notes.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Import plain text
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.currentTarget.files?.[0];
                      event.currentTarget.value = '';
                      handle(() => importText(file));
                    }}
                  />
                </label>
                {fileName && (
                  <div>
                    <p>Selected text · {fileName}</p>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => {
                        setMaterial('');
                        setFileName('');
                      }}
                    >
                      Remove text
                    </button>
                  </div>
                )}
                <label>
                  Style
                  <select
                    disabled={busy}
                    value={style}
                    onChange={(event) => setStyle(event.target.value)}
                  >
                    <option>guided</option>
                    <option>concise</option>
                    <option>detailed</option>
                  </select>
                </label>
                <label>
                  Language
                  <select
                    disabled={busy}
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                  >
                    {['English', 'Hindi', 'Spanish', 'French'].map((item) => (
                      <option key={item}>{item}</option>
                    ))}
                  </select>
                </label>
                {mode === 'plan' && (
                  <label>
                    First session (UTC)
                    <input
                      type="datetime-local"
                      disabled={busy}
                      value={preferredStart}
                      onChange={(event) => setPreferredStart(event.target.value)}
                    />
                  </label>
                )}
              </div>
            </details>
            <label>
              Study prompt
              <textarea
                rows={4}
                required
                disabled={!enabled || busy}
                value={prompt}
                maxLength={2400}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
            </label>
            <p>
              {prompt.length}/2,400 characters
              {status ? ` · ${status.used} of ${status.limit} requests used today (UTC)` : ''}
            </p>
            {status && (status.inputTokens !== null || status.outputTokens !== null) && (
              <p>
                {status.inputTokens ?? '—'} input and {status.outputTokens ?? '—'} output tokens
                reported today.
              </p>
            )}
            <div className="ai-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={!enabled || busy || !prompt.trim()}
              >
                {isDraft(mode) ? 'Generate draft' : 'Send message'}
              </button>
              {busy && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => controller.current?.abort()}
                >
                  Stop generation
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
      {recommendations && (
        <section className="dashboard-panel ai-recommendations">
          <h3>From your study records</h3>
          <p>
            {recommendations.reviews} due card reviews · {recommendations.tasks} deadlines within
            seven days
          </p>
          {recommendations.attempts
            .filter((attempt) => attempt.percentage < 80)
            .slice(0, 3)
            .map((attempt, index) => (
              <p key={index}>
                Revisit {attempt.quiz.title} · recorded accuracy {attempt.percentage}%
              </p>
            ))}
        </section>
      )}
    </div>
  );
}
