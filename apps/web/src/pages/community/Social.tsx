import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Action, Actions, Feedback, Pager, Panel, PersonLabel } from './Common';
import {
  community,
  dateLabel,
  useAction,
  useCommunity,
  type Page,
  type Person,
  type Preferences,
} from './communityApi';

const labels = {
  discoverable: 'Appear in student search',
  friendRequests: 'Allow friend requests',
  directMessages: 'Allow messages from friends',
  groupInvitations: 'Allow group and shared study invitations',
  challengeInvitations: 'Allow challenge invitations',
  leaderboard: 'Participate in opt-in XP rankings',
  shareCourse: 'Share my academic course',
  shareInstitution: 'Share my institution',
  notifications: 'Receive in-app community notifications',
} satisfies Partial<Record<keyof Preferences, string>>;
const privateProfile: Preferences = {
  username: '',
  displayName: '',
  bio: '',
  interests: '',
  discoverable: false,
  friendRequests: false,
  directMessages: false,
  groupInvitations: false,
  challengeInvitations: false,
  leaderboard: false,
  shareCourse: false,
  shareInstitution: false,
  notifications: true,
};

export function PreferencesPanel({
  initial,
  refresh,
}: {
  initial: Preferences | null;
  refresh: () => void;
}) {
  const [values, setValues] = useState(initial ?? privateProfile);
  const action = useAction(refresh);
  const [saved, setSaved] = useState(false);
  return (
    <Panel title="Community profile and privacy">
      <p>
        Choose a community display name and decide which details to share with eligible students.
      </p>
      <Feedback error={action.error} />
      {saved && <p role="status">Community preferences saved.</p>}
      <form
        className="community-form"
        onSubmit={(event) => {
          event.preventDefault();
          setSaved(false);
          void action
            .run(() => community('/profile', 'PUT', values))
            .then((result) => setSaved(Boolean(result)));
        }}
      >
        <label>
          Username
          <input
            required
            pattern="[a-zA-Z][a-zA-Z0-9_]{2,23}"
            maxLength={24}
            value={values.username}
            onChange={(event) => setValues({ ...values, username: event.target.value })}
          />
        </label>
        <label>
          Community display name
          <input
            required
            minLength={2}
            maxLength={60}
            value={values.displayName}
            onChange={(event) => setValues({ ...values, displayName: event.target.value })}
          />
        </label>
        <label>
          Biography
          <textarea
            maxLength={280}
            value={values.bio}
            onChange={(event) => setValues({ ...values, bio: event.target.value })}
          />
        </label>
        <label>
          Academic interests
          <input
            maxLength={120}
            value={values.interests}
            onChange={(event) => setValues({ ...values, interests: event.target.value })}
          />
        </label>
        <fieldset className="community-checks">
          <legend>Visibility and communication</legend>
          {(Object.keys(labels) as (keyof typeof labels)[]).map((key) => (
            <label key={key}>
              <input
                type="checkbox"
                checked={values[key]}
                onChange={(event) => setValues({ ...values, [key]: event.target.checked })}
              />
              {labels[key]}
            </label>
          ))}
        </fieldset>
        <Actions>
          <Action disabled={action.pending}>Save community preferences</Action>
        </Actions>
      </form>
    </Panel>
  );
}

export type Connection = { id: string; profile: Person; state: string; outgoing: boolean };
type Discovery = Person & { friendRequests: boolean; course?: string; institution?: string };

export function ReportForm({ kind, id }: { kind: string; id: string }) {
  const action = useAction(() => undefined);
  const [submitted, setSubmitted] = useState(false);
  return (
    <details className="community-report">
      <summary>Report {kind}</summary>
      {submitted ? (
        <p role="status">Report received privately.</p>
      ) : (
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            void action
              .run(() =>
                community('/reports', 'POST', {
                  targetType: kind,
                  targetId: id,
                  category: fields.get('category'),
                  details: fields.get('details'),
                }),
              )
              .then((result) => setSubmitted(Boolean(result)));
          }}
        >
          <label>
            Report category
            <select name="category">
              <option value="harassment">Harassment</option>
              <option value="spam">Spam</option>
              <option value="unsafe_content">Unsafe content</option>
              <option value="impersonation">Impersonation</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label>
            Details (optional)
            <textarea name="details" maxLength={500} />
          </label>
          <Feedback error={action.error} />
          <Actions>
            <Action disabled={action.pending}>Send report</Action>
          </Actions>
        </form>
      )}
    </details>
  );
}

