import type { ReactNode } from 'react';
import type { Person } from './communityApi';

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel community-panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Feedback({ error, loading }: { error?: string; loading?: boolean }) {
  return (
    <>
      {error && (
        <p role="alert" className="community-error">
          {error}
        </p>
      )}
      {loading && <p role="status">Loading…</p>}
    </>
  );
}
export function PersonLabel({ person }: { person: Person }) {
  return (
    <div className="community-person">
      <strong>{person.displayName}</strong>
      <span>@{person.username}</span>
    </div>
  );
}
export function Actions({ children }: { children: ReactNode }) {
  return <div className="community-actions">{children}</div>;
}
export function Action({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type={onClick ? 'button' : 'submit'}
      className="btn btn-secondary"
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function Pager({
  next,
  move,
  current,
}: {
  next: string | number | null | undefined;
  move: (value: string | null) => void;
  current: string | null;
}) {
  return (
    <Actions>
      {current && <Action onClick={() => move(null)}>First page</Action>}
      {next != null && <Action onClick={() => move(String(next))}>Next page</Action>}
    </Actions>
  );
}
