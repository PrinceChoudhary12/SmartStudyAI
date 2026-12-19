import { InstallApp } from '../components/layout/PwaControls';
import { GuestHeader } from '../components/layout/GuestHeader';
import { Link, useLocation } from 'react-router-dom';

const features = [
  ['Plan your studies', 'Organize subjects, write notes, and track focused study sessions.'],
  ['Practice and review', 'Build quizzes and flashcards, then track your progress over time.'],
  [
    'Work through difficult topics',
    'When AI inference is enabled, ask for explanations or review drafts before saving them.',
  ],
];

export function PublicPage() {
  const { pathname } = useLocation();
  const guidance = pathname === '/privacy' || pathname === '/terms';
  return (
    <main className="guest-surface">
      <GuestHeader showSignIn />
      <div className="public-study page-stack">
        {guidance ? (
          <section className="public-policy">
            <h1>{pathname === '/privacy' ? 'Privacy information' : 'Use of SmartStudy AI'}</h1>
            {pathname === '/privacy' ? (
              <>
                <p>
                  Study records, mood entries and assistant chats are private to your account.
                  Academic and study context can be included in an AI request when you select it.
                </p>
                <p>
                  Community discovery is opt-in and available only to approved adults when the
                  operator enables it. Moderators may review reported content.
                </p>
              </>
            ) : (
              <>
                <p>
                  Use the workspace for study and share only material you are authorized to share.
                  AI-generated answers and drafts can contain mistakes, so check them before relying
                  on them.
                </p>
                <p>
                  Community access requires operator approval. Harassment, impersonation and spam
                  can lead to moderation actions or loss of community access.
                </p>
              </>
            )}
            <p>Full launch notices and support details are pending operator review.</p>
          </section>
        ) : (
          <>
            <section className="public-study-hero">
              <h1>Make time for better study.</h1>
              <p>
                Plan your work, practice what you learn, and see your progress in one study
                workspace.
              </p>
              <div className="community-actions">
                <Link to="/register" className="btn btn-primary">
                  Create a study account
                </Link>
                <InstallApp />
              </div>
            </section>
            <section aria-label="Study tools" className="public-study-features">
              {features.map(([title, description]) => (
                <article key={title}>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </article>
              ))}
            </section>
          </>
        )}
        <footer className="community-actions">
          <Link to="/privacy">Privacy information</Link>
          <Link to="/terms">Terms of use</Link>
        </footer>
      </div>
    </main>
  );
}
