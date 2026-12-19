import { Link } from 'react-router-dom';
import { BrandMark } from '../ui/BrandMark';

export function GuestHeader({ showSignIn = false }: { showSignIn?: boolean }) {
  return (
    <header className="public-study-nav">
      <Link to="/welcome" className="public-study-wordmark">
        <BrandMark size={28} />
        <span>Studora</span>
      </Link>
      {showSignIn && (
        <div className="community-actions">
          <Link to="/login" className="btn btn-secondary">
            Sign in
          </Link>
        </div>
      )}
    </header>
  );
}