export function Friends({ revision, refresh }: { revision: number; refresh: () => void }) {
  const [query, setQuery] = useState('');
  const [input, setInput] = useState('');
  const [state, setState] = useState('FRIENDS');
  const [before, setBefore] = useState<string | null>(null);
  const discovery = useCommunity<Discovery[]>(
    query ? `/discover?q=${encodeURIComponent(query)}` : null,
    revision,
  );
  const connections = useCommunity<Page<Connection>>(
    `/connections?state=${state}${before ? `&before=${before}` : ''}`,
    revision,
  );
  const blocks = useCommunity<Person[]>('/blocks', revision);
  const action = useAction(refresh);
  const [notice, setNotice] = useState('');
  const change = (id: string, command: string) => {
    setNotice('');
    void action
      .run(() =>
        community<{ state: string; outgoing?: boolean } | null>(`/connections/${id}`, 'POST', {
          action: command,
        }),
      )
      .then((result) => {
        if (command !== 'request' || !result) return;
        setNotice(
          result.state === 'FRIENDS'
            ? 'You are already connected.'
            : result.outgoing
              ? 'Friend request pending.'
              : 'This student already sent you a request.',
        );
      });
  };
  return (
    <>
      <Feedback error={action.error} />
      {notice && <p role="status">{notice}</p>}
      <Panel title="Find students">
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            setQuery(input.trim());
          }}
        >
          <label>
            Search by name, username, or shared academic information
            <input
              minLength={2}
              maxLength={60}
              required
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
          </label>
          <Actions>
            <Action>Search students</Action>
          </Actions>
        </form>
        <Feedback
          error={discovery.error}
          loading={Boolean(query && !discovery.data && !discovery.error)}
        />
        {discovery.data?.length === 0 && <p>No eligible profiles matched your search.</p>}
        {discovery.data?.map((person) => (
          <article className="community-record" key={person.userId}>
            <PersonLabel person={person} />
            {person.bio && <p>{person.bio}</p>}
            {[person.interests, person.course, person.institution].filter(Boolean).length > 0 && (
              <p>
                {[person.interests, person.course, person.institution].filter(Boolean).join(' · ')}
              </p>
            )}
            <Actions>
              {person.friendRequests && (
                <Action disabled={action.pending} onClick={() => change(person.userId, 'request')}>
                  Send friend request
                </Action>
              )}
            </Actions>
            <ReportForm kind="profile" id={person.userId} />
          </article>
        ))}
      </Panel>
      <Panel title="Friends and requests">
        <label className="community-field">
          Show
          <select
            value={state}
            onChange={(event) => {
              setState(event.target.value);
              setBefore(null);
            }}
          >
            <option value="FRIENDS">Friends</option>
            <option value="PENDING">Incoming and outgoing requests</option>
          </select>
        </label>
        <Feedback error={connections.error} loading={!connections.data && !connections.error} />
        {connections.data?.items.length === 0 && (
          <p>{state === 'FRIENDS' ? 'No friends yet.' : 'No pending requests.'}</p>
        )}
        {connections.data?.items.map((row) => (
          <article className="community-record" key={row.id}>
            <PersonLabel person={row.profile} />
            <Actions>
              {row.state === 'FRIENDS' ? (
                <>
                  <Link
                    className="btn btn-secondary"
                    to={`/community/messages?with=${row.profile.userId}`}
                  >
                    Open messages
                  </Link>
                  <Action
                    disabled={action.pending}
                    onClick={() => change(row.profile.userId, 'remove')}
                  >
                    Remove friend
                  </Action>
                </>
              ) : row.outgoing ? (
                <Action
                  disabled={action.pending}
                  onClick={() => change(row.profile.userId, 'cancel')}
                >
                  Cancel outgoing request
                </Action>
              ) : (
                <>
                  <Action
                    disabled={action.pending}
                    onClick={() => change(row.profile.userId, 'accept')}
                  >
                    Accept friend request
                  </Action>
                  <Action
                    disabled={action.pending}
                    onClick={() => change(row.profile.userId, 'decline')}
                  >
                    Decline
                  </Action>
                </>
              )}
              <Action
                disabled={action.pending}
                onClick={() =>
                  void action.run(() => community(`/blocks/${row.profile.userId}`, 'PUT'))
                }
              >
                Block student
              </Action>
            </Actions>
            <ReportForm kind="profile" id={row.profile.userId} />
          </article>
        ))}
        <Pager current={before} next={connections.data?.next} move={setBefore} />
      </Panel>
      <Panel title="Blocked students">
        <Feedback error={blocks.error} />
        {blocks.data?.length === 0 && <p>No blocked students.</p>}
        {blocks.data?.map((person) => (
          <article className="community-record" key={person.userId}>
            <PersonLabel person={person} />
            <Action
              disabled={action.pending}
              onClick={() => void action.run(() => community(`/blocks/${person.userId}`, 'DELETE'))}
            >
              Unblock student
            </Action>
          </article>
        ))}
      </Panel>
    </>
  );
}

