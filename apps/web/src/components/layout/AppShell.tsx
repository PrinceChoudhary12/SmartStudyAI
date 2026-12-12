import { useRef, type ReactNode } from 'react';
import type { NavItem } from '../../app/App';
import { IconButton } from '../ui/IconButton';
import { ThemeToggle } from '../ui/ThemeToggle';

type AppShellProps = {
  navItems: NavItem[];
  activePage: string;
  currentPage: NavItem;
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
  currentPage,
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
    <div className={`app-shell ${theme}`}>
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
          <div className="brand-mark">S</div>
          <div>
            <p className="brand-kicker">Learning platform</p>
            <h2>SmartStudy AI</h2>
          </div>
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
                          aria-current={activePage === item.id ? 'page' : undefined}
                        >
                          <span className={`nav-glyph nav-glyph-${item.id}`} aria-hidden="true" />
                          <span>
                            <strong>{item.label}</strong>
                            <small>{item.description}</small>
                          </span>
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
              ☰
            </IconButton>
            <div>
              <p className="eyebrow">{currentPage.label}</p>
              <h1>SmartStudy AI</h1>
            </div>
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
                {userName}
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

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
