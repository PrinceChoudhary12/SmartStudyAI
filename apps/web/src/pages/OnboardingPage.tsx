import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearOnboardingDraft, onboardingDraftKey } from '../lib/onboardingDraft';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:5000/api';

type EducationLevel =
  | 'school'
  | 'diploma'
  | 'undergraduate'
  | 'postgraduate'
  | 'doctoral'
  | 'professional'
  | 'competitive_exam'
  | 'other';
type AcademicSystem = 'grade' | 'year' | 'semester' | 'term' | 'custom';
type Profile = {
  educationLevel: EducationLevel;
  course: string;
  specialization: string;
  institution: string;
  studyGoals: string;
  courseStartYear: string;
  currentYear: string;
  academicSystem: AcademicSystem;
  currentTerm: string;
  courseDurationYears: string;
  customAcademicDetails: string;
  subjectNames: string[];
};

type SavedProfile = Omit<Profile, 'courseStartYear' | 'courseDurationYears'> & {
  courseStartYear: number | null;
  courseDurationYears: number | null;
  onboardingComplete: boolean;
  updatedAt: string;
};

const levels: Array<{ id: EducationLevel; label: string; note: string }> = [
  { id: 'school', label: 'School', note: 'Grades, terms or custom years' },
  { id: 'diploma', label: 'Diploma / Polytechnic', note: 'Technical and vocational diplomas' },
  {
    id: 'undergraduate',
    label: "Undergraduate / Bachelor's",
    note: 'Bachelor degrees and first professional degrees',
  },
  {
    id: 'postgraduate',
    label: "Postgraduate / Master's",
    note: 'Master degrees and postgraduate programs',
  },
  { id: 'doctoral', label: 'Doctoral / PhD', note: 'Research and doctoral programs' },
  {
    id: 'professional',
    label: 'Professional / Vocational',
    note: 'Certifications and career training',
  },
  {
    id: 'competitive_exam',
    label: 'Competitive exam preparation',
    note: 'Entrance, eligibility and recruitment exams',
  },
  { id: 'other', label: 'Other / Custom', note: 'Build your own academic structure' },
];

const coursesByLevel: Record<EducationLevel, string[]> = {
  school: ['School curriculum', 'Other / Custom'],
  diploma: [
    'Diploma in Engineering',
    'Diploma in Computer Science',
    'Diploma in Business',
    'Diploma in Health Sciences',
    'Diploma in Design',
    'Other / Custom',
  ],
  undergraduate: [
    'B.Tech',
    'BE',
    'B.Sc Engineering',
    'BCA',
    'B.Sc Computer Science',
    'B.Sc',
    'BBA',
    'B.Com',
    'BA',
    'MBBS',
    'BDS',
    'Nursing',
    'B.Pharm',
    'LLB',
    'B.Ed',
    'B.Des',
    'B.Arch',
    'B.Sc Agriculture',
    'Other / Custom',
  ],
  postgraduate: [
    'M.Tech',
    'ME',
    'MCA',
    'M.Sc Computer Science',
    'M.Sc',
    'MBA',
    'M.Com',
    'MA',
    'MD',
    'MDS',
    'M.Pharm',
    'LLM',
    'M.Ed',
    'M.Des',
    'M.Arch',
    'Other / Custom',
  ],
  doctoral: ['PhD', 'Doctor of Education', 'Doctor of Business Administration', 'Other / Custom'],
  professional: [
    'Professional certification',
    'Vocational training',
    'Apprenticeship',
    'Other / Custom',
  ],
  competitive_exam: ['JEE', 'NEET', 'GATE', 'CAT', 'UPSC', 'Other / Custom'],
  other: ['Other / Custom'],
};

