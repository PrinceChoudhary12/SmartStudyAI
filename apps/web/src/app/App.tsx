import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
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
  description: string;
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
    description: 'Your study overview',
    path: '/',
    group: 'Learn',
  },
  {
    id: 'subjects',
    label: 'Subjects',
    description: 'Course structure and focus areas',
    path: '/subjects',
    group: 'Learn',
  },
  {
    id: 'study',
    label: 'Study Timer',
    description: 'Pomodoro and focus sessions',
    path: '/study',
    group: 'Learn',
  },
  {
    id: 'assistant',
    label: 'Study Assistant',
    description: 'Contextual study help',
    path: '/assistant',
    group: 'Learn',
  },
  {
    id: 'planner',
    label: 'Study Planner',
    description: 'Organize sessions and timelines',
    path: '/planner',
    group: 'Organize',
  },
  {
    id: 'mood',
    label: 'Mood',
    description: 'Check-ins and motivation',
    path: '/mood',
    group: 'Organize',
  },
  {
    id: 'quizzes',
    label: 'Quizzes',
    description: 'Practice and assessments',
    path: '/quizzes',
    group: 'Practice',
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    description: 'Spaced repetition review',
    path: '/flashcards',
    group: 'Practice',
  },
  {
    id: 'brain-gym',
    label: 'Brain Gym',
    description: 'Warm-up exercises and focus drills',
    path: '/brain-gym',
    group: 'Practice',
  },
  {
    id: 'progress',
    label: 'Progress',
    description: 'Study and practice analytics',
    path: '/progress',
    group: 'Progress',
  },
  {
    id: 'achievements',
    label: 'Achievements',
    description: 'Milestones and badges',
    path: '/achievements',
    group: 'Progress',
  },
  {
    id: 'goals',
    label: 'Study goals',
    description: 'Daily and weekly targets',
    path: '/goals',
    group: 'Progress',
  },
  {
    id: 'community',
    label: 'Community',
    description: 'Friends, groups and study challenges',
    path: '/community',
    group: 'Community',
  },
  {
    id: 'profile',
    label: 'Profile',
    description: 'Course and personal details',
    path: '/profile',
    group: 'Account',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Display and UI preferences',
    path: '/settings',
    group: 'Account',
  },
];

function NotFoundPage() {
  return (
    <div className="page-stack">
      <h2>Page not found</h2>
      <p className="page-description">
        The page you requested is not part of the current SmartStudy AI v2.0.0 UI foundation.
      </p>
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
          description: 'Operational controls',
          path: '/admin',
          group: 'Account',
        },
      ]
    : navItems;
  const [communityRevision, setCommunityRevision] = useState(0);

  const currentPage = useMemo(() => {
    const normalizedPath = location.pathname === '/' ? '/' : location.pathname.replace(/\/$/, '');
    return (
      navItems.find(
        (item) =>
          item.path === normalizedPath ||
          (item.id === 'community' && normalizedPath.startsWith('/community/')),
      ) ?? navItems[0]
    );
  }, [location.pathname]);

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
      activePage={currentPage.id}
      onNavigate={(itemId) => {
        const selectedItem = availableNav.find((item) => item.id === itemId);
        if (selectedItem) {
          navigate(selectedItem.path);
        }
        setMobileOpen(false);
      }}
      currentPage={currentPage}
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
      <AppShell
        navItems={navItems}
        activePage="dashboard"
        currentPage={navItems[0]}
        onNavigate={() => undefined}
        theme="light"
        onToggleTheme={() => undefined}
        mobileOpen={false}
        onMobileOpenChange={() => undefined}
        userName="Student"
      >
        <LoadingState label="Checking authentication..." />
      </AppShell>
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
