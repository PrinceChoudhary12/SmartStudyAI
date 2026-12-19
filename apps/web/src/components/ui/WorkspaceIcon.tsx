const paths: Record<string, string> = {
  dashboard: 'M3 10 12 3l9 7v10H3z M9 20v-6h6v6',
  subjects: 'M4 5h5a3 3 0 0 1 3 3v12a4 4 0 0 0-4-3H4z M20 5h-5a3 3 0 0 0-3 3v12a4 4 0 0 1 4-3h4z',
  study: 'M12 8v5l3 2 M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z',
  assistant: 'M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z',
  calendar: 'M4 6h16v14H4z M4 10h16 M8 4v4 M16 4v4 M8 14h1m3 0h1m3 0h1 M8 17h1m3 0h1',
  bell: 'M5 17h14l-2-3V9a5 5 0 0 0-10 0v5z M10 20h4',
  planner: 'M4 6h16v14H4z M4 10h16 M8 4v4 M16 4v4',
  mood: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M8 13a4 4 0 0 0 8 0 M9 9h.01 M15 9h.01',
  quizzes: 'M6 3h12v18H6z M9 12l2 2 4-4',
  flashcards: 'M7 4h13v12H7z M4 8v12h12 M10 8h7 M10 12h5',
  'brain-gym': 'M9 3h6l1 4 4 2v6l-4 2-1 4H9l-1-4-4-2V9l4-2z M9 12h6 M12 9v6',
  progress: 'M4 19h16 M7 15v-4 M12 15V8 M17 15V5',
  achievements:
    'M7 4h10v6a5 5 0 0 1-10 0z M7 6H4v2a4 4 0 0 0 4 4 M17 6h3v2a4 4 0 0 1-4 4 M12 15v5 M8 20h8',
  goals: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0z M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0z M12 12h.01',
  community:
    'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M4 20v-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v1 M20 6a3 3 0 0 1 0 5 M4 6a3 3 0 0 0 0 5',
  profile: 'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M5 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1',
  settings: 'M4 7h7m4 0h5m-7-2v4M4 12h3m4 0h9m-11-2v4M4 17h11m4 0h1m-3-2v4',
  admin: 'M12 3 4 6v6c0 4 4 7 8 9 4-2 8-5 8-9V6z M9 12l2 2 4-4',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  sidebar: 'M3 5h18v14H3z M9 5v14',
  dark: 'M20 15a8 8 0 0 1-11-11 8.5 8.5 0 1 0 11 11z',
  light:
    'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
};

export function WorkspaceIcon({ name }: { name: string }) {
  return (
    <svg
      className="workspace-icon"
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name] ?? paths.subjects} />
    </svg>
  );
}
