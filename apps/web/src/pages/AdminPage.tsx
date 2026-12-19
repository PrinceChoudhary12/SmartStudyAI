import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Action, Actions, Feedback, Panel } from './community/Common';
import { dateLabel, errorText } from './community/communityApi';
const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type Summary = {
  accounts: number;
  registeredToday: number;
  registeredWeek: number;
  focusActive: number;
  communityApproved: number;
  openReports: number;
  restricted: number;
  communityEnabled: boolean;
  ai: { state: string; count: number }[];
  process: { requests: number; serverErrors: number; latencyMs: number; uptimeSeconds: number };
};
type Account = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  operatorAccount: { administrator: boolean; restrictedAt: string | null } | null;
  communityEligibility: { moderator: boolean; suspendedAt: string | null } | null;
};
type Accounts = { items: Account[]; next: string | null };
type Audit = {
  administration: {
    items: { id: string; targetId: string; action: string; reason: string; createdAt: string }[];
    next: string | null;
  };
  moderation: { id: string; reportId: string; action: string; reason: string; createdAt: string }[];
};

async function api<T>(path: string, data?: unknown): Promise<T> {
  const response = await fetch(`${base}/admin${path}`, {
    credentials: 'include',
    ...(data === undefined
      ? {}
      : {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        }),
  });
  const payload = (await response.json()) as { success: boolean; message?: string; data: T };
  if (!response.ok || !payload.success)
    throw new Error(payload.message ?? 'Administration request failed.');
  return payload.data;
}

