import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { OnboardingLayout } from '../components/layout/OnboardingLayout';
import { AcademicCalendarPage } from '../pages/AcademicCalendarPage';
import {
  AcademicBell,
  AcademicNotificationsPage,
  NotificationSettingsPage,
} from '../pages/AcademicNotifications';
import { PwaNotices } from '../components/layout/PwaControls';
import { AppShell } from '../components/layout/AppShell';
import { LoadingState } from '../components/feedback/LoadingState';
import { LoginPage } from '../pages/LoginPage';
import { RegisterPage } from '../pages/RegisterPage';
import { DashboardPage } from '../pages/DashboardPage';
import { SubjectsPage } from '../pages/SubjectsPage';
import { PlannerPage } from '../pages/PlannerPage';
import { QuizzesPage } from '../pages/QuizzesPage';
import { FlashcardsPage } from '../pages/FlashcardsPage';
import { BrainGymPage } from '../pages/BrainGymPage';
import { MoodPage } from '../pages/MoodPage';
import { SettingsPage } from '../pages/SettingsPage';
import { NotesPage } from '../pages/NotesPage';
import { StudyPage } from '../pages/StudyPage';
import { OnboardingPage } from '../pages/OnboardingPage';
import { clearOnboardingDraft } from '../lib/onboardingDraft';
import { AchievementsPage, GoalsPage, ProgressPage } from '../pages/ProgressPages';
import { ProfilePage } from '../pages/ProfilePage';
import { CommunityPage } from '../pages/community/CommunityPage';
import { NotificationBell } from '../pages/community/Notifications';
import { PublicPage } from '../pages/PublicPage';

const AIStudyAssistantPage = lazy(() =>
  import('../pages/AIStudyAssistantPage').then((module) => ({
    default: module.AIStudyAssistantPage,
  })),
);
const AdminPage = lazy(() => import('../pages/AdminPage'));

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

export type NavItem = {
  id: string;
  label: string;

  path: string;
  group: 'Learn' | 'Organize' | 'Practice' | 'Progress' | 'Community' | 'Account';
};

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
  onboardingComplete: boolean;
};

const navItems: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',

    path: '/',
    group: 'Learn',
  },
  {
    id: 'subjects',
    label: 'Subjects',

    path: '/subjects',
    group: 'Learn',
  },
  {
    id: 'study',
    label: 'Study Timer',

    path: '/study',
    group: 'Learn',
  },
  {
    id: 'assistant',
    label: 'Study Assistant',

    path: '/assistant',
    group: 'Learn',
  },
  { id: 'notes', label: 'Notes', path: '/notes', group: 'Organize' },
  { id: 'calendar', label: 'Calendar', path: '/calendar', group: 'Organize' },
  {
    id: 'planner',
    label: 'Study Planner',

    path: '/planner',
    group: 'Organize',
  },
  {
    id: 'mood',
    label: 'Mood',

    path: '/mood',
    group: 'Organize',
  },
  {
    id: 'quizzes',
    label: 'Quizzes',

    path: '/quizzes',
    group: 'Practice',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',

    path: '/flashcards',
    group: 'Practice',
  },
  {
    id: 'brain-gym',
    label: 'Brain Gym',

    path: '/brain-gym',
    group: 'Practice',
  },
  {
    id: 'progress',
    label: 'Progress',

    path: '/progress',
    group: 'Progress',
  },
  {
    id: 'achievements',
    label: 'Achievements',

    path: '/achievements',
    group: 'Progress',
  },
  {
    id: 'goals',
    label: 'Study goals',

    path: '/goals',
    group: 'Progress',
  },
  {
    id: 'community',
    label: 'Community',

    path: '/community',
    group: 'Community',
  },
  {
    id: 'profile',
    label: 'Profile',

    path: '/profile',
    group: 'Account',
  },
  {
    id: 'settings',
    label: 'Settings',

    path: '/settings',
    group: 'Account',
  },
];

function NotFoundPage() {
  return (
    <div className="page-stack">
      <h2>Page not found</h2>
      <p className="page-description">Check the address or return to your dashboard.</p>
      <Link to="/" className="btn btn-primary">
        Return to dashboard
      </Link>
    </div>
  );
}

type Theme = 'light' | 'dark';

