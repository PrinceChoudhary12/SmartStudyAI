import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Action, Actions, Feedback, Pager, Panel, PersonLabel } from './Common';
import { ReportForm, type Connection } from './Social';
import {
  community,
  dateLabel,
  useAction,
  useCommunity,
  type Page,
  type Person,
} from './communityApi';

type Role = 'OWNER' | 'MODERATOR' | 'MEMBER';
type Member = { profile: Person; role: Role; state: 'INVITED' | 'REQUESTED' | 'ACTIVE' };
type Group = {
  id: string;
  name: string;
  description: string;
  category: string;
  topic: string | null;
  policy: 'INVITE_ONLY' | 'APPROVAL';
  maxMembers: number;
};
type GroupDetail = Group & { role: Role; memberships: Member[] };
type GroupSummary = Group & { memberships: { role: Role; state: Member['state'] }[] };
type Entry = {
  id: string;
  author: Person;
  text: string;
  title?: string;
  url?: string;
  createdAt: string;
};
type NotesResponse = { notes: { id: string; title: string }[] };

function GroupForm({
  group,
  pending,
  submit,
}: {
  group?: Group;
  pending: boolean;
  submit: (data: Omit<Group, 'id'>) => void;
}) {
  return (
    <form
      className="community-form"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        submit({
          name: String(form.get('name')),
          description: String(form.get('description')),
          category: String(form.get('category')),
          topic: String(form.get('topic')) || null,
          policy: form.get('policy') === 'APPROVAL' ? 'APPROVAL' : 'INVITE_ONLY',
          maxMembers: Number(form.get('maxMembers')),
        });
      }}
    >
      <label>
        Group name
        <input name="name" required minLength={3} maxLength={80} defaultValue={group?.name} />
      </label>
      <label>
        Description
        <textarea name="description" maxLength={500} defaultValue={group?.description} />
      </label>
      <label>
        Academic category
        <input
          name="category"
          required
          minLength={2}
          maxLength={80}
          defaultValue={group?.category}
        />
      </label>
      <label>
        Subject or topic
        <input name="topic" maxLength={100} defaultValue={group?.topic ?? ''} />
      </label>
      <label>
        Membership policy
        <select name="policy" defaultValue={group?.policy ?? 'INVITE_ONLY'}>
          <option value="INVITE_ONLY">Private invitation only</option>
          <option value="APPROVAL">Discoverable, approval required</option>
        </select>
      </label>
      <label>
        Member limit
        <input
          type="number"
          name="maxMembers"
          min={2}
          max={30}
          required
          defaultValue={group?.maxMembers ?? 12}
        />
      </label>
      <Actions>
        <Action disabled={pending}>{group ? 'Save group settings' : 'Create study group'}</Action>
      </Actions>
    </form>
  );
}

