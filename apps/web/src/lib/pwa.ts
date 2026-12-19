import { useSyncExternalStore } from 'react';

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const standalone = window.matchMedia('(display-mode: standalone)');
const appleStandalone = () =>
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

function storageInstalled() {
  try {
    return localStorage.getItem('smartstudy-pwa-installed') === 'yes';
  } catch {
    return false;
  }
}

let state = {
  installed: standalone.matches || appleStandalone() || storageInstalled(),
  prompt: null as InstallPrompt | null,
  waiting: null as ServiceWorker | null,
  online: navigator.onLine,
};
const listeners = new Set<() => void>();
const snapshot = () => state;
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function update(partial: Partial<typeof state>) {
  state = { ...state, ...partial };
  listeners.forEach((listener) => listener());
}

export function usePwa() {
  return useSyncExternalStore(subscribe, snapshot);
}

function markInstalled() {
  try {
    localStorage.setItem('smartstudy-pwa-installed', 'yes');
  } catch {
    // Installation remains available when browser storage is restricted.
  }
  update({ installed: true, prompt: null });
}

export function startPwa() {
  window.addEventListener('online', () => update({ online: true }));
  window.addEventListener('offline', () => update({ online: false }));
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    // A fresh browser prompt is stronger evidence than a prior installation marker.
    update({ prompt: event as InstallPrompt, installed: standalone.matches || appleStandalone() });
  });
  window.addEventListener('appinstalled', markInstalled);
  standalone.addEventListener('change', () =>
    update({ installed: standalone.matches || appleStandalone() || storageInstalled() }),
  );
  window.addEventListener('storage', (event) => {
    if (event.key === 'smartstudy-pwa-installed') {
      update({ installed: standalone.matches || appleStandalone() || storageInstalled() });
    }
  });

  void navigator.serviceWorker
    .register('/sw.js', { updateViaCache: 'none' })
    .then((registration) => {
      const announce = () => update({ waiting: registration.waiting });
      announce();
      registration.addEventListener('updatefound', () => {
        const worker = registration.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) announce();
        });
      });
      navigator.serviceWorker.addEventListener('controllerchange', announce);
      window.addEventListener('online', () => void registration.update().catch(() => undefined));
      window.addEventListener('focus', () => void registration.update().catch(() => undefined));
    })
    .catch(() => {
      // Registration failure must leave the regular website fully usable.
    });
}

export async function promptInstall(prompt: InstallPrompt) {
  update({ prompt: null });
  await prompt.prompt();
  if ((await prompt.userChoice).outcome === 'accepted') markInstalled();
}
