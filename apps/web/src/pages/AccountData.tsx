import { useState } from 'react';
import { feedback } from '../lib/feedback';
const base = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

export function AccountData() {
  const [mode, setMode] = useState<'export' | 'delete'>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  return (
    <section className="settings-section" aria-labelledby="account-data-title">
      <h3 id="account-data-title">Private account data</h3>
      <p>
        Download your private study data. Shared community content and moderation evidence require
        operator assistance.
      </p>
      {!mode && (
        <div className="community-actions">
          <button className="btn btn-secondary" type="button" onClick={() => setMode('export')}>
            Export private data
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => setMode('delete')}>
            Review account deletion
          </button>
        </div>
      )}
      {mode && (
        <form
          className="community-form"
          onSubmit={(event) => {
            event.preventDefault();
            const form = event.currentTarget;
            const values = new FormData(form);
            setError('');
            setPending(true);
            void (async () => {
              try {
                const response = await fetch(`${base}/privacy/${mode}`, {
                  method: 'POST',
                  credentials: 'include',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    password: values.get('password'),
                    ...(mode === 'delete' && { confirmation: values.get('confirmation') }),
                  }),
                });
                form.reset();
                if (!response.ok)
                  throw new Error((await response.json()).message ?? 'Account request failed.');
                if (mode === 'delete') {
                  window.location.assign('/welcome');
                  return;
                }
                const url = URL.createObjectURL(await response.blob());
                const link = document.createElement('a');
                link.href = url;
                link.download = 'smartstudy-private-data.json';
                link.click();
                window.setTimeout(() => URL.revokeObjectURL(url), 1000);
                setMode(undefined);
                feedback('success', 'Private data export is ready. Your download has started.');
              } catch (failure) {
                setError(failure instanceof Error ? failure.message : 'Account request failed.');
              } finally {
                setPending(false);
              }
            })();
          }}
        >
          {mode === 'delete' && (
            <>
              <p>
                Your account and private study records will be permanently removed from the active
                database. Existing backups expire under the operator’s retention policy.
              </p>
              <label>
                Type DELETE MY ACCOUNT
                <input name="confirmation" required pattern="DELETE MY ACCOUNT" />
              </label>
            </>
          )}
          <label>
            Confirm your password
            <input name="password" type="password" required autoComplete="current-password" />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="community-actions">
            <button type="submit" className="btn btn-primary" disabled={pending}>
              {mode === 'delete' ? 'Permanently delete my account' : 'Download private data'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={pending}
              onClick={() => {
                setMode(undefined);
                feedback('success', 'Private data export is ready. Your download has started.');
                setError('');
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
