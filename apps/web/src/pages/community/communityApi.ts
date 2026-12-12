import { useEffect, useState } from 'react';

const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

export async function community<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${base}/community${path}`, {
    method,
    credentials: 'include',
    signal,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const result = (await response.json()) as { success?: boolean; message?: string; data: T };
  if (!response.ok || !result.success)
    throw new Error(result.message || 'Community request failed.');
  return result.data;
}

export type Person = {
  userId: string;
  username: string;
  displayName: string;
  bio: string;
  interests: string;
};
export type Page<T> = { items: T[]; next: string | null };
export type Preferences = {
  username: string;
  displayName: string;
  bio: string;
  interests: string;
  discoverable: boolean;
  friendRequests: boolean;
  directMessages: boolean;
  groupInvitations: boolean;
  challengeInvitations: boolean;
  leaderboard: boolean;
  shareCourse: boolean;
  shareInstitution: boolean;
  notifications: boolean;
};
export type Status = { enabled: boolean; moderator: boolean; profile: Preferences | null };
export type Notification = {
  id: string;
  kind: string;
  targetId: string;
  createdAt: string;
  readAt: string | null;
};
export type Inbox = Page<Notification> & { unread: number };

export function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'Community request failed.';
}

export function useCommunity<T>(
  path: string | null,
  revision = 0,
  interval = 0,
): { data?: T; error?: string } {
  const [result, setResult] = useState<{ path: string; data?: T; error?: string }>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let delay = interval;
    const load = async () => {
      if (controller) return;
      controller = new AbortController();
      const request = controller;
      try {
        const data = await community<T>(path, 'GET', undefined, request.signal);
        if (active) setResult({ path, data });
        delay = interval;
      } catch (error) {
        if (active && !request.signal.aborted)
          setResult((previous) => ({
            path,
            data: previous?.path === path ? previous.data : undefined,
            error: errorText(error),
          }));
        delay = Math.min(Math.max(interval, delay * 2), 60000);
      } finally {
        controller = undefined;
        if (active && interval && !document.hidden)
          timer = setTimeout(() => {
            void load();
          }, delay);
      }
    };
    const visibility = () => {
      clearTimeout(timer);
      if (document.hidden) controller?.abort();
      else void load();
    };
    void load();
    if (interval) document.addEventListener('visibilitychange', visibility);
    return () => {
      active = false;
      controller?.abort();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [path, revision, interval]);
  return result?.path === path ? result : {};
}

export function useAction(refresh: () => void) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const run = async <T>(work: () => Promise<T>) => {
    setPending(true);
    setError('');
    try {
      const result = await work();
      refresh();
      return result;
    } catch (problem) {
      setError(errorText(problem));
      return undefined;
    } finally {
      setPending(false);
    }
  };
  return { error, pending, run };
}

export function dateLabel(value: string) {
  return new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
}
