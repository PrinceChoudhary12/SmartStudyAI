import type { ReactNode } from 'react';
import { BrandMark } from '../ui/BrandMark';
import { ThemeToggle } from '../ui/ThemeToggle';

export function OnboardingLayout({
  theme,
  onToggleTheme,
  onLogout,
  children,
}: {
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onLogout: () => void;
  children: ReactNode;
}) {
  return (
    <div className={`guest-surface onboarding-layout ${theme}`}>
      <header className="public-study-nav onboarding-header">
        <div className="public-study-wordmark">
          <BrandMark size={28} />
          <span>Studora</span>
        </div>
        <div className="onboarding-header-actions">
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <button type="button" className="btn btn-secondary" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>
      <main>{children}</main>
    </div>
  );
}
