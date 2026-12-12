import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../components/ui/Button';
import { GuestHeader } from '../components/layout/GuestHeader';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type RegisterPayload = {
  name: string;
  email: string;
  password: string;
};

type RegisterPageProps = {
  onAuthenticated: () => Promise<void>;
};

export function RegisterPage({ onAuthenticated }: RegisterPageProps) {
  const [formValues, setFormValues] = useState<RegisterPayload>({
    name: '',
    email: '',
    password: '',
  });
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const response = await fetch(`${API_BASE_URL}/auth/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify(formValues),
      });

      const payload = (await response.json()) as {
        success?: boolean;
        message?: string;
      };

      if (!response.ok || !payload.success) {
        throw new Error(payload.message ?? 'Unable to create your account.');
      }

      await onAuthenticated();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Unable to register right now. Please try again.',
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="guest-surface auth-page">
      <GuestHeader />
      <div className="auth-content">
        <section className="auth-panel" aria-labelledby="auth-title">
          <h1 id="auth-title">Create your account</h1>
          <p className="page-description">
            Start building your study routine with a secure SmartStudy AI account.
          </p>

          <form onSubmit={handleSubmit} className="auth-form">
            <label>
              <span>Full name</span>
              <input
                type="text"
                autoComplete="name"
                value={formValues.name}
                onChange={(event) =>
                  setFormValues((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="Alex Student"
                required
              />
            </label>

            <label>
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                value={formValues.email}
                onChange={(event) =>
                  setFormValues((current) => ({ ...current, email: event.target.value }))
                }
                placeholder="student@example.com"
                required
              />
            </label>

            <label>
              <span>Password</span>
              <input
                type="password"
                autoComplete="new-password"
                value={formValues.password}
                onChange={(event) =>
                  setFormValues((current) => ({ ...current, password: event.target.value }))
                }
                placeholder="At least 8 characters"
                required
              />
            </label>

            {error ? (
              <p className="error-state" role="alert">
                {error}
              </p>
            ) : null}

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Creating account...' : 'Create account'}
            </Button>
          </form>
        </section>

        <p className="auth-alternate">
          Already have an account? <Link to="/login">Sign in</Link>
        </p>
      </div>
    </main>
  );
}