export function StudyGroups({
  userId,
  revision,
  refresh,
}: {
  userId: string;
  revision: number;
  refresh: () => void;
}) {
  const [params, setParams] = useSearchParams();
  const [scope, setScope] = useState('mine');
  const [before, setBefore] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const groupId = params.get('group');
  const list = useCommunity<Page<GroupSummary>>(
    `/groups?scope=${scope}${before ? `&before=${before}` : ''}`,
    revision,
  );
  const action = useAction(refresh);
  return (
    <>
      <Panel title="Study groups">
        <Actions>
          <Action
            onClick={() => {
              setScope('mine');
              setBefore(null);
            }}
          >
            My study groups
          </Action>
          <Action
            onClick={() => {
              setScope('discover');
              setBefore(null);
            }}
          >
            Discover study groups
          </Action>
          <Action onClick={() => setCreating(!creating)}>
            {creating ? 'Close group form' : 'New study group'}
          </Action>
        </Actions>
        <Feedback error={list.error || action.error} loading={!list.data && !list.error} />
        {creating && (
          <GroupForm
            pending={action.pending}
            submit={(data) =>
              void action.run(async () => {
                const result = await community<{ id: string }>('/groups', 'POST', data);
                setCreating(false);
                setScope('mine');
                setBefore(null);
                setParams({ group: result.id });
              })
            }
          />
        )}
        {list.data?.items.length === 0 && (
          <p>
            {scope === 'mine'
              ? 'You have no groups or invitations.'
              : 'No discoverable groups are available.'}
          </p>
        )}
        {list.data?.items.map((group) => {
          const mine = group.memberships[0];
          return (
            <article key={group.id} className="community-record">
              <h3>{group.name}</h3>
              <p>
                {group.category}
                {group.topic && ` · ${group.topic}`}
              </p>
              {group.description && <p>{group.description}</p>}
              <Actions>
                {mine?.state === 'ACTIVE' ? (
                  <Link className="btn btn-secondary" to={`?group=${group.id}`}>
                    Open {group.name}
                  </Link>
                ) : mine?.state === 'INVITED' ? (
                  <>
                    <Action
                      disabled={action.pending}
                      onClick={() =>
                        void action.run(async () => {
                          await community(`/groups/${group.id}/membership`, 'POST', {
                            action: 'accept',
                          });
                          setParams({ group: group.id });
                        })
                      }
                    >
                      Accept group invitation
                    </Action>
                    <Action
                      disabled={action.pending}
                      onClick={() =>
                        void action.run(() =>
                          community(`/groups/${group.id}/membership`, 'POST', {
                            action: 'decline',
                          }),
                        )
                      }
                    >
                      Decline group invitation
                    </Action>
                  </>
                ) : mine?.state === 'REQUESTED' ? (
                  <>
                    <span>Approval pending</span>
                    <Action
                      disabled={action.pending}
                      onClick={() =>
                        void action.run(() =>
                          community(`/groups/${group.id}/membership`, 'POST', { action: 'leave' }),
                        )
                      }
                    >
                      Withdraw request
                    </Action>
                  </>
                ) : (
                  <Action
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        await community(`/groups/${group.id}/membership`, 'POST', {
                          action: 'request',
                        });
                        setScope('mine');
                        setBefore(null);
                      })
                    }
                  >
                    Request to join
                  </Action>
                )}
              </Actions>
            </article>
          );
        })}
        <Pager current={before} next={list.data?.next} move={setBefore} />
      </Panel>
      {groupId && (
        <GroupWorkspace
          key={groupId}
          id={groupId}
          userId={userId}
          revision={revision}
          refresh={refresh}
          close={() => setParams({})}
        />
      )}
    </>
  );
}

