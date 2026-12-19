import { ProgressSnapshot } from './ProgressPages';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AuthUser } from '../app/App';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type Profile = {
  educationLevel: string;
  course: string;
  specialization: string | null;
  institution: string | null;
  studyGoals: string | null;
  courseStartYear: number | null;
  currentYear: string | null;
  academicSystem: string;
  currentTerm: string | null;
  courseDurationYears: number | null;
  customAcademicDetails: string | null;
  subjectNames: string[];
  onboardingComplete: boolean;
};

const levelLabels: Record<string, string> = {
  school: 'School',
  diploma: 'Diploma / Polytechnic',
  undergraduate: "Undergraduate / Bachelor's",
  postgraduate: "Postgraduate / Master's",
  doctoral: 'Doctoral / PhD',
  professional: 'Professional / Vocational',
  competitive_exam: 'Competitive exam preparation',
  other: 'Other / Custom',
};

export function ProfilePage({
  user,
  onProfileUpdated,
}: {
  user: AuthUser;
  onProfileUpdated: () => Promise<void>;
}) {
  const [name, setName] = useState(user.name);
  const [nameSaving, setNameSaving] = useState(false);
  const [nameMessage, setNameMessage] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const saveName = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameSaving(true);
    setNameMessage('');
    try {
      const response = await fetch(`${API_BASE_URL}/auth/me`, {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name }),
      });
      const payload = (await response.json()) as { success?: boolean; message?: string };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Name could not be updated.');
      await onProfileUpdated();
      setNameMessage('Display name updated.');
    } catch (requestError) {
      setNameMessage(
        requestError instanceof Error ? requestError.message : 'Name could not be updated.',
      );
    } finally {
      setNameSaving(false);
    }
  };

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/profile`, { credentials: 'include' });
        const payload = (await response.json()) as {
          success?: boolean;
          data?: Profile | null;
          message?: string;
        };
        if (!response.ok || !payload.success)
          throw new Error(payload.message ?? 'Profile could not be loaded.');
        if (active) setProfile(payload.data ?? null);
      } catch (requestError) {
        if (active)
          setError(
            requestError instanceof Error ? requestError.message : 'Profile could not be loaded.',
          );
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="page-stack product-page">
      <header className="page-heading">
        <div>
          <p className="eyebrow accent">Account</p>
          <h2>Profile</h2>
          <p>Your account and study setup.</p>
        </div>
        <Link className="btn btn-primary" to="/profile/academic">
          Edit study profile
        </Link>
      </header>
      <section className="profile-overview">
        <div className="profile-avatar" aria-hidden="true">
          {user.name.trim().slice(0, 1).toLocaleUpperCase() || 'S'}
        </div>
        <div>
          <p className="eyebrow">Student account</p>
          <h3>{user.name}</h3>
          <p>{user.email}</p>
        </div>
      </section>
      <section className="profile-section" aria-labelledby="profile-name-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Account</p>
            <h3 id="profile-name-heading">Display name</h3>
          </div>
        </div>
        <form className="profile-name-form" onSubmit={(event) => void saveName(event)}>
          <label className="field-label">
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              minLength={2}
              maxLength={100}
              required
            />
          </label>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={nameSaving || name === user.name}
          >
            {nameSaving ? 'Saving…' : 'Save name'}
          </button>
        </form>
        {nameMessage ? (
          <p
            className={nameMessage.endsWith('updated.') ? 'inline-state' : 'inline-error'}
            role="status"
          >
            {nameMessage}
          </p>
        ) : null}
      </section>
      <section className="profile-section" aria-labelledby="academic-profile-heading">
        <div className="section-heading">
          <div>
            <p className="eyebrow">Study profile</p>
            <h3 id="academic-profile-heading">Education and subjects</h3>
          </div>
        </div>
        {loading ? (
          <p className="inline-state" role="status">
            Loading your profile…
          </p>
        ) : error ? (
          <p className="inline-error" role="alert">
            {error}
          </p>
        ) : profile ? (
          <dl className="profile-details">
            <div>
              <dt>Education level</dt>
              <dd>{levelLabels[profile.educationLevel] ?? profile.educationLevel}</dd>
            </div>
            <div>
              <dt>Course</dt>
              <dd>
                {profile.course}
                {profile.specialization ? ` · ${profile.specialization}` : ''}
              </dd>
            </div>
            <div>
              <dt>Institution</dt>
              <dd>{profile.institution || 'Not provided'}</dd>
            </div>
            {profile.studyGoals ? (
              <div>
                <dt>Study goals</dt>
                <dd>{profile.studyGoals}</dd>
              </div>
            ) : null}

            <div>
              <dt>Academic stage</dt>
              <dd>
                {[profile.currentYear, profile.currentTerm].filter(Boolean).join(' · ') ||
                  'Not provided'}
              </dd>
            </div>
            <div>
              <dt>Subjects</dt>
              <dd>{profile.subjectNames.join(', ') || 'No subjects selected'}</dd>
            </div>
          </dl>
        ) : (
          <div className="empty-state">
            <h3>Finish your study profile</h3>
            <p>Add your course and subjects to personalize your workspace.</p>
            <Link className="btn btn-primary" to="/profile/academic">
              Complete setup
            </Link>
          </div>
        )}
      </section>
      <ProgressSnapshot profile />
    </div>
  );
}
