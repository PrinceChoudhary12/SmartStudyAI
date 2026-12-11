import type { ReactNode } from 'react';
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
}: AppShellProps) {
  return (
    <div className={`app-shell ${theme}`}>
      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`} aria-label="Sidebar navigation">
        <div className="brand-block">
          <div className="brand-mark">S</div>
          <div>
            <p className="brand-kicker">Learning platform</p>
            <h2>SmartStudy AI</h2>
          </div>
        </div>

        <nav aria-label="Main navigation">
          {(['Learn', 'Organize', 'Practice', 'Account'] as const).map((group) => {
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
                        onClick={() => onNavigate(item.id)}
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
          })}
        </nav>
      </aside>

      {mobileOpen ? (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => onMobileOpenChange(false)}
        />
      ) : null}

      <div className="workspace">
        <header className="topbar" aria-label="Top navigation">
          <div className="topbar-left">
            <IconButton
              label={mobileOpen ? 'Close navigation' : 'Open navigation'}
              className="mobile-menu-button"
              onClick={() => onMobileOpenChange(!mobileOpen)}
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
            <span className="welcome-text">Welcome back, {userName}</span>
            <ThemeToggle theme={theme} onToggle={onToggleTheme} />
            {onLogout ? (
              <button type="button" className="btn btn-secondary" onClick={onLogout}>
                Log out
              </button>
            ) : null}
            <div className="user-pill" aria-label="Current user">
              {userName}
            </div>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>
    </div>
  );
}