function GroupWorkspace({
  id,
  userId,
  revision,
  refresh,
  close,
}: {
  id: string;
  userId: string;
  revision: number;
  refresh: () => void;
  close: () => void;
}) {
  const root = `/groups/${encodeURIComponent(id)}`;
  const view = useCommunity<GroupDetail>(root, revision);
  const friends = useCommunity<Page<Connection>>(
    view.data?.role === 'OWNER' ? '/connections' : null,
    revision,
  );
  const [section, setSection] = useState('discussion');
  const [confirmArchive, setConfirmArchive] = useState(false);
  const action = useAction(refresh);
  const updateMember = (command: string, studentId?: string) =>
    void action.run(() => community(`${root}/membership`, 'POST', { action: command, studentId }));
  const group = view.data;
  return (
    <Panel title={group?.name ?? 'Group workspace'}>
      <Feedback error={view.error || action.error} loading={!group && !view.error} />
      {group && (
        <>
          <p>{[group.category, group.topic, group.description].filter(Boolean).join(' · ')}</p>
          <label className="community-field">
            Group workspace view
            <select value={section} onChange={(event) => setSection(event.target.value)}>
              <option value="discussion">Discussions</option>
              <option value="resources">Resources</option>
              <option value="members">Membership</option>
              <option value="activity">Challenges and shared sessions</option>
              {group.role !== 'MEMBER' && <option value="settings">Group settings</option>}
            </select>
          </label>
          {section === 'discussion' && (
            <GroupContent
              kind="posts"
              root={root}
              userId={userId}
              role={group.role}
              revision={revision}
              refresh={refresh}
            />
          )}
          {section === 'resources' && (
            <GroupContent
              kind="resources"
              root={root}
              userId={userId}
              role={group.role}
              revision={revision}
              refresh={refresh}
            />
          )}
          {section === 'activity' && (
            <Actions>
              <Link className="btn btn-secondary" to={`/community/challenges?group=${id}`}>
                Group challenges
              </Link>
              <Link className="btn btn-secondary" to={`/community/activities?group=${id}`}>
                Shared study sessions
              </Link>
              <Link className="btn btn-secondary" to={`/community/leaderboard?group=${id}`}>
                Group XP leaderboard
              </Link>
            </Actions>
          )}
          {section === 'members' && (
            <>
              {group.memberships.map((member) => (
                <article className="community-record" key={member.profile.userId}>
                  <PersonLabel person={member.profile} />
                  <p>
                    {member.state === 'ACTIVE'
                      ? member.role.toLowerCase()
                      : member.state === 'REQUESTED'
                        ? 'Requested membership'
                        : 'Invited'}
                  </p>
                  {member.profile.userId !== userId && (
                    <>
                      <Actions>
                        {group.role !== 'MEMBER' &&
                          member.role !== 'OWNER' &&
                          (group.role === 'OWNER' || member.role === 'MEMBER') && (
                            <>
                              {member.state === 'REQUESTED' ? (
                                <>
                                  <Action
                                    onClick={() => updateMember('approve', member.profile.userId)}
                                  >
                                    Approve membership
                                  </Action>
                                  <Action
                                    onClick={() => updateMember('reject', member.profile.userId)}
                                  >
                                    Reject request
                                  </Action>
                                </>
                              ) : (
                                <Action
                                  onClick={() => updateMember('remove', member.profile.userId)}
                                >
                                  Remove from group
                                </Action>
                              )}
                              {group.role === 'OWNER' && member.state === 'ACTIVE' && (
                                <>
                                  <Action
                                    onClick={() =>
                                      updateMember(
                                        member.role === 'MODERATOR' ? 'demote' : 'promote',
                                        member.profile.userId,
                                      )
                                    }
                                  >
                                    {member.role === 'MODERATOR'
                                      ? 'Remove moderator role'
                                      : 'Make moderator'}
                                  </Action>
                                  <Action
                                    onClick={() => {
                                      if (
                                        window.confirm(
                                          `Transfer group ownership to ${member.profile.displayName}?`,
                                        )
                                      )
                                        updateMember('transfer', member.profile.userId);
                                    }}
                                  >
                                    Transfer ownership
                                  </Action>
                                </>
                              )}
                            </>
                          )}
                        {member.state === 'ACTIVE' && (
                          <Action
                            onClick={() =>
                              void action.run(() =>
                                community(`/blocks/${member.profile.userId}`, 'PUT'),
                              )
                            }
                          >
                            Block group member
                          </Action>
                        )}
                      </Actions>
                      {member.state === 'ACTIVE' && (
                        <ReportForm kind="profile" id={member.profile.userId} />
                      )}
                    </>
                  )}
                </article>
              ))}
              {group.role === 'OWNER' ? (
                <form
                  className="community-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    updateMember(
                      'invite',
                      String(new FormData(event.currentTarget).get('student')),
                    );
                  }}
                >
                  <label>
                    Invite a friend
                    <select name="student" required>
                      <option value="">Choose friend</option>
                      {friends.data?.items.map((row) => (
                        <option key={row.id} value={row.profile.userId}>
                          {row.profile.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Actions>
                    <Action disabled={action.pending}>Send group invitation</Action>
                  </Actions>
                </form>
              ) : (
                <Actions>
                  <Action
                    disabled={action.pending}
                    onClick={() =>
                      void action.run(async () => {
                        await community(`${root}/membership`, 'POST', { action: 'leave' });
                        close();
                      })
                    }
                  >
                    Leave study group
                  </Action>
                </Actions>
              )}
            </>
          )}
          {section === 'settings' && group.role !== 'MEMBER' && (
            <>
              <GroupForm
                group={group}
                pending={action.pending}
                submit={(data) => void action.run(() => community(root, 'PUT', data))}
              />
              {group.role === 'OWNER' && (
                <Actions>
                  {confirmArchive ? (
                    <>
                      <Action
                        onClick={() =>
                          void action.run(async () => {
                            await community(`${root}/archive`, 'POST', { confirmed: true });
                            close();
                          })
                        }
                      >
                        Confirm archive
                      </Action>
                      <Action onClick={() => setConfirmArchive(false)}>Keep group</Action>
                    </>
                  ) : (
                    <Action onClick={() => setConfirmArchive(true)}>Archive group</Action>
                  )}
                </Actions>
              )}
            </>
          )}
        </>
      )}
    </Panel>
  );
}

function GroupContent({
  kind,
  root,
  userId,
  role,
  revision,
  refresh,
}: {
  kind: 'posts' | 'resources';
  root: string;
  userId: string;
  role: Role;
  revision: number;
  refresh: () => void;
}) {
  const [thread, setThread] = useState<string | null>(null);
  const [before, setBefore] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [source, setSource] = useState(false);
  const isPost = kind === 'posts';
  const query = new URLSearchParams();
  if (thread) query.set('thread', thread);
  if (before) query.set('before', before);
  const path = `${root}/${kind}`;
  const entries = useCommunity<Page<Entry>>(`${path}?${query}`, revision, before ? 0 : 12000);
  const notes = useCommunity<NotesResponse['notes']>(
    source ? `${root}/shareable-notes` : null,
    revision,
  );
  const action = useAction(refresh);
  return (
    <>
      <h3>{!isPost ? 'Shared resources' : thread ? 'Discussion replies' : 'Group discussion'}</h3>
      {thread && (
        <Action
          onClick={() => {
            setThread(null);
            setBefore(null);
          }}
        >
          Back to discussions
        </Action>
      )}
      <Feedback
        error={entries.error || action.error || notes.error}
        loading={!entries.data && !entries.error}
      />
      {entries.data?.items.length === 0 && (
        <p>{isPost ? 'No posts to show.' : 'No shared resources yet.'}</p>
      )}
      {entries.data?.items.map((row) => (
        <article key={row.id} className="community-record">
          <PersonLabel person={row.author} />
          <small>
            <time dateTime={row.createdAt}>{dateLabel(row.createdAt)}</time>
          </small>
          {row.title && <h4>{row.title}</h4>}
          {editing === row.id ? (
            <form
              className="community-form"
              onSubmit={(event) => {
                event.preventDefault();
                const text = new FormData(event.currentTarget).get('text');
                void action.run(async () => {
                  await community(`${path}/${row.id}`, 'PATCH', { text });
                  setEditing(null);
                });
              }}
            >
              <label>
                Edit post
                <textarea name="text" required maxLength={2000} defaultValue={row.text} />
              </label>
              <Actions>
                <Action>Save edit</Action>
                <Action onClick={() => setEditing(null)}>Cancel edit</Action>
              </Actions>
            </form>
          ) : (
            <p className="community-text">{row.text}</p>
          )}
          {row.url && (
            <a href={row.url} target="_blank" rel="noopener noreferrer">
              Open shared resource (new tab)
            </a>
          )}
          <Actions>
            {isPost && !thread && (
              <Action
                onClick={() => {
                  setThread(row.id);
                  setBefore(null);
                }}
              >
                Read or write replies
              </Action>
            )}
            {isPost && row.author.userId === userId && editing !== row.id && (
              <Action onClick={() => setEditing(row.id)}>Edit post</Action>
            )}
            {(row.author.userId === userId || role !== 'MEMBER') && (
              <Action
                onClick={() => {
                  if (window.confirm('Hide this item from the group?'))
                    void action.run(() => community(`${path}/${row.id}`, 'DELETE'));
                }}
              >
                Hide {isPost ? 'post' : 'resource'}
              </Action>
            )}
          </Actions>
          {row.author.userId !== userId && (
            <ReportForm kind={isPost ? 'post' : 'resource'} id={row.id} />
          )}
        </article>
      ))}
      <Pager current={before} next={entries.data?.next} move={setBefore} />
      <form
        key={thread ?? kind}
        className="community-form"
        onSubmit={(event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const fields = new FormData(form);
          const data = isPost
            ? { text: fields.get('text'), parentId: thread ?? undefined }
            : {
                title: fields.get('title'),
                text: fields.get('text') ?? '',
                url: fields.get('url') || undefined,
                noteId: fields.get('note') || undefined,
                confirmed: fields.has('confirmed'),
              };
          void action.run(async () => {
            await community(path, 'POST', data);
            form.reset();
            setSource(false);
            setBefore(null);
          });
        }}
      >
        {!isPost && (
          <>
            <label>
              Resource title
              <input name="title" required minLength={2} maxLength={100} />
            </label>
            <label>
              Educational link (HTTPS)
              <input type="url" name="url" maxLength={500} />
            </label>
            <label className="community-check">
              <input
                type="checkbox"
                checked={source}
                onChange={(event) => setSource(event.target.checked)}
              />
              Copy text from my saved note
            </label>
          </>
        )}
        {source ? (
          <label>
            Saved note
            <select required name="note">
              <option value="">Choose a note</option>
              {notes.data?.map((note) => (
                <option key={note.id} value={note.id}>
                  {note.title}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            {isPost ? (thread ? 'Write a reply' : 'Write a discussion post') : 'Study summary'}
            <textarea name="text" required={isPost} maxLength={isPost ? 2000 : 3500} />
          </label>
        )}
        {!isPost && (
          <label className="community-check">
            <input type="checkbox" name="confirmed" required />
            Share a copy of this material with group members
          </label>
        )}
        <Actions>
          <Action disabled={action.pending}>
            {isPost ? (thread ? 'Post reply' : 'Post discussion') : 'Share study resource'}
          </Action>
        </Actions>
      </form>
    </>
  );
}
