import { lazy, Suspense, useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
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
import { StudyPage } from '../pages/StudyPage';
import { OnboardingPage } from '../pages/OnboardingPage';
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

function ProtectedLayout({
  user,
  onLogout,
  onProfileUpdated,
}: {
  user: AuthUser;
  onLogout: () => void;
  onProfileUpdated: () => Promise<void>;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const [theme, setTheme] = useState<'light' | 'dark'>(() =>
    window.localStorage.getItem('smartstudy-theme') === 'dark' ? 'dark' : 'light',
  );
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
      (item.id === 'community' && normalizedPath.startsWith('/community/')),
  );
  const pageLabel =
    currentPage?.label ?? (normalizedPath === '/setup' ? 'Academic setup' : 'Workspace');

  const updateTheme = (nextTheme: 'light' | 'dark') => {
    window.localStorage.setItem('smartstudy-theme', nextTheme);
    setTheme(nextTheme);
  };

  if (!user.onboardingComplete && location.pathname !== '/setup') {
    return <Navigate to="/setup" replace />;
  }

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
        user.onboardingComplete ? <NotificationBell revision={communityRevision} /> : null
      }
    >
      <Routes>
        <Route
          path="/setup"
          element={<OnboardingPage onLogout={onLogout} onComplete={onProfileUpdated} />}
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
        <Route path="/subjects" element={<SubjectsPage />} />
        <Route
          path="/profile"
          element={<ProfilePage user={user} onProfileUpdated={onProfileUpdated} />}
        />
        <Route path="/study" element={<StudyPage />} />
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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const fetchCurrentUser = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/me`, {
        credentials: 'include',
      });

      if (!response.ok) {
        setUser(null);
        return;
      }

      const payload = (await response.json()) as {
        success?: boolean;
        data?: AuthUser;
      };

      setUser(payload.success && payload.data ? payload.data : null);
      return payload.success && payload.data ? payload.data : null;
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  };

  useEffect(() => {
    void fetchCurrentUser();
  }, []);

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore logout errors so the UI still clears the local session state
    } finally {
      setUser(null);
      navigate('/login');
    }
  };

  if (authLoading) {
    return (
      <main className="guest-surface startup-state">
        <LoadingState label="Opening SmartStudy AI…" />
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
            <Navigate to={user.onboardingComplete ? '/' : '/setup'} replace />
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
            <Navigate to={user.onboardingComplete ? '/' : '/setup'} replace />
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
        path="/*"
        element={
          user ? (
            <ProtectedLayout
              user={user}
              onLogout={handleLogout}
              onProfileUpdated={async () => {
                await fetchCurrentUser();
              }}
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />
    </Routes>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
