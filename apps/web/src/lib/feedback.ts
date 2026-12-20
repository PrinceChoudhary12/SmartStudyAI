import { useSyncExternalStore } from 'react';

export type FeedbackKind = 'success' | 'error' | 'warning' | 'info' | 'pending';
type Notice = {
  id: number;
  kind: FeedbackKind;
  text: string;
  action?: { label: string; run: () => void };
};
let sequence = 0;
let notices: Notice[] = [];
const timers = new Map<number, ReturnType<typeof setTimeout>>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export function dismissFeedback(id: number) {
  const timer = timers.get(id);
  if (timer) clearTimeout(timer);
  timers.delete(id);
  notices = notices.filter((notice) => notice.id !== id);
  notify();
}

export function feedback(kind: FeedbackKind, text: string, action?: Notice['action']) {
  if (notices.some((notice) => notice.kind === kind && notice.text === text)) return;
  if (notices.length >= 3) dismissFeedback(notices[0].id);
  const id = ++sequence;
  notices = [...notices, { id, kind, text, action }];
  if (!action && (kind === 'success' || kind === 'info')) {
    timers.set(
      id,
      setTimeout(() => dismissFeedback(id), 6500),
    );
  }
  notify();
  return id;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
const snapshot = () => notices;
export const useFeedbackNotices = () => useSyncExternalStore(subscribe, snapshot);
