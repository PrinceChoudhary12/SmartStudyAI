import { useId, useState } from 'react';
import { promptInstall, usePwa } from '../../lib/pwa';

export function InstallApp() {
  const { installed, prompt } = usePwa();
  const [manualOpen, setManualOpen] = useState(false);
  const instructionsId = useId();

  if (installed || !import.meta.env.PROD) return null;

  const appleMobile =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

  return (
    <div className="pwa-install">
      <button
        type="button"
        className="btn btn-secondary"
        aria-expanded={prompt ? undefined : manualOpen}
        aria-controls={manualOpen ? instructionsId : undefined}
        onClick={() => {
          if (prompt) void promptInstall(prompt).catch(() => setManualOpen(true));
          else setManualOpen((previous) => !previous);
        }}
      >
        Install app
      </button>
      {manualOpen && (
        <p id={instructionsId} className="pwa-install-instructions">
          {appleMobile
            ? 'In Safari, open Share and choose Add to Home Screen. If asked, enable Open as Web App, then tap Add.'
            : 'Open the Chrome menu and look for Install SmartStudy AI or Add to Home screen. On desktop Safari, use File → Add to Dock.'}
        </p>
      )}
    </div>
  );
}

export function PwaNotices() {
  const { online, waiting } = usePwa();
  const [updating, setUpdating] = useState(false);

  if (!online) {
    return (
      <p role="status" className="pwa-notice">
        You’re offline. Signing in, saving study activity, and using the Study Assistant require
        internet access.
      </p>
    );
  }

  if (!waiting) return null;
  return (
    <div className="pwa-notice pwa-update">
      <p role="status">An app update is ready. Save your work before reloading.</p>
      <button
        type="button"
        className="btn btn-secondary"
        disabled={updating}
        onClick={() => {
          setUpdating(true);
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => window.location.reload(),
            { once: true },
          );
          waiting.postMessage('ACTIVATE_UPDATE');
        }}
      >
        {updating ? 'Updating…' : 'Reload to update'}
      </button>
    </div>
  );
}