export default function AdminPage() {
  const [summary, setSummary] = useState<Summary>();
  const [accounts, setAccounts] = useState<Accounts>();
  const [audit, setAudit] = useState<Audit>();
  const [query, setQuery] = useState('');
  const [target, setTarget] = useState<Account | null>(null);
  const [mode, setMode] = useState('approve_adult');
  const [reportId, setReportId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function run(action: () => Promise<void>) {
    setPending(true);
    setError('');
    setNotice('');
    try {
      await action();
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setPending(false);
    }
  }
  const selectAccounts = async (before?: string) =>
    setAccounts(
      await api<Accounts>(
        `/accounts?${new URLSearchParams({ q: query, ...(before && { before }) })}`,
      ),
    );
  return (
    <div className="page-stack product-page community-workspace admin-workspace">
      <header className="page-heading">
        <div>
          <h2>Administration</h2>
          <p>Review service activity, manage account access, and inspect audit records.</p>
        </div>
      </header>
      <Feedback error={error} loading={pending} />
      {notice && <p role="status">{notice}</p>}
      <Panel title="Operations">
        <Actions>
          <Action
            disabled={pending}
            onClick={() => void run(async () => setSummary(await api<Summary>('/overview')))}
          >
            Load operations summary
          </Action>
          <Link to="/community/moderation" className="btn btn-secondary">
            Open moderation queue
          </Link>
        </Actions>
        {summary && (
          <dl className="admin-metrics">
            <div>
              <dt>Registered accounts</dt>
              <dd>{summary.accounts}</dd>
            </div>
            <div>
              <dt>Registrations in the last 24 hours</dt>
              <dd>{summary.registeredToday}</dd>
            </div>
            <div>
              <dt>Registrations in the last seven days</dt>
              <dd>{summary.registeredWeek}</dd>
            </div>
            <div>
              <dt>Accounts with completed focus sessions in 30 days</dt>
              <dd>{summary.focusActive}</dd>
            </div>
            <div>
              <dt>Approved community accounts</dt>
              <dd>{summary.communityApproved}</dd>
            </div>
            <div>
              <dt>Open reports</dt>
              <dd>{summary.openReports}</dd>
            </div>
            <div>
              <dt>Restricted accounts</dt>
              <dd>{summary.restricted}</dd>
            </div>
            <div>
              <dt>Community</dt>
              <dd>{summary.communityEnabled ? 'Enabled for approved accounts' : 'Disabled'}</dd>
            </div>
            <div>
              <dt>AI attempts by state in 24 hours</dt>
              <dd>
                {summary.ai.map((row) => `${row.state} ${row.count}`).join(' · ') || 'No attempts'}
              </dd>
            </div>
            <div>
              <dt>API requests since process start</dt>
              <dd>
                {summary.process.requests} · {summary.process.serverErrors} server errors
              </dd>
            </div>
          </dl>
        )}
      </Panel>
      <Panel title="Account management">
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            void run(() => selectAccounts());
          }}
        >
          <label>
            Account name or email
            <input
              required
              minLength={2}
              maxLength={120}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <Actions>
            <Action disabled={pending}>Search accounts</Action>
          </Actions>
        </form>
        {accounts?.items.length === 0 && <p>No accounts matched.</p>}
        {accounts?.items.map((item) => (
          <article className="community-record" key={item.id}>
            <h3>{item.name}</h3>
            <p>
              {item.email} · Registered {dateLabel(item.createdAt)}
            </p>
            <p>
              {item.operatorAccount?.administrator
                ? 'Administrator'
                : item.operatorAccount?.restrictedAt
                  ? 'Restricted account'
                  : 'Student'}{' '}
              ·{' '}
              {item.communityEligibility?.suspendedAt
                ? 'Community suspended'
                : item.communityEligibility
                  ? 'Community approved'
                  : 'Community unapproved'}
            </p>
            {!item.operatorAccount?.administrator && (
              <Actions>
                <Action
                  onClick={() => {
                    setTarget(item);
                    setReportId(null);
                    setMode('approve_adult');
                  }}
                >
                  Manage {item.name}
                </Action>
              </Actions>
            )}
          </article>
        ))}
        {accounts?.next && (
          <Actions>
            <Action
              disabled={pending}
              onClick={() => void run(() => selectAccounts(accounts.next ?? undefined))}
            >
              Next accounts
            </Action>
          </Actions>
        )}
      </Panel>
      {(target || reportId) && (
        <Panel
          title={target ? `Confirm changes for ${target.name}` : 'Confirm content restoration'}
        >
          <form
            className="community-form"
            onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              void run(async () => {
                const result = await api<{ changed: boolean }>(
                  `/actions/${target?.id ?? reportId}`,
                  {
                    action: mode,
                    reason: form.get('reason'),
                    confirmed: form.has('confirmed'),
                    password: form.get('password'),
                    adultVerified: form.has('adult') ? true : undefined,
                  },
                );
                setTarget(null);
                setReportId(null);
                if (target && query.trim().length > 1) await selectAccounts();
                setNotice(
                  result.changed
                    ? 'Decision recorded.'
                    : 'The requested state was already applied.',
                );
              });
            }}
          >
            {target && (
              <label>
                Operation
                <select value={mode} onChange={(event) => setMode(event.target.value)}>
                  <option value="approve_adult">Approve verified adult</option>
                  <option value="suspend_community">Suspend community access</option>
                  <option value="restrict_account">Restrict account and revoke sessions</option>
                  <option value="restore_account">Restore account access</option>
                </select>
              </label>
            )}
            {mode === 'approve_adult' && (
              <label className="community-check">
                <input type="checkbox" name="adult" required />
                Adult eligibility verified through operator procedures
              </label>
            )}
            <label>
              Audit reason
              <textarea required minLength={8} maxLength={280} name="reason" />
            </label>
            <label>
              Administrator password
              <input required type="password" autoComplete="current-password" name="password" />
            </label>
            <label className="community-check">
              <input type="checkbox" name="confirmed" required />
              Confirm this action
            </label>
            <Actions>
              <Action disabled={pending}>Record administrative action</Action>
              <Action
                onClick={() => {
                  setTarget(null);
                  setReportId(null);
                }}
              >
                Cancel action
              </Action>
            </Actions>
          </form>
        </Panel>
      )}
      <Panel title="Audit history">
        <Actions>
          <Action
            disabled={pending}
            onClick={() => void run(async () => setAudit(await api<Audit>('/audit')))}
          >
            Load audit history
          </Action>
        </Actions>
        {audit?.administration.items.map((row) => (
          <article className="community-record" key={row.id}>
            <h3>{row.action.replaceAll('_', ' ')}</h3>
            <p>
              {row.reason} · {dateLabel(row.createdAt)}
            </p>
          </article>
        ))}
        {audit?.administration.next && (
          <Actions>
            <Action
              disabled={pending}
              onClick={() =>
                void run(async () =>
                  setAudit(await api<Audit>(`/audit?before=${audit.administration.next}`)),
                )
              }
            >
              Next audit records
            </Action>
          </Actions>
        )}
        {audit?.moderation.map((row) => (
          <article className="community-record" key={row.id}>
            <h3>Moderation · {row.action}</h3>
            <p>
              {row.reason} · {dateLabel(row.createdAt)}
            </p>
            {row.action === 'hide' && (
              <Action
                onClick={() => {
                  setMode('restore_content');
                  setReportId(row.reportId);
                  setTarget(null);
                }}
              >
                Review content restoration
              </Action>
            )}
          </article>
        ))}
      </Panel>
    </div>
  );
}
