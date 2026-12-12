import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Action, Actions, Feedback, Pager, Panel } from './Common';
import { type Connection } from './Social';
import {
  community,
  dateLabel,
  useAction,
  useCommunity,
  type Page,
  type Person,
} from './communityApi';

type Participant = { host: Person; guest: Person };
type ChallengeRow = Participant & {
  id: string;
  groupId: string | null;
  title: string;
  state: string;
  expired: boolean;
};
type Challenge = {
  id: string;
  title: string;
  host: boolean;
  state: string;
  expiresAt: string;
  questions: { prompt: string; options: string[]; points: number }[];
  attempts: { mine: boolean; score: number; total: number }[];
  tied: boolean;
};
type StudyActivity = Participant & {
  id: string;
  topic: string;
  startsAt: string;
  minutes: number;
  accepted: boolean | null;
  hostDoneAt: string | null;
  guestDoneAt: string | null;
  canceledAt: string | null;
};

function InviteStudent({
  group,
  revision,
  userId,
}: {
  group: string | null;
  revision: number;
  userId: string;
}) {
  const friends = useCommunity<Page<Connection>>(group ? null : '/connections', revision);
  const members = useCommunity<{ memberships: { state: string; profile: Person }[] }>(
    group ? `/groups/${encodeURIComponent(group)}` : null,
    revision,
  );
  const profiles = group
    ? members.data?.memberships
        .filter((row) => row.state === 'ACTIVE' && row.profile.userId !== userId)
        .map((row) => row.profile)
    : friends.data?.items.map((row) => row.profile);
  return (
    <>
      <Feedback error={friends.error || members.error} />
      <label>
        {group ? 'Group participant' : 'Friend'}
        <select name="guest" required>
          <option value="">Choose a student</option>
          {profiles?.map((profile) => (
            <option key={profile.userId} value={profile.userId}>
              {profile.displayName}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function Challenges({
  userId,
  revision,
  refresh,
}: {
  userId: string;
  revision: number;
  refresh: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const group = params.get('group');
  const selected = params.get('challenge');
  const [before, setBefore] = useState<string | null>(null);
  const [kind, setKind] = useState('QUIZ');
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const query = new URLSearchParams();
  if (before) query.set('before', before);
  if (group) query.set('group', group);
  const rows = useCommunity<Page<ChallengeRow>>(
    `/challenges?${query}`,
    revision,
    before ? 0 : 12000,
  );
  const quizzes = useCommunity<{ id: string; title: string }[]>(
    kind === 'QUIZ' ? '/challenge-quizzes' : null,
    revision,
  );
  const action = useAction(refresh);
  return (
    <>
      <Panel title={group ? 'Group challenges' : 'Multiplayer challenges'}>
        <Feedback error={rows.error || quizzes.error || action.error} />
        <form
          className="community-form"
          onChange={() => setKey(crypto.randomUUID())}
          onSubmit={(event) => {
            event.preventDefault();
            const fields = new FormData(event.currentTarget);
            const input = {
              kind,
              guestId: fields.get('guest'),
              groupId: group ?? undefined,
              requestKey,
              ...(kind === 'QUIZ'
                ? { quizId: fields.get('quiz') }
                : { difficulty: fields.get('difficulty') }),
            };
            void action.run(async () => {
              const result = await community<{ id: string }>('/challenges', 'POST', input);
              setKey(crypto.randomUUID());
              setParams(group ? { group, challenge: result.id } : { challenge: result.id });
            });
          }}
        >
          <InviteStudent group={group} revision={revision} userId={userId} />
          <label>
            Challenge type
            <select value={kind} onChange={(event) => setKind(event.target.value)}>
              <option value="QUIZ">Quiz</option>
              <option value="NUMBER_SEQUENCE">Number Sequence</option>
            </select>
          </label>
          {kind === 'QUIZ' ? (
            <label>
              Your quiz
              <select name="quiz" required>
                <option value="">Choose a quiz</option>
                {quizzes.data?.map((quiz) => (
                  <option value={quiz.id} key={quiz.id}>
                    {quiz.title}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Difficulty
              <select name="difficulty">
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </label>
          )}
          <Actions>
            <Action disabled={action.pending}>Send challenge invitation</Action>
          </Actions>
        </form>
      </Panel>
      <Panel title="Challenge history">
        <Feedback loading={!rows.data && !rows.error} />
        {rows.data?.items.length === 0 && <p>No challenges yet.</p>}
        {rows.data?.items.map((row) => (
          <article className="community-record" key={row.id}>
            <h3>{row.title}</h3>
            <p>
              {row.host.userId === userId ? row.guest.displayName : row.host.displayName} ·{' '}
              {row.expired ? 'expired' : row.state.toLowerCase()}
            </p>
            <Link to={`?${new URLSearchParams({ ...(group && { group }), challenge: row.id })}`}>
              Open {row.title}
            </Link>
          </article>
        ))}
        <Pager current={before} next={rows.data?.next} move={setBefore} />
      </Panel>
      {selected && (
        <ChallengeDetail key={selected} id={selected} revision={revision} refresh={refresh} />
      )}
    </>
  );
}

function ChallengeDetail({
  id,
  revision,
  refresh,
}: {
  id: string;
  revision: number;
  refresh: () => void;
}) {
  const path = `/challenges/${encodeURIComponent(id)}`;
  const view = useCommunity<Challenge>(path, revision, 10000);
  const action = useAction(refresh);
  const row = view.data;
  const respond = (command: string) =>
    void action.run(() => community(path, 'PUT', { action: command }));
  return (
    <Panel title={row?.title ?? 'Challenge'}>
      <Feedback error={view.error || action.error} loading={!row && !view.error} />
      {row && (
        <>
          <p>
            Status · {row.state.toLowerCase()}. Closes {dateLabel(row.expiresAt)}.
          </p>
          {row.state === 'INVITED' && (
            <Actions>
              {row.host ? (
                <Action onClick={() => respond('cancel')}>Cancel challenge</Action>
              ) : (
                <>
                  <Action onClick={() => respond('accept')}>Accept challenge</Action>
                  <Action onClick={() => respond('decline')}>Decline challenge</Action>
                </>
              )}
            </Actions>
          )}
          {row.state === 'ACTIVE' && row.host && row.attempts.length === 0 && (
            <Action disabled={action.pending} onClick={() => respond('cancel')}>
              Cancel challenge
            </Action>
          )}
          {row.questions.length > 0 && (
            <form
              className="community-form"
              onSubmit={(event) => {
                event.preventDefault();
                const answers = new FormData(event.currentTarget);
                void action.run(() =>
                  community(`${path}/attempt`, 'POST', {
                    answers: row.questions.map((_, i) => answers.get(`question-${i}`)),
                  }),
                );
              }}
            >
              {row.questions.map((question, i) => (
                <fieldset className="community-checks" key={i}>
                  <legend>{question.prompt}</legend>
                  {question.options.map((option) => (
                    <label key={option}>
                      <input required type="radio" name={`question-${i}`} value={option} />
                      {option}
                    </label>
                  ))}
                </fieldset>
              ))}
              <Actions>
                <Action disabled={action.pending}>Submit challenge answers</Action>
              </Actions>
            </form>
          )}
          {row.attempts.map((attempt) => (
            <p key={String(attempt.mine)}>
              {attempt.mine ? 'Your score' : 'Other participant’s score'} · {attempt.score}/
              {attempt.total}
            </p>
          ))}
          {row.tied && <p>Both participants earned the same score.</p>}
        </>
      )}
    </Panel>
  );
}

export function Activities({
  userId,
  revision,
  refresh,
}: {
  userId: string;
  revision: number;
  refresh: () => void;
}) {
  const [params] = useSearchParams();
  const group = params.get('group');
  const [before, setBefore] = useState<string | null>(null);
  const query = new URLSearchParams();
  if (group) query.set('group', group);
  if (before) query.set('before', before);
  const list = useCommunity<Page<StudyActivity>>(`/activities?${query}`, revision, 12000);
  const action = useAction(refresh);
  const respond = (id: string, command: string) =>
    void action.run(() => community(`/activities/${id}`, 'PUT', { action: command }));
  return (
    <>
      <Panel title="Plan a shared study session">
        <p>
          Invite an eligible student and use your own focus timer when the session starts.
          Completion is self-reported and earns no attendance XP.
        </p>
        <Feedback error={action.error || list.error} />
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const fields = new FormData(form);
            void action.run(async () => {
              await community('/activities', 'POST', {
                guestId: fields.get('guest'),
                groupId: group ?? undefined,
                topic: fields.get('topic'),
                startsAt: new Date(String(fields.get('start'))).toISOString(),
                minutes: Number(fields.get('minutes')),
              });
              form.reset();
              setBefore(null);
            });
          }}
        >
          <InviteStudent group={group} revision={revision} userId={userId} />
          <label>
            Session topic
            <input name="topic" required minLength={2} maxLength={100} />
          </label>
          <label>
            Starts at (local time)
            <input type="datetime-local" name="start" required />
          </label>
          <label>
            Minutes
            <input name="minutes" type="number" min={5} max={120} defaultValue={25} required />
          </label>
          <Actions>
            <Action disabled={action.pending}>Invite to study session</Action>
          </Actions>
        </form>
      </Panel>
      <Panel title="Shared study sessions">
        {list.data?.items.length === 0 && <p>No shared study sessions yet.</p>}
        {list.data?.items.map((row) => {
          const host = row.host.userId === userId;
          const mine = host ? row.hostDoneAt : row.guestDoneAt;
          const other = host ? row.guestDoneAt : row.hostDoneAt;
          const started = new Date(row.startsAt) <= new Date();
          return (
            <article key={row.id} className="community-record">
              <h3>{row.topic}</h3>
              <p>
                {dateLabel(row.startsAt)} · {row.minutes} minutes ·{' '}
                {host ? row.guest.displayName : row.host.displayName}
              </p>
              <p>
                {row.canceledAt
                  ? 'Canceled'
                  : row.accepted === null
                    ? started
                      ? 'Invitation expired'
                      : 'Awaiting response'
                    : row.accepted
                      ? 'Accepted'
                      : 'Declined'}
              </p>
              {mine && <p>You marked this session complete.</p>}
              {other && <p>The other participant marked this session complete.</p>}
              {!row.canceledAt && (
                <Actions>
                  {host && !started && (
                    <Action onClick={() => respond(row.id, 'cancel')}>Cancel session</Action>
                  )}
                  {!host && !started && row.accepted === null && (
                    <>
                      <Action onClick={() => respond(row.id, 'accept')}>
                        Accept study session
                      </Action>
                      <Action onClick={() => respond(row.id, 'decline')}>
                        Decline study session
                      </Action>
                    </>
                  )}
                  {started && row.accepted && !mine && (
                    <>
                      <Link className="btn btn-secondary" to="/study">
                        Open focus timer
                      </Link>
                      <Action onClick={() => respond(row.id, 'complete')}>
                        Mark my session complete
                      </Action>
                    </>
                  )}
                </Actions>
              )}
            </article>
          );
        })}
        <Pager current={before} next={list.data?.next} move={setBefore} />
      </Panel>
    </>
  );
}

export function Leaderboard({ revision }: { revision: number }) {
  const [params] = useSearchParams();
  const group = params.get('group');
  const [period, setPeriod] = useState('week');
  const [offset, setOffset] = useState<string | null>(null);
  const request = new URLSearchParams({ period, offset: offset ?? '0', ...(group && { group }) });
  const scores = useCommunity<{
    items: { userId: string; xp: number; rank: number; displayName: string; username: string }[];
    next: number | null;
  }>(`/leaderboard?${request}`, revision);
  return (
    <Panel title={group ? 'Group XP leaderboard' : 'Friends XP leaderboard'}>
      <p>Students who opt in appear here once they earn XP in the selected UTC period.</p>
      <label className="community-field">
        Ranking period
        <select
          value={period}
          onChange={(event) => {
            setPeriod(event.target.value);
            setOffset(null);
          }}
        >
          <option value="week">This week</option>
          <option value="month">This month</option>
        </select>
      </label>
      <Feedback error={scores.error} loading={!scores.data && !scores.error} />
      {scores.data?.items.length === 0 && <p>No opted-in XP to rank in this period.</p>}
      {scores.data?.items.length ? (
        <table className="community-rank">
          <caption>Opted-in student rankings</caption>
          <thead>
            <tr>
              <th scope="col">Rank</th>
              <th scope="col">Student</th>
              <th scope="col">XP</th>
            </tr>
          </thead>
          <tbody>
            {scores.data.items.map((row) => (
              <tr key={row.userId}>
                <td>{row.rank}</td>
                <td>
                  {row.displayName} <small>@{row.username}</small>
                </td>
                <td>{row.xp}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <Pager current={offset} next={scores.data?.next} move={setOffset} />
    </Panel>
  );
}
