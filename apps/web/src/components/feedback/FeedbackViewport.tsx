import { dismissFeedback, useFeedbackNotices } from '../../lib/feedback';

export function FeedbackViewport() {
  const notices = useFeedbackNotices();
  const message = notices.filter(({ kind }) => kind !== 'error').at(-1)?.text;
  const error = notices.filter(({ kind }) => kind === 'error').at(-1)?.text;
  return (
    <aside className="feedback-viewport" aria-label="Action feedback">
      <div
        className="feedback-announcement"
        role={message ? 'status' : undefined}
        aria-live="polite"
        aria-atomic="true"
      >
        {message}
      </div>
      <div className="feedback-announcement" aria-live="assertive" aria-atomic="true">
        {error}
      </div>
      {notices.map(({ id, kind, text, action }) => (
        <div key={id} className="feedback-toast" data-kind={kind}>
          <span>{text}</span>
          {action && (
            <button
              type="button"
              onClick={() => {
                dismissFeedback(id);
                action.run();
              }}
            >
              {action.label}
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => dismissFeedback(id)}
          >
            ×
          </button>
        </div>
      ))}
    </aside>
  );
}