const engineeringBranches = [
  'CSE',
  'IT',
  'AI / ML',
  'Data Science',
  'DevOps',
  'Cybersecurity',
  'ECE',
  'Electrical',
  'Mechanical',
  'Civil',
  'Other',
];
const specializations: Record<string, string[]> = {
  'B.Tech': engineeringBranches,
  BE: engineeringBranches,
  'B.Sc Engineering': engineeringBranches,
  'Diploma in Engineering': engineeringBranches,
  'M.Tech': engineeringBranches,
  ME: engineeringBranches,
  BCA: ['Application development', 'Cloud and DevOps', 'Cybersecurity', 'Data science', 'Other'],
  MCA: ['Application development', 'Cloud and DevOps', 'Cybersecurity', 'Data science', 'Other'],
  'B.Sc Computer Science': [
    'Software systems',
    'AI / ML',
    'Data science',
    'Cybersecurity',
    'Other',
  ],
  'M.Sc Computer Science': [
    'Software systems',
    'AI / ML',
    'Data science',
    'Cybersecurity',
    'Other',
  ],
  'B.Sc': [
    'Biology',
    'Chemistry',
    'Physics',
    'Mathematics',
    'Statistics',
    'Environmental science',
    'Other',
  ],
  'M.Sc': [
    'Biology',
    'Chemistry',
    'Physics',
    'Mathematics',
    'Statistics',
    'Environmental science',
    'Other',
  ],
  BBA: ['Finance', 'Marketing', 'Human resources', 'Operations', 'Business analytics', 'Other'],
  MBA: ['Finance', 'Marketing', 'Human resources', 'Operations', 'Business analytics', 'Other'],
  'B.Com': ['Accounting', 'Finance', 'Taxation', 'Business analytics', 'Other'],
  'M.Com': ['Accounting', 'Finance', 'Taxation', 'Business analytics', 'Other'],
  BA: [
    'History',
    'Economics',
    'Psychology',
    'Political science',
    'Literature',
    'Sociology',
    'Other',
  ],
  MA: [
    'History',
    'Economics',
    'Psychology',
    'Political science',
    'Literature',
    'Sociology',
    'Other',
  ],
  MBBS: ['General medicine', 'Surgery', 'Pediatrics', 'Other'],
  BDS: ['Oral surgery', 'Orthodontics', 'Other'],
  Nursing: ['Adult nursing', 'Pediatrics', 'Community health', 'Other'],
  'B.Pharm': ['Pharmaceutics', 'Pharmacology', 'Clinical pharmacy', 'Other'],
  'M.Pharm': ['Pharmaceutics', 'Pharmacology', 'Clinical pharmacy', 'Other'],
  LLB: ['Corporate law', 'Criminal law', 'Public law', 'Other'],
  LLM: ['Corporate law', 'Criminal law', 'Public law', 'Other'],
  'B.Ed': ['Primary education', 'Secondary education', 'Special education', 'Other'],
  'M.Ed': ['Primary education', 'Secondary education', 'Educational leadership', 'Other'],
};

const genericSuggestions = [
  'Reading and research',
  'Core concepts',
  'Applied practice',
  'Writing and reflection',
];
const subjectTemplates: Record<string, string[]> = {
  'B.Tech': ['Programming fundamentals', 'Mathematics', 'Engineering foundations'],
  BE: ['Programming fundamentals', 'Mathematics', 'Engineering foundations'],
  'B.Sc Engineering': ['Programming fundamentals', 'Mathematics', 'Engineering foundations'],
  BCA: ['Programming fundamentals', 'Database systems', 'Computer networks'],
  'B.Sc Computer Science': ['Programming fundamentals', 'Discrete mathematics', 'Computer systems'],
  MCA: ['Software engineering', 'Database systems', 'Distributed computing'],
  'M.Sc Computer Science': ['Software systems', 'Research methods', 'Advanced computing'],
  BBA: ['Accounting', 'Economics', 'Management foundations'],
  MBA: ['Strategy', 'Finance', 'Organizational behavior'],
  'B.Com': ['Accounting', 'Business law', 'Economics'],
  MBBS: ['Anatomy', 'Physiology', 'Biochemistry'],
  'B.Sc': ['Scientific methods', 'Core theory', 'Laboratory practice'],
  BA: ['Academic writing', 'Research methods', 'Core theory'],
};

const emptyProfile: Profile = {
  educationLevel: 'undergraduate',
  course: '',
  specialization: '',
  institution: '',
  studyGoals: '',
  courseStartYear: '',
  currentYear: '',
  academicSystem: 'semester',
  currentTerm: '',
  courseDurationYears: '',
  customAcademicDetails: '',
  subjectNames: [],
};

function normalizeLoadedProfile(profile: SavedProfile): Profile {
  return {
    educationLevel: profile.educationLevel,
    course: profile.course,
    specialization: profile.specialization ?? '',
    institution: profile.institution ?? '',
    studyGoals: profile.studyGoals ?? '',
    courseStartYear: profile.courseStartYear?.toString() ?? '',
    currentYear: profile.currentYear ?? '',
    academicSystem: profile.academicSystem,
    currentTerm: profile.currentTerm ?? '',
    courseDurationYears: profile.courseDurationYears?.toString() ?? '',
    customAcademicDetails: profile.customAcademicDetails ?? '',
    subjectNames: profile.subjectNames ?? [],
  };
}