function ProtectedLayout({
  user,
  onLogout,
  onProfileUpdated,
  theme,
  updateTheme,
}: {
  user: AuthUser;
  onLogout: () => void;
  onProfileUpdated: () => Promise<void>;
  theme: Theme;
  updateTheme: (theme: Theme) => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [administrator, setAdministrator] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(`${API_BASE_URL}/admin/access`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then((response) => response.json())
      .then((payload) => setAdministrator(Boolean(payload.data?.administrator)))
      .catch(() => undefined);
    return () => controller.abort();
  }, [user.id]);
  const availableNav: NavItem[] = administrator
    ? [
        ...navItems,
        {
          id: 'admin',
          label: 'Administration',
          path: '/admin',
          group: 'Account',
        },
      ]
    : navItems;
  const [communityRevision, setCommunityRevision] = useState(0);

  const normalizedPath = location.pathname.replace(/\/$/, '') || '/';
  const currentPage = availableNav.find(
    (item) =>
      item.path === normalizedPath ||
      (item.id === 'community' && normalizedPath.startsWith('/community/')) ||
      (item.id === 'profile' && normalizedPath === '/profile/academic'),
  );
  const pageLabel =
    currentPage?.label ?? (normalizedPath === '/profile/academic' ? 'Profile' : 'Workspace');

  return (
    <AppShell
      navItems={availableNav}
      activePage={currentPage?.id}
      onNavigate={(itemId) => {
        const selectedItem = availableNav.find((item) => item.id === itemId);
        if (selectedItem) {
          navigate(selectedItem.path);
        }
        setMobileOpen(false);
      }}
      pageLabel={pageLabel}
      theme={theme}
      onToggleTheme={() => updateTheme(theme === 'light' ? 'dark' : 'light')}
      onLogout={onLogout}
      mobileOpen={mobileOpen}
      onMobileOpenChange={setMobileOpen}
      userName={user.name}
      headerAction={
        <>
          <AcademicBell />
          <NotificationBell revision={communityRevision} />
        </>
      }
    >
      <Routes>
        <Route
          path="/profile/academic"
          element={<OnboardingPage editing userId={user.id} onComplete={onProfileUpdated} />}
        />
        <Route
          path="/"
          element={
            <DashboardPage
              userName={user.name.split(' ')[0] || user.name}
              onNavigate={(pageId) =>
                navigate(navItems.find((item) => item.id === pageId)?.path ?? '/')
              }
            />
          }
        />
        <Route path="/notes" element={<NotesPage />} />
        <Route path="/subjects" element={<SubjectsPage />} />
        <Route
          path="/profile"
          element={<ProfilePage user={user} onProfileUpdated={onProfileUpdated} />}
        />
        <Route path="/study" element={<StudyPage key={user.id} userId={user.id} />} />
        <Route path="/calendar" element={<AcademicCalendarPage key="calendar" />} />
        <Route path="/exams" element={<AcademicCalendarPage key="exams" exams />} />
        <Route path="/notifications" element={<AcademicNotificationsPage />} />
        <Route path="/notifications/settings" element={<NotificationSettingsPage />} />
        <Route path="/planner" element={<PlannerPage />} />
        <Route path="/mood" element={<MoodPage />} />
        <Route path="/quizzes" element={<QuizzesPage />} />
        <Route path="/flashcards" element={<FlashcardsPage />} />
        <Route path="/brain-gym" element={<BrainGymPage onNavigate={() => navigate('/')} />} />
        <Route path="/progress" element={<ProgressPage />} />
        <Route path="/achievements" element={<AchievementsPage />} />
        <Route path="/goals" element={<GoalsPage />} />
        <Route
          path="/community/*"
          element={
            <CommunityPage
              userId={user.id}
              revision={communityRevision}
              refresh={() => setCommunityRevision((value) => value + 1)}
            />
          }
        />
        <Route
          path="/assistant"
          element={
            <Suspense fallback={<LoadingState label="Loading Study Assistant…" />}>
              <AIStudyAssistantPage />
            </Suspense>
          }
        />
        <Route
          path="/admin"
          element={
            administrator ? (
              <Suspense fallback={<LoadingState label="Loading administration…" />}>
                <AdminPage />
              </Suspense>
            ) : (
              <p>Administrator access required.</p>
            )
          }
        />
        <Route
          path="/settings"
          element={<SettingsPage theme={theme} onThemeChange={updateTheme} />}
        />
        <Route path="/404" element={<NotFoundPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </AppShell>
  );
}

function AppRoutes() {
  const navigate = useNavigate();
  const location = useLocation();
  const requested = new URLSearchParams(location.search).get('returnTo');
  const afterLogin =
    requested &&
    /^\/notifications(?:\?(?:reminder=[\w-]{1,100})(?:&action=(?:read|snooze))?)?$/.test(requested)
      ? requested
      : '/';
  const returnQuery = afterLogin === '/' ? '' : `?returnTo=${encodeURIComponent(afterLogin)}`;
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authUnavailable, setAuthUnavailable] = useState(false);

  const [theme, setTheme] = useState<Theme>(() =>
    window.localStorage.getItem('smartstudy-theme') === 'dark' ? 'dark' : 'light',
  );

  const updateTheme = (nextTheme: Theme) => {
    window.localStorage.setItem('smartstudy-theme', nextTheme);
    setTheme(nextTheme);
  };

  const fetchCurrentUser = useCallback(async () => {
    const response = await fetch(`${API_BASE_URL}/auth/me`, { credentials: 'include' });
    if (response.status === 401) {
      setUser(null);
      return null;
    }
    if (!response.ok) throw new Error('Your session could not be verified. Try again.');
    const payload = (await response.json()) as { success?: boolean; data?: AuthUser };
    if (!payload.success || !payload.data) throw new Error('Your session could not be verified.');
    setUser(payload.data);
    return payload.data;
  }, []);

  const confirmAcademicProfile = async () => {
    const confirmed = await fetchCurrentUser();
    if (!confirmed?.onboardingComplete)
      throw new Error('Setup could not be confirmed. Try finishing setup again.');
  };

  const checkInitialSession = useCallback(
    () =>
      fetchCurrentUser()
        .then(() => setAuthUnavailable(false))
        .catch(() => setAuthUnavailable(true))
        .finally(() => setAuthLoading(false)),
    [fetchCurrentUser],
  );

  useEffect(() => {
    void checkInitialSession();
  }, [checkInitialSession]);

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore logout errors so the UI still clears the local session state
    } finally {
      if ('serviceWorker' in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((registration) => registration?.pushManager?.getSubscription())
          .then((subscription) => subscription?.unsubscribe())
          .catch(() => undefined);
      }
      if (user && !user.onboardingComplete) clearOnboardingDraft(user.id);
      setUser(null);
      navigate('/login', { replace: true });
    }
  };

  if (authLoading) {
    return (
      <main className="guest-surface startup-state">
        <LoadingState label="Opening Studora…" />
      </main>
    );
  }

  if (authUnavailable) {
    return (
      <main className="guest-surface startup-state">
        <div className="state-panel error">
          <div role="alert">
            <h1>Session temporarily unavailable</h1>
            <p>Try again to reconnect to your workspace.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              setAuthLoading(true);
              void checkInitialSession();
            }}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  return (
    <Routes>
      <Route path="/welcome" element={<PublicPage />} />
      <Route path="/privacy" element={<PublicPage />} />
      <Route path="/terms" element={<PublicPage />} />
      {!user && <Route path="/" element={<PublicPage />} />}
      <Route
        path="/login"
        element={
          user ? (
            <Navigate to={user.onboardingComplete ? afterLogin : '/setup' + returnQuery} replace />
          ) : (
            <LoginPage
              onAuthenticated={async () => {
                await fetchCurrentUser();
              }}
            />
          )
        }
      />
      <Route
        path="/register"
        element={
          user ? (
            <Navigate to={user.onboardingComplete ? afterLogin : '/setup' + returnQuery} replace />
          ) : (
            <RegisterPage
              onAuthenticated={async () => {
                await fetchCurrentUser();
              }}
            />
          )
        }
      />
      <Route
        path="/setup"
        element={
          !user ? (
            <Navigate to="/login" replace />
          ) : user.onboardingComplete ? (
            <Navigate to={afterLogin} replace />
          ) : (
            <OnboardingLayout
              theme={theme}
              onToggleTheme={() => updateTheme(theme === 'light' ? 'dark' : 'light')}
              onLogout={handleLogout}
            >
              <OnboardingPage key={user.id} userId={user.id} onComplete={confirmAcademicProfile} />
            </OnboardingLayout>
          )
        }
      />
      <Route
        path="/*"
        element={
          user?.onboardingComplete ? (
            <ProtectedLayout
              user={user}
              onLogout={handleLogout}
              onProfileUpdated={confirmAcademicProfile}
              theme={theme}
              updateTheme={updateTheme}
            />
          ) : (
            <Navigate
              to={
                (user ? '/setup' : '/login') +
                (location.pathname === '/notifications'
                  ? `?returnTo=${encodeURIComponent(location.pathname + location.search)}`
                  : '')
              }
              replace
            />
          )
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <PwaNotices />
      <AppRoutes />
    </BrowserRouter>
  );
}
