import { Link, useLocation } from 'react-router-dom';
import { GuestHeader } from '../components/layout/GuestHeader';
import { InstallApp } from '../components/layout/PwaControls';

const pillars = [
  [
    'Academic calendar & exams',
    'Track exams, assignments, practicals, and viva dates in one place with syllabus topics and scheduled revision.',
  ],
  [
    'Focused study & notes',
    'Organize subjects, write structured notes, and log timed focus sessions without clutter or distractions.',
  ],
  [
    'Active recall practice',
    'Review flashcards, take subject quizzes, and run short cognitive warm-ups between study blocks.',
  ],
  [
    'Private progress & reminders',
    'Set daily study goals, configure quiet hours in your time zone, and receive private lock-screen reminders.',
  ],
];

const steps = [
  [
    '01',
    'Set up your academic profile',
    'Choose your degree, school system, or exam track and add the subjects you are studying.',
  ],
  [
    '02',
    'Plan exams and study blocks',
    'Add upcoming deadlines, generate a topic-by-topic revision plan, and schedule quiet-hour-aware reminders.',
  ],
  [
    '03',
    'Study and track consistency',
    'Run focus sessions, review flashcards, and see steady progress across your week.',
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
            <h1>{pathname === '/privacy' ? 'Privacy information' : 'Use of Studora'}</h1>
            {pathname === '/privacy' ? (
              <>
                <p>
                  Study records, mood entries, academic events, and assistant chats are private to
                  your account. Academic and study context can be included in an assistant request
                  only when you explicitly select it.
                </p>
                <p>
                  Push notifications send only an opaque reminder reference and display generic
                  lock-screen text so exam names and notes remain private.
                </p>
              </>
            ) : (
              <>
                <p>
                  Use the workspace for your studies and share only material you are authorized to
                  share. Assistant answers and drafts can contain mistakes, so verify them before
                  relying on them.
                </p>
                <p>Community features remain disabled unless explicitly enabled by the operator.</p>
              </>
            )}
            <p>Full launch notices and support details are maintained by the operator.</p>
          </section>
        ) : (
          <>
            <section className="public-study-hero">
              <div>
                <span className="public-hero-eyebrow">Academic productivity workspace</span>
                <h1>Study smarter. Achieve more.</h1>
                <p>
                  Organize your subjects, plan exams and revision, run focused sessions, and stay
                  ahead of deadlines in one calm, private workspace.
                </p>
                <div className="community-actions">
                  <Link to="/register" className="btn btn-primary">
                    Create a free account
                  </Link>
                  <InstallApp />
                </div>
              </div>

              <aside className="public-hero-preview" aria-label="Workspace preview">
                <div className="public-preview-header">
                  <span>Today’s study plan</span>
                  <span className="public-preview-tag">In sync</span>
                </div>
                <ul className="public-preview-list">
                  <li>
                    <span>Algorithms · Graph traversal notes</span>
                    <small>45 min</small>
                  </li>
                  <li>
                    <span>Operating Systems · Exam revision</span>
                    <small>In 3 days</small>
                  </li>
                  <li>
                    <span>Computer Networks · Flashcard deck</span>
                    <small>18 cards</small>
                  </li>
                </ul>
              </aside>
            </section>

            <section aria-label="Core capabilities" className="public-study-features">
              {pillars.map(([title, description]) => (
                <article key={title}>
                  <h2>{title}</h2>
                  <p>{description}</p>
                </article>
              ))}
            </section>

            <section aria-label="How Studora works" className="public-workflow">
              {steps.map(([num, title, body]) => (
                <div key={num} className="public-workflow-step">
                  <span>{num}</span>
                  <h3>{title}</h3>
                  <p>{body}</p>
                </div>
              ))}
            </section>
          </>
        )}
        <footer className="community-actions">
          <Link to="/privacy">Privacy information</Link>
          <Link to="/terms">Terms of use</Link>
          <Link to="/login">Sign in</Link>
        </footer>
      </div>
    </main>
  );
}
