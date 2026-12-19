import { InstallApp } from '../components/layout/PwaControls';
import { AccountData } from './AccountData';
import { Button } from '../components/ui/Button';
import { Link } from 'react-router-dom';

type SettingsPageProps = {
  theme: 'light' | 'dark';
  onThemeChange: (nextTheme: 'light' | 'dark') => void;
};

export function SettingsPage({ theme, onThemeChange }: SettingsPageProps) {
  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Account</p>
          <h2>Settings</h2>
          <p>Appearance and study preferences.</p>
        </div>
      </header>

      <section className="settings-section" aria-labelledby="appearance-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Display</p>
            <h3 id="appearance-title">Appearance</h3>
          </div>
        </div>
        <div className="settings-row">
          <div>
            <strong>Color theme</strong>
            <p>Your choice is saved on this device.</p>
          </div>
          <div className="settings-theme-control" role="group" aria-label="Color theme">
            {(['light', 'dark'] as const).map((option) => (
              <Button
                key={option}
                type="button"
                variant={theme === option ? 'primary' : 'secondary'}
                aria-pressed={theme === option}
                onClick={() => onThemeChange(option)}
              >
                {option === 'light' ? 'Light' : 'Dark'}
              </Button>
            ))}
          </div>
        </div>
        <InstallApp />
      </section>

      <section className="settings-section" aria-labelledby="study-preferences-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Personalization</p>
            <h3 id="study-preferences-title">Study profile</h3>
          </div>
        </div>
        <div className="settings-row">
          <div>
            <strong>Course and subjects</strong>
            <p>Update your education details and selected subjects.</p>
          </div>
          <Link to="/profile/academic" className="btn btn-secondary">
            Edit study profile
          </Link>
        </div>
        <div className="settings-row">
          <div>
            <strong>Account details</strong>
            <p>Review your profile and sign-in email.</p>
          </div>
          <Link to="/profile" className="btn btn-secondary">
            View profile
          </Link>
        </div>
      </section>

      <section className="settings-section" aria-labelledby="community-privacy-title">
        <div className="settings-row">
          <div>
            <h3 id="community-privacy-title">Community privacy</h3>
            <p>Manage your public profile, communication preferences and opt-ins.</p>
          </div>
          <Link to="/community/privacy" className="btn btn-secondary">
            Open community privacy
          </Link>
        </div>
      </section>

      <section className="settings-section">
        <h3>Academic notifications</h3>
        <Link to="/notifications/settings" className="btn btn-secondary">
          Notification settings
        </Link>
      </section>
      <AccountData />
      <section className="settings-section" aria-labelledby="security-title">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Security</p>
            <h3 id="security-title">Session</h3>
          </div>
        </div>
        <p className="settings-note">
          Your session is managed with an HTTP-only cookie. Use Log out in the top bar to end this
          session.
        </p>
      </section>
    </div>
  );
}
