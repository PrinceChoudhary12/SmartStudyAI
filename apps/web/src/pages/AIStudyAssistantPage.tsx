import { lazy, Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

const ChatEquation = lazy(() => import('../components/ui/ChatEquation'));

function Equation({ tex, display }: { tex: string; display?: boolean }) {
  return (
    <Suspense fallback={<code>{tex}</code>}>
      <ChatEquation tex={tex} display={display} />
    </Suspense>
  );
}

const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';
type Kind = 'quiz' | 'flashcards' | 'plan';
type Choice = { id: string; name: string };
type Chat = { id: string; title: string; subjectId: string | null; updatedAt: string };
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
  provider: 'disabled' | 'ollama' | 'test' | 'compatible';
  model: string | null;
  eligible: boolean;
  needsAdultAttestation?: boolean;
  evaluationPlanner?: boolean;
  health: 'ready' | 'unavailable' | 'unknown' | 'disabled';
  hostedTarget: string | null;
  used: number;
  limit: number;
  inputTokens: number | null;
  outputTokens: number | null;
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
const readable = (error: unknown) => (error instanceof Error ? error.message : 'Request failed.');

// Render a small Markdown subset as React text nodes. Provider HTML, URLs, and
// scripts are never parsed, loaded, or executed.
function Inline({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(\*\*[^*]+\*\*|`[^`]+`|\\\([^\n]{1,1000}?\\\))/g)
        .map((part, index) =>
          part.startsWith('**') && part.endsWith('**') ? (
            <strong key={index}>{part.slice(2, -2)}</strong>
          ) : part.startsWith('`') && part.endsWith('`') ? (
            <code key={index}>{part.slice(1, -1)}</code>
          ) : part.startsWith('\\(') && part.endsWith('\\)') ? (
            <Equation key={index} tex={part.slice(2, -2)} />
          ) : (
            part
          ),
        )}
    </>
  );
}

function CodeBlock({ source }: { source: string }) {
  const [feedback, setFeedback] = useState('');
  const language = source.slice(3, source.indexOf('\n')).trim();
  const code = source.slice(source.indexOf('\n') + 1).replace(/```$/, '');
  const tokens = language
    ? code.split(
        /(\b(?:const|let|function|return|class|import|from|export|def|if|else|for|while|async|await|SELECT|FROM|WHERE|true|false|null)\b)/g,
      )
    : [code];
  return (
    <div className="chat-code">
      <div className="chat-code-toolbar">
        <span>{language || 'Code'}</span>
        <button
          type="button"
          className="text-action"
          onClick={() => {
            void navigator.clipboard.writeText(code).then(
              () => setFeedback('Code copied.'),
              () => setFeedback('Could not copy code.'),
            );
          }}
        >
          Copy code
        </button>
      </div>
      {feedback && (
        <span className="progress-visually-hidden" role="status">
          {feedback}
        </span>
      )}
      <pre tabIndex={0} aria-label="Code block">
        <code>
          {tokens.map((token, index) =>
            index % 2 ? (
              <span className="chat-code-keyword" key={index}>
                {token}
              </span>
            ) : (
              token
            ),
          )}
        </code>
      </pre>
    </div>
  );
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="ai-markdown">
      {text
        .split(/(```[^\n]*\n[\s\S]*?(?:```|$)|\$\$[\s\S]{1,1000}?\$\$|\\\[[\s\S]{1,1000}?\\\])/g)
        .filter(Boolean)
        .map((block, index) => {
          if (block.startsWith('```')) return <CodeBlock key={index} source={block} />;
          if (
            (block.startsWith('$$') && block.endsWith('$$')) ||
            (block.startsWith('\\[') && block.endsWith('\\]'))
          )
            return <Equation key={index} tex={block.slice(2, -2)} display />;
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
          const render: React.ReactNode[] = [];
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const listMarker = /^(?:[-*]|\d+\.)\s+/;
            if (listMarker.test(line)) {
              const ordered = /^\d/.test(line);
              const List = ordered ? 'ol' : 'ul';
              const items = [];
              const start = i;
              while (
                i < lines.length &&
                listMarker.test(lines[i]) &&
                /^\d/.test(lines[i]) === ordered
              ) {
                items.push(
                  <li key={i}>
                    <Inline text={lines[i].replace(listMarker, '')} />
                  </li>,
                );
                i++;
              }
              render.push(<List key={start}>{items}</List>);
              i--;
            } else if (/^#{1,6}\s/.test(line)) {
              render.push(
                <h4 key={i}>
                  <Inline text={line.replace(/^#{1,6}\s+/, '')} />
                </h4>,
              );
            } else {
              render.push(
                <p key={i}>
                  <Inline text={line} />
                </p>,
              );
            }
          }
          return <div key={index}>{render}</div>;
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
  onSaved: (saved: NonNullable<Draft['saved']>) => void;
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
      const saved = await request<NonNullable<Draft['saved']>>(
        `/assistant/drafts/${draft.id}/confirm`,
        json('POST', { title: name, items: items.filter((_, i) => !excluded.includes(i)) }),
      );
      onSaved(saved);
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

const historyGroups = [
  'Today',
  'Yesterday',
  'Previous 7 days',
  'Previous 30 days',
  'Older',
] as const;

function conversationTitle(question: string) {
  const text = question
    .replace(/\s+/g, ' ')
    .replace(/^(?:please\s+)?(?:can you|could you|would you)\s+/i, '');
  const chars = Array.from(text);
  if (chars.length <= 76) return text;
  const prefix = chars.slice(0, 76).join('');
  const lastSpace = prefix.lastIndexOf(' ');
  return `${lastSpace >= 45 ? prefix.slice(0, lastSpace) : prefix}…`;
}

function historyGroup(date: string) {
  const updated = new Date(date);
  const now = new Date();
  const day = (value: Date) =>
    Date.UTC(value.getFullYear(), value.getMonth(), value.getDate()) / 86400000;
  const age = day(now) - day(updated);
  return historyGroups[age <= 0 ? 0 : age === 1 ? 1 : age < 7 ? 2 : age < 30 ? 3 : 4];
}

function suggestedDraft(prompt: string): Kind | undefined {
  if (!/^\s*(please\s+)?(create|make|generate|build|draft|prepare|write)\b/i.test(prompt)) return;
  if (/\b(flashcards?|flash cards?)\b/i.test(prompt)) return 'flashcards';
  if (/\b(quiz|mcqs?|multiple.choice)\b/i.test(prompt)) return 'quiz';
  if (/\b(study plan|study schedule|planner)\b/i.test(prompt)) return 'plan';
}

export function AIStudyAssistantPage() {
  const [params] = useSearchParams();
  const [status, setStatus] = useState<Status>();
  const [confirmingAdult, setConfirmingAdult] = useState(false);
  const [chat, setChat] = useState<Chat>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [history, setHistory] = useState<Page<Chat>>({ entries: [], hasMore: false });
  const [search, setSearch] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [reloadHistory, setReloadHistory] = useState(0);
  const [older, setOlder] = useState({ page: 1, more: false });
  const [showHistory, setShowHistory] = useState(
    () => window.matchMedia('(min-width: 1100px)').matches,
  );
  const [prompt, setPrompt] = useState('');
  const [draftKind, setDraftKind] = useState<Kind | undefined>(() => {
    const initialMode = params.get('mode');
    return initialMode === 'quiz' || initialMode === 'flashcards' || initialMode === 'plan'
      ? initialMode
      : undefined;
  });
  const [draft, setDraft] = useState<Draft>();
  const [drafts, setDrafts] = useState<Page<Draft>>();
  const [draftPage, setDraftPage] = useState(1);
  const [subjects, setSubjects] = useState<Choice[]>([]);
  const [notes, setNotes] = useState<Choice[]>([]);
  const [subjectId, setSubjectId] = useState(params.get('subject') ?? '');
  const [noteId, setNoteId] = useState('');
  const [allowedHostedTarget, setAllowedHostedTarget] = useState<string>();
  const [language, setLanguage] = useState('auto');
  const [includeContext, setIncludeContext] = useState(false);
  const [includeProgress, setIncludeProgress] = useState(false);
  const [attachment, setAttachment] = useState<{ name: string; text: string }>();
  const [rename, setRename] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [editReply, setEditReply] = useState<string>();
  const [stream, setStream] = useState('');
  const [sending, setSending] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const controller = useRef<AbortController | null>(null);
  const chatLoad = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const historyToggle = useRef<HTMLButtonElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const enabled = Boolean(status?.eligible && status.provider !== 'disabled');
  const allowHosted = Boolean(status?.hostedTarget && allowedHostedTarget === status.hostedTarget);
  const hosted = status?.provider === 'compatible';
  const finalReply = messages.at(-1);
  const finalQuestion = messages.at(-2);

  useEffect(() => {
    const abort = new AbortController();
    void request<Status>('/assistant/status', { signal: abort.signal }).then(
      setStatus,
      (failure: unknown) => {
        if (!abort.signal.aborted) setError(readable(failure));
      },
    );
    return () => {
      abort.abort();
      controller.current?.abort();
      chatLoad.current?.abort();
    };
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    const timer = window.setTimeout(
      () => {
        void request<Page<Chat>>(
          `/assistant/conversations?search=${encodeURIComponent(search.trim())}&page=${historyPage}`,
          { signal: abort.signal },
        ).then(
          (result) => {
            if (abort.signal.aborted) return;
            setHistory((previous) =>
              historyPage === 1
                ? result
                : {
                    entries: [
                      ...previous.entries,
                      ...result.entries.filter(
                        (entry) => !previous.entries.some((chat) => chat.id === entry.id),
                      ),
                    ],
                    hasMore: result.hasMore,
                  },
            );
          },
          (failure: unknown) => {
            if (!abort.signal.aborted) setError(readable(failure));
          },
        );
      },
      search ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [search, historyPage, reloadHistory]);

  useEffect(() => {
    if (enabled && window.matchMedia('(pointer: fine)').matches) input.current?.focus();
  }, [enabled]);

  useEffect(() => {
    const field = input.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 160)}px`;
  }, [prompt]);

  useEffect(() => {
    const region = transcript.current;
    if (region && (busy || region.scrollHeight - region.scrollTop - region.clientHeight < 230))
      region.scrollTop = region.scrollHeight;
  }, [messages, stream, busy]);

  const handle = (action: () => Promise<unknown>) => {
    setError('');
    void action().catch((failure: unknown) => setError(readable(failure)));
  };
  const refreshHistory = () => {
    setHistoryPage(1);
    setReloadHistory((value) => value + 1);
  };

  async function openChat(id: string, page = 1) {
    chatLoad.current?.abort();
    const abort = new AbortController();
    chatLoad.current = abort;
    setChatLoading(true);
    try {
      const value = await request<{ conversation: Chat; messages: Message[]; hasMore: boolean }>(
        `/assistant/conversations/${id}?page=${page}`,
        { signal: abort.signal },
      );
      if (abort.signal.aborted) return;
      setChat(value.conversation);
      setRename(value.conversation.title);
      setMessages((previous) => (page === 1 ? value.messages : [...value.messages, ...previous]));
      setOlder({ page, more: value.hasMore });
      return value;
    } catch (failure) {
      if (!abort.signal.aborted) throw failure;
    } finally {
      if (!abort.signal.aborted) setChatLoading(false);
    }
  }

  function resetComposer() {
    setPrompt('');
    setDraftKind(undefined);
    setAttachment(undefined);
    setNoteId('');
    setEditReply(undefined);
    setDraft(undefined);
    setNotice('');
    setError('');
    setDeleteConfirm(false);
  }

  function closeMobileHistory() {
    if (!window.matchMedia('(min-width: 1100px)').matches) {
      setShowHistory(false);
      historyToggle.current?.focus();
    }
  }

  function newChat() {
    chatLoad.current?.abort();
    setChatLoading(false);
    setChat(undefined);
    setMessages([]);
    setOlder({ page: 1, more: false });
    resetComposer();
    closeMobileHistory();
    if (enabled) input.current?.focus();
  }

  async function send(question: string, replaceReplyId?: string) {
    if (
      !enabled ||
      controller.current ||
      chatLoading ||
      !question.trim() ||
      (hosted && !allowHosted)
    )
      return;
    question = question.trim();
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    setError('');
    setNotice('');
    setStream('');
    setSending(question);
    const kind = replaceReplyId ? undefined : (draftKind ?? suggestedDraft(question));
    const context = hosted
      ? { allowHosted, hostedTarget: allowedHostedTarget }
      : {
          includeContext,
          includeProgress,
          noteId: noteId || undefined,
          material: attachment?.text,
        };
    const options = { requestKey: crypto.randomUUID(), prompt: question, language, ...context };
    let conversation = chat;
    let streamed = false;
    try {
      if (kind) {
        if (hosted && kind === 'plan' && !status?.evaluationPlanner)
          throw new Error('Planner drafts require local AI.');
        const requested = Number(
          question.match(/\b(\d{1,2})(?:\s+|[-–])(?:day|question|quiz|card|mcq|flashcard)/i)?.[1] ??
            3,
        );
        const reference =
          finalReply?.role === 'assistant' &&
          /\b(this|above|previous|explanation)\b/i.test(question)
            ? `\nPrior response for reference: ${finalReply.text}`
            : '';
        const created = await request<Draft>(
          '/assistant/drafts',
          json(
            'POST',
            {
              ...options,
              prompt: `${question}${reference}`.slice(0, 2400),
              kind,
              count: Math.max(1, Math.min(8, requested)),
              subjectId: hosted ? undefined : subjectId || undefined,
            },
            abort.signal,
          ),
        );
        setDraft(created);
        setDrafts(undefined);
        setNotice('Draft ready for review.');
      } else {
        if (!conversation) {
          // Creation can finish even when generation is stopped, so retries reuse the same conversation.
          conversation = await request<Chat>(
            '/assistant/conversations',
            json('POST', {
              title: conversationTitle(question),
              subjectId: hosted ? null : subjectId || null,
            }),
          );
          setChat(conversation);
          setRename(conversation.title);
          refreshHistory();
        }
        const response = await fetch(
          `${base}/assistant/conversations/${conversation.id}/messages`,
          {
            credentials: 'include',
            ...json('POST', { ...options, replaceReplyId }, abort.signal),
          },
        );
        await readStream(response, (chunk) => {
          streamed = true;
          setStream((value) => value + chunk);
        });
        await openChat(conversation.id);
        refreshHistory();
        setNotice('Response saved.');
      }
      setPrompt('');
      setAttachment(undefined);
      setNoteId('');
      setEditReply(undefined);
      setDraftKind(undefined);
    } catch (failure) {
      let recovered = false;
      if (streamed && conversation && !kind) {
        const result = await openChat(conversation.id).catch(() => undefined);
        const latest = result?.messages.at(-1);
        const user = result?.messages.at(-2);
        if (!replaceReplyId && latest?.id !== finalReply?.id && user?.text === question) {
          recovered = true;
          setPrompt('');
          setAttachment(undefined);
          setNoteId('');
          setNotice('Response saved.');
          refreshHistory();
        }
      }
      if (!recovered) {
        setPrompt(question);
        setError(
          abort.signal.aborted
            ? 'Generation stopped. Your message is ready to retry.'
            : readable(failure),
        );
      }
    } finally {
      setStream('');
      setSending(undefined);
      setBusy(false);
      controller.current = null;
      void request<Status>('/assistant/status').then(setStatus, () => undefined);
    }
  }

  async function importText(file: File | undefined) {
    if (!file) return;
    try {
      if (!/\.(txt|md|csv)$/i.test(file.name) || file.size > 14_000)
        throw new Error('Choose a UTF-8 .txt, .md or .csv file of up to 3,500 characters.');
      const text = new TextDecoder('utf-8', { fatal: true })
        .decode(await file.arrayBuffer())
        .trim();
      const hasControls = Array.from(text).some(
        (character) => character.charCodeAt(0) < 32 && !['\n', '\r', '\t'].includes(character),
      );
      if (!text || text.length > 3500 || hasControls)
        throw new Error('Choose a UTF-8 text file of up to 3,500 characters.');
      setError('');
      setNoteId('');
      setAttachment({ name: file.name, text });
    } catch {
      setError('Choose a UTF-8 .txt, .md or .csv file of up to 3,500 characters.');
    }
  }

  async function getDrafts(page = 1) {
    const result = await request<Page<Draft>>(`/assistant/drafts?page=${page}`);
    setDrafts((previous) =>
      page === 1
        ? result
        : { entries: [...(previous?.entries ?? []), ...result.entries], hasMore: result.hasMore },
    );
    setDraftPage(page);
  }

  const grouped = historyGroups.map((group) => ({
    group,
    entries: history.entries.filter((item) => historyGroup(item.updatedAt) === group),
  }));

  return (
    <div className="product-page chat-workspace">
      <div className="chat-heading">
        <div>
          <h2>Study Assistant</h2>
          {status?.provider === 'test' && <p>Test fixture provider · simulated responses</p>}
        </div>
        <div className="chat-actions">
          <button
            ref={historyToggle}
            type="button"
            className="btn btn-secondary"
            aria-expanded={showHistory}
            aria-controls="assistant-history"
            onClick={() => setShowHistory((value) => !value)}
          >
            Chat history
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={newChat}>
            New chat
          </button>
        </div>
      </div>
      <div className={`chat-grid ${showHistory ? 'chat-grid-open' : ''}`}>
        <aside
          id="assistant-history"
          aria-label="Conversation history"
          hidden={!showHistory}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setShowHistory(false);
              historyToggle.current?.focus();
            }
          }}
        >
          <label className="field-label">
            Search chats
            <input
              type="search"
              value={search}
              maxLength={80}
              onChange={(event) => {
                setSearch(event.target.value);
                setHistoryPage(1);
              }}
            />
          </label>
          {grouped.map(
            ({ group, entries }) =>
              entries.length > 0 && (
                <section key={group} className="chat-history-group">
                  <h3>{group}</h3>
                  <ul>
                    {entries.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          disabled={busy}
                          aria-current={chat?.id === item.id || undefined}
                          onClick={() => {
                            resetComposer();
                            closeMobileHistory();
                            handle(() => openChat(item.id));
                          }}
                        >
                          {item.title}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ),
          )}
          {!history.entries.length && <p>No conversations found.</p>}
          {history.hasMore && (
            <button
              type="button"
              className="text-action"
              onClick={() => setHistoryPage((page) => Math.min(100, page + 1))}
            >
              Load more chats
            </button>
          )}
          <details
            onToggle={(event) => {
              if (event.currentTarget.open && !drafts) handle(() => getDrafts());
            }}
          >
            <summary>Saved drafts</summary>
            {drafts && !drafts.entries.length && <p>No drafts yet.</p>}
            {drafts?.entries.map((item) => (
              <button
                className="text-action"
                key={item.id}
                type="button"
                onClick={() => {
                  setDraft(item);
                  closeMobileHistory();
                }}
              >
                {item.content.title}
              </button>
            ))}
            {drafts?.hasMore && (
              <button
                type="button"
                className="text-action"
                onClick={() => handle(() => getDrafts(draftPage + 1))}
              >
                Load more drafts
              </button>
            )}
          </details>
        </aside>
        <section className="chat-main" aria-label="Conversation">
          {chat && (
            <details className="chat-menu">
              <summary>Conversation actions</summary>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handle(async () => {
                    await request(
                      `/assistant/conversations/${chat.id}`,
                      json('PATCH', { title: rename.trim() }),
                    );
                    setChat({ ...chat, title: rename.trim() });
                    refreshHistory();
                    setNotice('Chat renamed.');
                  });
                }}
              >
                <label className="field-label">
                  Conversation title
                  <input
                    value={rename}
                    maxLength={100}
                    onChange={(event) => setRename(event.target.value)}
                    required
                  />
                </label>
                <button className="btn btn-secondary" type="submit" disabled={busy}>
                  Rename chat
                </button>
              </form>
              {deleteConfirm ? (
                <div className="chat-actions">
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      handle(async () => {
                        await request(`/assistant/conversations/${chat.id}`, { method: 'DELETE' });
                        newChat();
                        refreshHistory();
                        setNotice('Chat deleted.');
                      })
                    }
                  >
                    Confirm deletion
                  </button>
                  <button
                    className="text-action"
                    type="button"
                    onClick={() => setDeleteConfirm(false)}
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="text-action"
                  disabled={busy}
                  onClick={() => setDeleteConfirm(true)}
                >
                  Delete chat
                </button>
              )}
            </details>
          )}
          <div ref={transcript} className="chat-transcript">
            {chatLoading && <p role="status">Loading conversation…</p>}
            {!messages.length && !sending && !draft && !chatLoading && (
              <div className="chat-welcome">
                <h3>
                  {!status
                    ? 'Checking assistant availability…'
                    : enabled
                      ? 'How can I help you today?'
                      : 'AI chat is unavailable'}
                </h3>
                {enabled && (
                  <p>Ask a question, work through an idea, or draft something to study.</p>
                )}
                {enabled && (
                  <div className="chat-actions">
                    {['Explain a concept', 'Brainstorm ideas', 'Practice an interview'].map(
                      (starter) => (
                        <button
                          className="btn btn-secondary"
                          key={starter}
                          type="button"
                          onClick={() => {
                            setPrompt(starter);
                            input.current?.focus();
                          }}
                        >
                          {starter}
                        </button>
                      ),
                    )}
                  </div>
                )}
              </div>
            )}
            {older.more && chat && (
              <button
                type="button"
                disabled={busy || chatLoading}
                className="text-action"
                onClick={() => handle(() => openChat(chat.id, older.page + 1))}
              >
                Load earlier messages
              </button>
            )}
            {messages.map((message) => (
              <article
                className={`chat-message chat-message-${message.role}`}
                key={message.id}
                aria-label={message.role === 'user' ? 'Your message' : 'Assistant response'}
              >
                {message.role === 'assistant' ? (
                  <Markdown text={message.text} />
                ) : (
                  <p>{message.text}</p>
                )}
                {message.role === 'assistant' && (
                  <button
                    className="text-action"
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(message.text).then(
                        () => setNotice('Response copied.'),
                        () => setError('Could not copy response.'),
                      );
                    }}
                  >
                    Copy response
                  </button>
                )}
                {enabled && message.id === finalReply?.id && finalQuestion?.role === 'user' && (
                  <button
                    type="button"
                    className="text-action"
                    disabled={busy || chatLoading || (hosted && !allowHosted)}
                    onClick={() => void send(finalQuestion.text, message.id)}
                  >
                    Regenerate response
                  </button>
                )}
                {enabled &&
                  message.id === finalQuestion?.id &&
                  finalReply?.role === 'assistant' && (
                    <button
                      type="button"
                      className="text-action"
                      disabled={busy || chatLoading}
                      onClick={() => {
                        setEditReply(finalReply.id);
                        setPrompt(message.text);
                        input.current?.focus();
                      }}
                    >
                      Edit message
                    </button>
                  )}
              </article>
            ))}
            {sending && (
              <article className="chat-message chat-message-user" aria-label="Message being sent">
                <p>{sending}</p>
              </article>
            )}
            {stream && (
              <article className="chat-message chat-message-assistant">
                <Markdown text={stream} />
              </article>
            )}
            {draft && (
              <DraftPreview
                key={draft.id}
                draft={draft}
                onSaved={(saved) => {
                  setDraft({ ...draft, saved });
                  setDrafts(undefined);
                }}
                onDeleted={() => {
                  setDraft(undefined);
                  setDrafts(undefined);
                }}
              />
            )}
          </div>
          <p className="chat-status" role="status">
            {busy ? 'Generating…' : notice}
          </p>
          {error && (
            <p className="chat-error" role="alert">
              {error}
            </p>
          )}
          {status?.needsAdultAttestation && (
            <form
              className="chat-composer"
              onSubmit={async (event) => {
                event.preventDefault();
                const form = event.currentTarget;
                const fields = new FormData(form);
                setConfirmingAdult(true);
                setError('');
                try {
                  await request(
                    '/assistant/eligibility',
                    json('POST', {
                      adult: fields.get('adult') === 'on',
                      password: fields.get('password'),
                    }),
                  );
                  setStatus(await request<Status>('/assistant/status'));
                } catch (failure) {
                  setError(failure instanceof Error ? failure.message : 'Confirmation failed.');
                } finally {
                  form.reset();
                  setConfirmingAdult(false);
                }
              }}
            >
              <label>
                <input name="adult" type="checkbox" required /> I confirm that I am 18 or older.
              </label>
              <label>
                Confirm your SmartStudy password
                <input name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="btn" type="submit" disabled={confirmingAdult}>
                Confirm eligibility
              </button>
            </form>
          )}
          {status && !status.eligible && !status.needsAdultAttestation && (
            <p className="chat-unavailable">Hosted AI is limited to approved accounts.</p>
          )}
          {status?.health === 'unavailable' && (
            <p className="chat-unavailable">
              The model is currently unavailable. You can retry or open saved chats.
            </p>
          )}
          {status?.provider === 'disabled' && (
            <p className="chat-unavailable">
              The AI provider is disabled. Conversation history and saved drafts remain available.
            </p>
          )}
          {enabled && (
            <form
              className="chat-composer"
              onSubmit={(event) => {
                event.preventDefault();
                void send(prompt, editReply);
              }}
            >
              {hosted && (
                <p className="chat-disclosure">
                  Messages and recent chat context are sent to {status?.hostedTarget}. Keep personal
                  data out of messages.
                </p>
              )}
              {hosted && (
                <label className="chat-check">
                  <input
                    type="checkbox"
                    checked={allowHosted}
                    onChange={(event) =>
                      setAllowedHostedTarget(
                        event.target.checked ? (status?.hostedTarget ?? undefined) : undefined,
                      )
                    }
                  />{' '}
                  I consent to hosted processing for this session
                </label>
              )}
              {attachment && (
                <div className="chat-actions">
                  <span>Selected text · {attachment.name}</span>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => setAttachment(undefined)}
                  >
                    Remove attachment
                  </button>
                </div>
              )}
              {editReply && (
                <div className="chat-actions">
                  <span>Editing your latest message</span>
                  <button
                    type="button"
                    className="text-action"
                    onClick={() => {
                      setEditReply(undefined);
                      setPrompt('');
                    }}
                  >
                    Cancel edit
                  </button>
                </div>
              )}
              <label className="progress-visually-hidden" htmlFor="assistant-message">
                Message
              </label>
              <textarea
                id="assistant-message"
                ref={input}
                value={prompt}
                rows={1}
                maxLength={2400}
                disabled={!enabled}
                placeholder="Ask anything..."
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    window.matchMedia('(pointer: fine)').matches
                  ) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
              />
              <div className="chat-composer-bar">
                <div className="chat-actions">
                  {enabled && !hosted && (
                    <>
                      <input
                        ref={fileInput}
                        aria-label="Import plain text"
                        type="file"
                        hidden
                        accept=".txt,.md,.csv"
                        onChange={(event) => {
                          void importText(event.currentTarget.files?.[0]);
                          event.currentTarget.value = '';
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-secondary"
                        disabled={busy}
                        title="UTF-8 .txt, .md, or .csv"
                        onClick={() => fileInput.current?.click()}
                      >
                        Attach text
                      </button>
                    </>
                  )}
                  {enabled && (
                    <details
                      className="chat-tools"
                      onToggle={(event) => {
                        if (event.currentTarget.open && !hosted && !subjects.length)
                          handle(async () => {
                            const [allSubjects, allNotes] = await Promise.all([
                              request<Choice[]>('/subjects'),
                              request<{ id: string; title: string }[]>('/notes'),
                            ]);
                            setSubjects(allSubjects);
                            setNotes(allNotes.map((item) => ({ id: item.id, name: item.title })));
                          });
                      }}
                    >
                      <summary>Tools and context</summary>
                      <label className="field-label">
                        Response language
                        <select
                          value={language}
                          onChange={(event) => setLanguage(event.target.value)}
                        >
                          <option value="auto">Automatic</option>
                          {['English', 'Hindi', 'Hinglish', 'Punjabi', 'Spanish', 'French'].map(
                            (option) => (
                              <option key={option}>{option}</option>
                            ),
                          )}
                        </select>
                      </label>
                      <label className="field-label">
                        Draft type
                        <select
                          value={draftKind ?? ''}
                          onChange={(event) =>
                            setDraftKind((event.target.value || undefined) as Kind | undefined)
                          }
                        >
                          <option value="">Automatic</option>
                          <option value="quiz">Quiz</option>
                          <option value="flashcards">Flashcards</option>
                          {(!hosted || status?.evaluationPlanner) && (
                            <option value="plan">Study plan</option>
                          )}
                        </select>
                      </label>
                      {!hosted && (
                        <>
                          {!chat && (
                            <label className="field-label">
                              Subject
                              <select
                                value={subjectId}
                                onChange={(event) => setSubjectId(event.target.value)}
                              >
                                <option value="">No subject</option>
                                {subjects.map((item) => (
                                  <option value={item.id} key={item.id}>
                                    {item.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                          <label className="field-label">
                            Saved note
                            <select
                              value={noteId}
                              onChange={(event) => {
                                setNoteId(event.target.value);
                                setAttachment(undefined);
                              }}
                            >
                              <option value="">No note</option>
                              {notes.map((item) => (
                                <option value={item.id} key={item.id}>
                                  {item.name}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="chat-check">
                            <input
                              type="checkbox"
                              checked={includeContext}
                              onChange={(event) => setIncludeContext(event.target.checked)}
                            />{' '}
                            Include academic profile
                          </label>
                          <label className="chat-check">
                            <input
                              type="checkbox"
                              checked={includeProgress}
                              onChange={(event) => setIncludeProgress(event.target.checked)}
                            />{' '}
                            Include recent study activity
                          </label>
                        </>
                      )}
                    </details>
                  )}
                </div>
                {busy ? (
                  <button
                    key="stop"
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => controller.current?.abort()}
                  >
                    Stop generation
                  </button>
                ) : (
                  <button
                    key="send"
                    type="submit"
                    className="btn btn-primary"
                    aria-label="Send message"
                    disabled={!enabled || chatLoading || !prompt.trim() || (hosted && !allowHosted)}
                  >
                    <span aria-hidden="true">↑</span> Send
                  </button>
                )}
              </div>
              <small className="chat-disclosure">
                {status && enabled ? `${status.used}/${status.limit} requests today · ` : ''}Model
                responses may be inaccurate. Live web access is unavailable.
              </small>
            </form>
          )}
        </section>
      </div>
    </div>
  );
}
