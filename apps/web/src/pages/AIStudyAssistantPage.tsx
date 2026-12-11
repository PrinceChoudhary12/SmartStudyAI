import { Link } from 'react-router-dom';

export function AIStudyAssistantPage() {
  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Study support</p>
          <h2>AI Study Assistant</h2>
          <p>Subject-aware explanations and study guidance.</p>
        </div>
      </header>
      <section className="assistant-setup" aria-labelledby="assistant-setup-title">
        <div className="assistant-symbol" aria-hidden="true">
          ✳
        </div>
        <div>
          <p className="eyebrow">Not connected</p>
          <h3 id="assistant-setup-title">An AI provider is not configured</h3>
          <p>
            This environment has no server-side AI provider configured. No responses are simulated
            or stored, and no API key is requested in the browser.
          </p>
          <p>
            When a provider is configured, study context can be selected from your subjects and sent
            through a protected server endpoint.
          </p>
          <Link className="btn btn-secondary" to="/subjects">
            Browse subjects
          </Link>
        </div>
      </section>
    </div>
  );
}
