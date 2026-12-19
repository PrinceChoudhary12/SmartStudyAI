import { useRef, useState, type ReactNode } from 'react';
import type { NavItem } from '../../app/App';
import { BrandMark } from '../ui/BrandMark';
import { WorkspaceIcon } from '../ui/WorkspaceIcon';
import { IconButton } from '../ui/IconButton';
import { ThemeToggle } from '../ui/ThemeToggle';

type AppShellProps = {
  navItems: NavItem[];
  activePage?: string;
  pageLabel: string;
  onNavigate: (pageId: string) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout?: () => void;
  mobileOpen: boolean;
  onMobileOpenChange: (value: boolean) => void;
  userName: string;
  children: ReactNode;
  headerAction?: ReactNode;
};

export function AppShell({
  navItems,
  activePage,
  pageLabel,
  onNavigate,
  theme,
  onToggleTheme,
  onLogout,
  mobileOpen,
  onMobileOpenChange,
  userName,
  children,
  headerAction,
}: AppShellProps) {
  const [compact, setCompact] = useState(
    () => localStorage.getItem('smartstudy-sidebar') === 'compact',
  );
  const sidebar = useRef<HTMLElement>(null);
  const navigationTrigger = useRef<HTMLButtonElement | null>(null);
  const closeNavigation = () => {
    onMobileOpenChange(false);
    navigationTrigger.current?.focus({ preventScroll: true });
  };

  const firstNavigationItem = () => sidebar.current?.querySelector<HTMLButtonElement>('nav button');

  const account = useRef<HTMLDetailsElement>(null);
  const accountButton = useRef<HTMLElement>(null);
  const openAccountPage = (page: string) => {
    if (account.current) account.current.open = false;
    onNavigate(page);
    accountButton.current?.focus();
  };

  return (
    <div className={`app-shell ${theme}${compact ? ' sidebar-compact' : ''}`}>
      <a className="skip-link" href="#workspace-content">
        Skip to content
      </a>
      <aside
        id="workspace-sidebar"
        ref={sidebar}
        className={`sidebar ${mobileOpen ? 'open' : ''}`}
        aria-label="Sidebar navigation"
        onKeyDown={(event) => {
          if (!mobileOpen) return;
          if (event.key === 'Escape') closeNavigation();
          if (event.key === 'Tab' && event.shiftKey && event.target === firstNavigationItem()) {
            event.preventDefault();
            navigationTrigger.current?.focus({ preventScroll: true });
          }
        }}
      >
        <div className="brand-block">
          <BrandMark size={28} />
          <span className="brand-name">Studora</span>
        </div>

        <nav aria-label="Main navigation">
          {(['Learn', 'Organize', 'Practice', 'Progress', 'Community', 'Account'] as const).map(
            (group) => {
              const items = navItems.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <section className="nav-group" key={group} aria-label={group}>
                  <h3>{group}</h3>
                  <ul className="nav-list">
                    {items.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className={`nav-item ${activePage === item.id ? 'active' : ''}`}
                          onClick={() => {
                            onNavigate(item.id);
                            if (mobileOpen) closeNavigation();
                          }}
                          title={compact ? item.label : undefined}
                          aria-current={activePage === item.id ? 'page' : undefined}
                        >
                          <WorkspaceIcon name={item.id} />
                          <span className="nav-label">{item.label}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            },
          )}
        </nav>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={closeNavigation}
        />
      ) : null}

      <div className="workspace">
        <header className="topbar" aria-label="Top navigation">
          <div className="topbar-left">
            <IconButton
              label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              className="mobile-menu-button"
              onClick={(event) => {
                navigationTrigger.current = event.currentTarget;
                if (mobileOpen) closeNavigation();
                else onMobileOpenChange(true);
              }}
              onKeyDown={(event) => {
                if (!mobileOpen) return;
                if (event.key === 'Escape') closeNavigation();
                if (event.key === 'Tab' && !event.shiftKey) {
                  const firstItem = firstNavigationItem();
                  if (firstItem) {
                    event.preventDefault();
                    firstItem.focus({ preventScroll: true });
                  }
                }
              }}
              aria-controls="workspace-sidebar"
              aria-expanded={mobileOpen}
            >
              <WorkspaceIcon name="menu" />
            </IconButton>
            <IconButton
              label="Compact navigation"
              className="desktop-menu-button"
              aria-pressed={compact}
              onClick={() => {
                localStorage.setItem('smartstudy-sidebar', compact ? 'expanded' : 'compact');
                setCompact(!compact);
              }}
            >
              <WorkspaceIcon name="sidebar" />
            </IconButton>
            <h1>{pageLabel}</h1>
          </div>

          <div className="topbar-right">
            {headerAction}
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            <details
              className="account-menu"
              ref={account}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && account.current?.open) {
                  account.current.open = false;
                  accountButton.current?.focus();
                }
              }}
            >
              <summary
                className="user-pill"
                ref={accountButton}
                aria-label={`Account for ${userName}`}
              >
                <span className="account-avatar" aria-hidden="true">
                  <WorkspaceIcon name="profile" />
                </span>
                <span className="account-name" aria-hidden="true">
                  {userName}
                </span>
              </summary>
              <div className="account-menu-panel">
                <button type="button" onClick={() => openAccountPage('profile')}>
                  Profile
                </button>
                <button type="button" onClick={() => openAccountPage('settings')}>
                  Settings
                </button>
                {onLogout ? (
                  <button type="button" onClick={onLogout}>
                    Log out
                  </button>
                ) : null}
              </div>
            </details>
          </div>
        </header>

        <main className="page-content" id="workspace-content" tabIndex={-1}>
          {children}
        </main>

        <nav className="mobile-bottom-nav" aria-label="Quick navigation">
          {(
            [
              ['dashboard', 'Home'],
              ['calendar', 'Calendar'],
              ['study', 'Focus'],
              ['planner', 'Planner'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`mobile-bottom-item ${activePage === id ? 'active' : ''}`}
              onClick={() => onNavigate(id)}
              aria-current={activePage === id ? 'page' : undefined}
            >
              <WorkspaceIcon name={id} />
              <span>{label}</span>
            </button>
          ))}
          <button
            type="button"
            className={`mobile-bottom-item ${mobileOpen ? 'active' : ''}`}
            onClick={() => onMobileOpenChange(!mobileOpen)}
            aria-controls="workspace-sidebar"
            aria-expanded={mobileOpen}
          >
            <WorkspaceIcon name="menu" />
            <span>More</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