type Thread = { id: string; unread: number; peer: Person | null };
type Message = { id: string; mine: boolean; text: string; createdAt: string };

export function Messages({ revision, refresh }: { revision: number; refresh: () => void }) {
  const [params, setParams] = useSearchParams();
  const [threadBefore, setThreadBefore] = useState<string | null>(null);
  const thread = params.get('thread');
  const withUser = params.get('with');
  const list = useCommunity<Page<Thread>>(
    `/messages${threadBefore ? `?before=${threadBefore}` : ''}`,
    revision,
    8000,
  );
  const action = useAction(refresh);
  const chosen = list.data?.items.find((row) => row.id === thread);
  return (
    <div className="community-columns">
      <Panel title="Conversations">
        <Feedback error={list.error || action.error} loading={!list.data && !list.error} />
        {withUser && (
          <Action
            disabled={action.pending}
            onClick={() =>
              void action.run(async () => {
                const row = await community<{ id: string }>(
                  `/messages/with/${encodeURIComponent(withUser)}`,
                  'PUT',
                );
                setParams({ thread: row.id });
              })
            }
          >
            Start private conversation
          </Action>
        )}
        {list.data?.items.length === 0 && <p>Open a conversation from your friends list.</p>}
        {list.data?.items.map((row) => (
          <div className="community-record" key={row.id}>
            <Link to={`?thread=${row.id}`} aria-current={row.id === thread ? 'page' : undefined}>
              {row.peer?.displayName ?? 'Archived conversation'}
              {row.unread ? ` · ${row.unread} unread` : ''}
            </Link>
          </div>
        ))}
        <Pager next={list.data?.next} current={threadBefore} move={setThreadBefore} />
      </Panel>
      {thread && (
        <ThreadPanel
          key={thread}
          id={thread}
          person={chosen?.peer}
          revision={revision}
          refresh={refresh}
        />
      )}
    </div>
  );
}

function ThreadPanel({
  id,
  person,
  revision,
  refresh,
}: {
  id: string;
  person?: Person | null;
  revision: number;
  refresh: () => void;
}) {
  const [before, setBefore] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const path = `/messages/${encodeURIComponent(id)}`;
  const list = useCommunity<Page<Message> & { canSend: boolean }>(
    `${path}${before ? `?before=${before}` : ''}`,
    revision,
    before ? 0 : 8000,
  );
  const action = useAction(refresh);
  const last = !before ? list.data?.items[0]?.id : undefined;
  useEffect(() => {
    if (!last) return;
    const controller = new AbortController();
    void community(`${path}/read`, 'PUT', { messageId: last }, controller.signal).catch(
      () => undefined,
    );
    return () => controller.abort();
  }, [last, path]);
  return (
    <Panel title={person?.displayName ?? 'Conversation'}>
      <Feedback error={list.error || action.error} loading={!list.data && !list.error} />
      {list.data?.items.length === 0 && <p>No messages yet.</p>}
      {list.data && (
        <div className="community-thread">
          {[...list.data.items].reverse().map((message) => (
            <article
              key={message.id}
              className={message.mine ? 'community-message mine' : 'community-message'}
            >
              <small>
                {message.mine ? 'You' : (person?.displayName ?? 'Other participant')} ·{' '}
                <time dateTime={message.createdAt}>{dateLabel(message.createdAt)}</time>
              </small>
              <p>{message.text}</p>
              {!message.mine && <ReportForm kind="message" id={message.id} />}
            </article>
          ))}
        </div>
      )}
      <Pager next={list.data?.next} current={before} move={setBefore} />
      {list.data?.canSend ? (
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            void action.run(async () => {
              await community(path, 'POST', { text, requestKey });
              setText('');
              setKey(crypto.randomUUID());
              setBefore(null);
            });
          }}
        >
          <label>
            Message
            <textarea
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setKey(crypto.randomUUID());
              }}
              required
              maxLength={2000}
              disabled={action.pending}
            />
          </label>
          <Actions>
            <Action disabled={action.pending || !text.trim()}>Send message</Action>
          </Actions>
        </form>
      ) : (
        list.data && <p>New messages are unavailable in this conversation.</p>
      )}
      {person && (
        <Actions>
          <Action
            disabled={action.pending}
            onClick={() => void action.run(() => community(`/blocks/${person.userId}`, 'PUT'))}
          >
            Block student
          </Action>
        </Actions>
      )}
    </Panel>
  );
}
