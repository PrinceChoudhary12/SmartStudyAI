import { InstallApp } from '../components/layout/PwaControls';
import { AccountData } from './AccountData';
import { Button } from '../components/ui/Button';
import { Link } from 'react-router-dom';
import { feedback } from '../lib/feedback';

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
        </div>
      </header>

      <div className="settings-directory">
        <details name="settings">
          <summary>Account and profile</summary>
          <Link to="/profile" className="btn btn-secondary">
            View profile
          </Link>
        </details>
        <details name="settings">
          <summary>Appearance</summary>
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
                  onClick={() => {
                    if (option === theme) return;
                    onThemeChange(option);
                    feedback('success', 'Color theme saved on this device.');
                  }}
                >
                  {option === 'light' ? 'Light' : 'Dark'}
                </Button>
              ))}
            </div>
          </div>
        </details>
        <details name="settings">
          <summary>Academic preferences</summary>
          <Link to="/profile/academic" className="btn btn-secondary">
            Edit study profile
          </Link>
        </details>
        <details name="settings">
          <summary>Notifications and reminders</summary>
          <Link to="/notifications/settings" className="btn btn-secondary">
            Notification settings
          </Link>
        </details>
        <details name="settings">
          <summary>Privacy and security</summary>
          <AccountData />
          <Link to="/community/privacy" className="btn btn-secondary">
            Open community privacy
          </Link>
        </details>
        <details name="settings">
          <summary>Advanced settings</summary>
          <InstallApp />
          <p className="settings-note">Use Log out in the account menu to end your session.</p>
        </details>
      </div>
    </div>
  );
}
