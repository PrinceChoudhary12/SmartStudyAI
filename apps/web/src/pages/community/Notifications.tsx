import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Action, Actions, Feedback, Pager, Panel } from './Common';
import {
  community,
  dateLabel,
  useAction,
  useCommunity,
  type Inbox,
  type Page,
} from './communityApi';

const notificationLabels: Record<string, string> = {
  friend_request: 'New friend request',
  friend_accepted: 'Friend request accepted',
  message: 'New private message',
  group_invite: 'Study group invitation',
  group_membership: 'Group membership approved',
  group_declined: 'Group membership request declined',
  group_request: 'New group membership request',
  challenge_invite: 'Challenge invitation',
  challenge_result: 'Challenge results are ready',
  study_invite: 'Shared study invitation',
  report_reviewed: 'A moderator reviewed your report',
};

function notificationPath(kind: string, targetId: string) {
  const id = encodeURIComponent(targetId);
  if (kind === 'message') return `/community/messages?thread=${id}`;
  if (kind === 'challenge_invite' || kind === 'challenge_result')
    return `/community/challenges?challenge=${id}`;
  if (kind === 'group_membership' || kind === 'group_request')
    return `/community/groups?group=${id}`;
  if (kind.startsWith('group_')) return '/community/groups';
  if (kind === 'study_invite') return '/community/activities';
  if (kind === 'report_reviewed') return '/community/reports';
  return '/community/friends';
}

export function NotificationBell({ revision }: { revision: number }) {
  const inbox = useCommunity<Inbox>('/notifications', revision, 15000);
  const unread = inbox.data?.unread ?? 0;
  return (
    <Link
      className="community-notification-bell"
      aria-label={unread ? `Community notifications, ${unread} unread` : 'Community notifications'}
      to="/community/notifications"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />
      </svg>
      {unread > 0 && <strong aria-hidden="true">{unread > 99 ? '99+' : unread}</strong>}
    </Link>
  );
}

export function Notifications({ revision, refresh }: { revision: number; refresh: () => void }) {
  const [before, setBefore] = useState<string | null>(null);
  const data = useCommunity<Inbox>(
    `/notifications${before ? `?before=${before}` : ''}`,
    revision,
    10000,
  );
  const action = useAction(refresh);
  return (
    <Panel title="Notifications">
      <Feedback error={data.error || action.error} loading={!data.data && !data.error} />
      {data.data?.unread ? (
        <Actions>
          <Action
            disabled={action.pending}
            onClick={() => void action.run(() => community('/notifications/read-all', 'PUT'))}
          >
            Mark all as read
          </Action>
        </Actions>
      ) : null}
      {data.data?.items.length === 0 && <p>No community notifications yet.</p>}
      {data.data?.items.map((row) => (
        <article className="community-record" key={row.id}>
          <h3>
            <Link to={notificationPath(row.kind, row.targetId)}>
              {notificationLabels[row.kind] ?? 'Community update'}
            </Link>
          </h3>
          <p>
            {row.readAt ? 'Read' : 'Unread'} · {dateLabel(row.createdAt)}
          </p>
          {!row.readAt && (
            <Action
              disabled={action.pending}
              onClick={() =>
                void action.run(() => community(`/notifications/${row.id}/read`, 'PUT'))
              }
            >
              Mark as read
            </Action>
          )}
        </article>
      ))}
      <Pager next={data.data?.next} current={before} move={setBefore} />
    </Panel>
  );
}

type Report = {
  id: string;
  status: string;
  category: string;
  targetType: string;
  createdAt: string;
};
type ModerationReport = Report & {
  details: string;
  evidence: string;
  action?: { action: string; reason: string; createdAt: string };
};

export function Reports({ revision }: { revision: number }) {
  const [before, setBefore] = useState<string | null>(null);
  const list = useCommunity<Page<Report>>(`/reports${before ? `?before=${before}` : ''}`, revision);
  return (
    <Panel title="My reports">
      <Feedback error={list.error} loading={!list.data && !list.error} />
      {list.data?.items.length === 0 && <p>You have no reports.</p>}
      {list.data?.items.map((report) => (
        <article key={report.id} className="community-record">
          <h3>
            {report.category.replaceAll('_', ' ')} · {report.targetType}
          </h3>
          <p>
            {report.status.toLowerCase()} · {dateLabel(report.createdAt)}
          </p>
        </article>
      ))}
      <Pager next={list.data?.next} current={before} move={setBefore} />
    </Panel>
  );
}

export function Moderation({ revision, refresh }: { revision: number; refresh: () => void }) {
  const [status, setStatus] = useState('OPEN');
  const [before, setBefore] = useState<string | null>(null);
  const list = useCommunity<Page<ModerationReport>>(
    `/moderation?status=${status}${before ? `&before=${before}` : ''}`,
    revision,
  );
  const action = useAction(refresh);
  return (
    <Panel title="Community moderation">
      <label className="community-field">
        Review status
        <select
          value={status}
          onChange={(event) => {
            setStatus(event.target.value);
            setBefore(null);
          }}
        >
          <option value="OPEN">Open</option>
          <option value="ACTIONED">Actioned</option>
          <option value="DISMISSED">Dismissed</option>
        </select>
      </label>
      <Feedback error={list.error || action.error} loading={!list.data && !list.error} />
      {list.data?.items.length === 0 && <p>No reports with this status.</p>}
      {list.data?.items.map((report) => (
        <article className="community-record" key={report.id}>
          <h3>
            {report.category.replaceAll('_', ' ')} · {report.targetType}
          </h3>
          <p>Reported {dateLabel(report.createdAt)}</p>
          <blockquote className="community-text">{report.evidence}</blockquote>
          {report.details && <p className="community-text">{report.details}</p>}
          {report.action ? (
            <p>
              {report.action.action} · {report.action.reason}
            </p>
          ) : (
            <form
              className="community-form"
              onSubmit={(event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                if (window.confirm('Record this moderation decision?'))
                  void action.run(() =>
                    community(`/moderation/${report.id}`, 'PUT', {
                      action: form.get('action'),
                      reason: form.get('reason'),
                    }),
                  );
              }}
            >
              <label>
                Moderation decision
                <select name="action">
                  <option value="dismiss">Dismiss report</option>
                  {report.targetType !== 'profile' && (
                    <option value="hide">Hide reported content</option>
                  )}
                  <option value="suspend">Suspend community access</option>
                </select>
              </label>
              <label>
                Review reason
                <textarea name="reason" required minLength={5} maxLength={500} />
              </label>
              <Actions>
                <Action disabled={action.pending}>Record decision</Action>
              </Actions>
            </form>
          )}
        </article>
      ))}
      <Pager next={list.data?.next} current={before} move={setBefore} />
    </Panel>
  );
}