export function OnboardingPage({
  userId,
  editing = false,
  onComplete,
}: {
  userId: string;
  editing?: boolean;
  onComplete: () => Promise<void>;
}) {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile>(emptyProfile);
  const [step, setStep] = useState(0);
  const [courseSearch, setCourseSearch] = useState('');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [specializationSearch, setSpecializationSearch] = useState('');
  const [customCourse, setCustomCourse] = useState('');
  const [customSubject, setCustomSubject] = useState('');
  const [loading, setLoading] = useState(true);
  const stepContent = useRef<HTMLDivElement>(null);
  const focusNextStep = useRef(false);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [saving, setSaving] = useState(false);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`${API_BASE_URL}/profile`, { credentials: 'include' });
      const payload = (await response.json()) as {
        success?: boolean;
        data?: SavedProfile | null;
        message?: string;
      };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Education profile could not be loaded.');
      if (payload.data) {
        setProfile(normalizeLoadedProfile(payload.data));
        if (!(coursesByLevel[payload.data.educationLevel] ?? []).includes(payload.data.course)) {
          setCustomCourse(payload.data.course);
        }
      }
      if (!editing) {
        try {
          const draft = JSON.parse(
            sessionStorage.getItem(onboardingDraftKey(userId)) ?? 'null',
          ) as {
            profile: Profile;
            step: number;
            customCourse: string;
          } | null;
          if (
            draft?.profile &&
            Object.hasOwn(coursesByLevel, draft.profile.educationLevel) &&
            Array.isArray(draft.profile.subjectNames) &&
            Number.isInteger(draft.step) &&
            draft.step >= 0 &&
            draft.step <= 4
          ) {
            setProfile(draft.profile);
            setStep(draft.step);
            setCustomCourse(draft.customCourse);
          }
        } catch {
          // An unavailable or invalid draft never blocks setup.
        }
      }
    } catch (error) {
      setLoadError(
        error instanceof Error ? error.message : 'Education profile could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [editing, userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    if (editing || loading || loadError) return;
    try {
      sessionStorage.setItem(
        onboardingDraftKey(userId),
        JSON.stringify({ profile, step, customCourse }),
      );
    } catch {
      // The current step still works when browser storage is unavailable.
    }
  }, [editing, userId, loading, loadError, profile, step, customCourse]);

  useEffect(() => {
    if (!focusNextStep.current) return;
    focusNextStep.current = false;
    stepContent.current?.querySelector<HTMLElement>('h2')?.focus();
  }, [step]);

  const courseOptions = useMemo(
    () => coursesByLevel[profile.educationLevel],
    [profile.educationLevel],
  );
  const specializationOptions = useMemo(
    () => specializations[profile.course] ?? [],
    [profile.course],
  );
  const filteredCourses = courseOptions.filter((course) =>
    course.toLocaleLowerCase().includes(courseSearch.toLocaleLowerCase()),
  );
  const filteredSpecializations = specializationOptions.filter(
    (item) =>
      item !== 'Other' &&
      item.toLocaleLowerCase().includes(specializationSearch.toLocaleLowerCase()),
  );
  const subjectSuggestions = (subjectTemplates[profile.course] ?? genericSuggestions).filter(
    (subject) => subject.toLocaleLowerCase().includes(subjectSearch.trim().toLocaleLowerCase()),
  );
  const stepTitles = ['Education level', 'Course', 'Academic details', 'Subjects', 'Review'];

  const update = <K extends keyof Profile>(key: K, value: Profile[K]) =>
    setProfile((current) => ({ ...current, [key]: value }));

  const chooseCourse = (course: string) => {
    if (course === 'Other / Custom') {
      update('course', customCourse.trim());
    } else {
      update('course', course);
      setCustomCourse('');
    }
    update('specialization', '');
    setCourseSearch('');
  };

  const addSubject = (name: string) => {
    const normalized = name.trim();
    if (
      !normalized ||
      profile.subjectNames.some(
        (subject) => subject.toLocaleLowerCase() === normalized.toLocaleLowerCase(),
      )
    )
      return;
    update('subjectNames', [...profile.subjectNames, normalized]);
  };

  const save = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const response = await fetch(`${API_BASE_URL}/profile`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          educationLevel: profile.educationLevel,
          course: profile.course,
          specialization:
            profile.specialization === 'Other' ? null : profile.specialization.trim() || null,
          institution: profile.institution || null,
          studyGoals: profile.studyGoals.trim() || null,
          courseStartYear: profile.courseStartYear ? Number(profile.courseStartYear) : null,
          currentYear: profile.currentYear || null,
          academicSystem: profile.academicSystem,
          currentTerm: profile.currentTerm || null,
          courseDurationYears: profile.courseDurationYears
            ? Number(profile.courseDurationYears)
            : null,
          customAcademicDetails: profile.customAcademicDetails || null,
          subjectNames: profile.subjectNames,
        }),
      });
      const payload = (await response.json()) as { success?: boolean; message?: string };
      if (!response.ok || !payload.success)
        throw new Error(payload.message ?? 'Education profile could not be saved.');
      await onComplete();
      if (!editing) clearOnboardingDraft(userId);
      navigate(editing ? '/profile' : '/', { replace: true });
    } catch (error) {
      setSaveError(
        error instanceof Error ? error.message : 'Education profile could not be saved.',
      );
    } finally {
      setSaving(false);
    }
  };

  const continueStep = () => {
    if (step === 1 && profile.course.length < 2) {
      setSaveError('Choose a course or enter a custom course name.');
      return;
    }
    if (
      step === 2 &&
      profile.academicSystem === 'custom' &&
      !profile.customAcademicDetails.trim()
    ) {
      setSaveError('Describe your academic structure or choose another structure.');
      return;
    }
    if (step === 3 && profile.subjectNames.length === 0) {
      setSaveError('Choose or add at least one subject, or go back and adjust your course.');
      return;
    }
    setSaveError('');
    focusNextStep.current = true;
    setStep((current) => Math.min(current + 1, 4));
  };

  if (loading)
    return (
      <div className="onboarding-page">
        <section className="onboarding-card">
          <div className="onboarding-skeleton" role="status">
            Loading your education profile…
          </div>
        </section>
      </div>
    );
  if (loadError)
    return (
      <div className="onboarding-page">
        <section className="onboarding-card" role="alert">
          <h2>Profile unavailable</h2>
          <p>{loadError}</p>
          <button className="btn btn-primary" type="button" onClick={() => void loadProfile()}>
            Try again
          </button>
        </section>
      </div>
    );

  return (
    <div className="onboarding-page">
      <section className="onboarding-card" aria-labelledby="onboarding-title">
        <div className="onboarding-heading">
          {editing ? (
            <h2 id="onboarding-title">Edit your academic profile</h2>
          ) : (
            <h1 id="onboarding-title">Set up your academic profile</h1>
          )}
          <p>Choose your course and subjects. You can update these details from your profile.</p>
        </div>
        <ol className="onboarding-progress" aria-label="Setup progress">
          {stepTitles.map((title, index) => (
            <li
              key={title}
              className={index === step ? 'current' : index < step ? 'complete' : ''}
              aria-current={index === step ? 'step' : undefined}
            >
              <span aria-hidden="true">{index < step ? '✓' : index + 1}</span>
              <span className="onboarding-progress-label">
                Step {index + 1}
                {index < step ? ', complete' : ''}:{' '}
              </span>
              <small>{title}</small>
            </li>
          ))}
        </ol>

        <div className="onboarding-step" key={step} ref={stepContent}>
          {step === 0 ? (
            <>
              <h2 tabIndex={-1}>Where are you in your learning?</h2>
              <p className="onboarding-help">
                Choose the closest fit. You can use custom details in the next steps.
              </p>
              <div className="onboarding-choice-grid">
                {levels.map((level) => (
                  <button
                    type="button"
                    key={level.id}
                    className={`onboarding-choice ${profile.educationLevel === level.id ? 'selected' : ''}`}
                    aria-pressed={profile.educationLevel === level.id}
                    onClick={() => {
                      update('educationLevel', level.id);
                      update(
                        'academicSystem',
                        level.id === 'school'
                          ? 'grade'
                          : level.id === 'competitive_exam'
                            ? 'year'
                            : 'semester',
                      );
                      setCustomCourse('');
                      setCourseSearch('');
                      setSpecializationSearch('');
                      update('course', '');
                      update('specialization', '');
                    }}
                  >
                    <strong>{level.label}</strong>
                    <small>{level.note}</small>
                  </button>
                ))}
              </div>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <h2 tabIndex={-1}>What are you studying?</h2>
              <p className="onboarding-help">
                Search the catalogue or choose “Other / Custom” to enter a program not listed.
              </p>
              <label className="field-label">
                Course
                <input
                  type="search"
                  value={courseSearch}
                  onChange={(event) => setCourseSearch(event.target.value)}
                  placeholder="Search courses"
                />
              </label>
              <div className="onboarding-option-list">
                {filteredCourses.map((course) => (
                  <button
                    type="button"
                    key={course}
                    className={profile.course === course ? 'selected' : ''}
                    onClick={() => chooseCourse(course)}
                  >
                    {course}
                  </button>
                ))}
              </div>
              {courseOptions.includes('Other / Custom') ? (
                <label className="field-label">
                  Custom course
                  <input
                    value={customCourse}
                    onChange={(event) => {
                      setCustomCourse(event.target.value);
                      update('course', event.target.value);
                    }}
                    maxLength={120}
                    placeholder="Enter your course or program"
                  />
                </label>
              ) : null}
              {specializationOptions.length > 0 ? (
                <>
                  <label className="field-label">
                    Specialization
                    <input
                      type="search"
                      value={specializationSearch}
                      onChange={(event) => setSpecializationSearch(event.target.value)}
                      placeholder="Search specializations"
                    />
                  </label>
                  <div className="onboarding-option-list">
                    {filteredSpecializations.map((item) => (
                      <button
                        type="button"
                        key={item}
                        className={profile.specialization === item ? 'selected' : ''}
                        onClick={() => update('specialization', item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                </>
              ) : null}
              <label className="field-label">
                Custom specialization (optional)
                <input
                  value={profile.specialization === 'Other' ? '' : profile.specialization}
                  onChange={(event) => update('specialization', event.target.value)}
                  maxLength={120}
                  placeholder="Enter a specialization"
                />
              </label>
              {profile.course ? (
                <p className="onboarding-selected">
                  Selected:{' '}
                  <strong>
                    {profile.course}
                    {profile.specialization ? ` · ${profile.specialization}` : ''}
                  </strong>
                </p>
              ) : null}
            </>
          ) : null}

          {step === 2 ? (
            <>
              <h2 tabIndex={-1}>Add academic details if they help</h2>
              <p className="onboarding-help">
                These are optional. Not every program follows semesters or a fixed duration.
              </p>
              <div className="onboarding-form-grid">
                <label className="field-label">
                  Study goals (optional)
                  <textarea
                    value={profile.studyGoals}
                    onChange={(event) => update('studyGoals', event.target.value)}
                    maxLength={500}
                    rows={3}
                  />
                </label>
                <label className="field-label">
                  Institution / university (optional)
                  <input
                    value={profile.institution}
                    onChange={(event) => update('institution', event.target.value)}
                    maxLength={200}
                  />
                </label>
                <label className="field-label">
                  Course start year (optional)
                  <input
                    type="number"
                    min="1900"
                    max={new Date().getFullYear() + 10}
                    value={profile.courseStartYear}
                    onChange={(event) => update('courseStartYear', event.target.value)}
                  />
                </label>
                <label className="field-label">
                  Academic structure
                  <select
                    value={profile.academicSystem}
                    onChange={(event) =>
                      update('academicSystem', event.target.value as AcademicSystem)
                    }
                  >
                    <option value="grade">School grades</option>
                    <option value="year">Annual years</option>
                    <option value="semester">Semesters</option>
                    <option value="term">Terms</option>
                    <option value="custom">Custom structure</option>
                  </select>
                </label>
                <label className="field-label">
                  Current grade / year / semester (optional)
                  <input
                    value={profile.currentYear}
                    onChange={(event) => update('currentYear', event.target.value)}
                    maxLength={40}
                    placeholder={
                      profile.academicSystem === 'grade'
                        ? 'e.g. Grade 11'
                        : profile.academicSystem === 'semester'
                          ? 'e.g. Year 2, Semester 1'
                          : 'e.g. Year 2'
                    }
                  />
                </label>
                <label className="field-label">
                  Academic term (optional)
                  <input
                    value={profile.currentTerm}
                    onChange={(event) => update('currentTerm', event.target.value)}
                    maxLength={60}
                    placeholder="e.g. Fall 2026"
                  />
                </label>
                <label className="field-label">
                  Program duration in years (optional)
                  <input
                    type="number"
                    min="0.5"
                    max="20"
                    step="0.5"
                    value={profile.courseDurationYears}
                    onChange={(event) => update('courseDurationYears', event.target.value)}
                  />
                </label>
                {profile.academicSystem === 'custom' ? (
                  <label className="field-label">
                    Describe your academic structure
                    <input
                      value={profile.customAcademicDetails}
                      onChange={(event) => update('customAcademicDetails', event.target.value)}
                      maxLength={120}
                    />
                  </label>
                ) : null}
              </div>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2 tabIndex={-1}>Choose your subjects</h2>
              <p className="onboarding-help">
                Suggestions are a starting point, not an official syllabus. Add your own if they do
                not match your institution.
              </p>
              <div className="onboarding-suggestions">
                <p className="eyebrow">Suggestions for {profile.course || 'your course'}</p>
                <label className="field-label">
                  Search suggested subjects
                  <input
                    type="search"
                    value={subjectSearch}
                    onChange={(event) => setSubjectSearch(event.target.value)}
                  />
                </label>
                {subjectSuggestions.length === 0 ? <p>No suggestions match your search.</p> : null}
                <div className="onboarding-chip-list">
                  {subjectSuggestions.map((subject) => (
                    <button
                      type="button"
                      key={subject}
                      className={profile.subjectNames.includes(subject) ? 'selected' : ''}
                      aria-pressed={profile.subjectNames.includes(subject)}
                      onClick={() =>
                        profile.subjectNames.includes(subject)
                          ? update(
                              'subjectNames',
                              profile.subjectNames.filter((name) => name !== subject),
                            )
                          : addSubject(subject)
                      }
                    >
                      {subject}
                    </button>
                  ))}
                </div>
              </div>
              <form
                className="onboarding-add-subject"
                onSubmit={(event) => {
                  event.preventDefault();
                  addSubject(customSubject);
                  setCustomSubject('');
                }}
              >
                <label className="field-label">
                  Add a custom subject
                  <input
                    value={customSubject}
                    onChange={(event) => setCustomSubject(event.target.value)}
                    maxLength={100}
                    placeholder="e.g. Organic chemistry"
                  />
                </label>
                <button type="submit" className="btn btn-secondary">
                  Add subject
                </button>
              </form>
              <div className="onboarding-selected-subjects">
                <p className="eyebrow">Selected ({profile.subjectNames.length})</p>
                {profile.subjectNames.length ? (
                  profile.subjectNames.map((subject) => (
                    <div key={subject}>
                      <span>{subject}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${subject}`}
                        onClick={() =>
                          update(
                            'subjectNames',
                            profile.subjectNames.filter((name) => name !== subject),
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))
                ) : (
                  <p>No subjects selected yet.</p>
                )}
              </div>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2 tabIndex={-1}>Review your setup</h2>
              <p className="onboarding-help">You can go back to change anything before saving.</p>
              <dl className="onboarding-review">
                <div>
                  <dt>Education level</dt>
                  <dd>{levels.find((level) => level.id === profile.educationLevel)?.label}</dd>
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
                {profile.studyGoals.trim() ? (
                  <div>
                    <dt>Study goals</dt>
                    <dd>{profile.studyGoals}</dd>
                  </div>
                ) : null}

                <div>
                  <dt>Academic details</dt>
                  <dd>
                    {[profile.currentYear, profile.currentTerm, profile.customAcademicDetails]
                      .filter(Boolean)
                      .join(' · ') || 'Not provided'}
                  </dd>
                </div>
                <div>
                  <dt>Subjects</dt>
                  <dd>{profile.subjectNames.join(', ')}</dd>
                </div>
              </dl>
            </>
          ) : null}
        </div>

        {saveError ? (
          <p className="onboarding-error" role="alert">
            {saveError}
          </p>
        ) : null}
        <div className="onboarding-actions">
          {editing && (
            <Link to="/profile" className="onboarding-skip">
              Cancel
            </Link>
          )}
          <div>
            {step > 0 ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSaveError('');
                  focusNextStep.current = true;
                  setStep((current) => Math.max(0, current - 1));
                }}
              >
                Back
              </button>
            ) : null}
            {step < 4 ? (
              <button type="button" className="btn btn-primary" onClick={continueStep}>
                Continue
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                disabled={saving || !profile.course || profile.subjectNames.length === 0}
                onClick={() => void save()}
              >
                {saving ? 'Saving…' : editing ? 'Save profile' : 'Finish setup'}
              </button>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
