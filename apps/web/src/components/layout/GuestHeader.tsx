import { Link } from 'react-router-dom';
import { WorkspaceIcon } from '../ui/WorkspaceIcon';

export function GuestHeader({ showSignIn = false }: { showSignIn?: boolean }) {
  return (
    <header className="public-study-nav">
      <Link to="/welcome" className="public-study-wordmark">
        <span className="brand-mark">
          <WorkspaceIcon name="subjects" />
        </span>
        SmartStudy AI
      </Link>
      {showSignIn && (
        <Link to="/login" className="btn btn-secondary">
          Sign in
        </Link>
      )}
    </header>
  );
}
