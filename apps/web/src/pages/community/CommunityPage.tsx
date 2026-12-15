import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { Feedback, Panel } from './Common';
import { Activities, Challenges, Leaderboard } from './Competition';
import { StudyGroups } from './Groups';
import { Moderation, Notifications, Reports } from './Notifications';
import { Friends, Messages, PreferencesPanel } from './Social';
import { useCommunity, type Inbox, type Status } from './communityApi';

const destinations = [
  { path: 'friends', label: 'Friends', description: 'Discover students and manage connections.' },
  { path: 'messages', label: 'Messages', description: 'Continue private conversations.' },
  {
    path: 'groups',
    label: 'Study groups',
    description: 'Discuss topics and share study resources.',
  },
  {
    path: 'challenges',
    label: 'Challenges',
    description: 'Practice with quizzes and Number Sequence.',
  },
  {
    path: 'activities',
    label: 'Shared study',
    description: 'Arrange a study session with a friend.',
  },
  {
    path: 'leaderboard',
    label: 'Leaderboards',
    description: 'Compare opted-in XP among friends or groups.',
  },
];

function Overview({ revision }: { revision: number }) {
  const notifications = useCommunity<Inbox>('/notifications', revision, 15000);
  return (
    <>
      <div className="community-overview">
        {destinations.map((item) => (
          <article className="panel community-panel" key={item.path}>
            <h2>
              <Link to={item.path}>{item.label}</Link>
            </h2>
            <p>{item.description}</p>
          </article>
        ))}
      </div>
      {Boolean(notifications.data?.unread) && (
        <Panel title="Recent activity">
          <Link to="notifications">
            {notifications.data?.unread} unread community notifications
          </Link>
        </Panel>
      )}
    </>
  );
}

export function CommunityPage(props: { userId: string; revision: number; refresh: () => void }) {
  const status = useCommunity<Status>('/profile', props.revision);
  const loaded = status.data;
  return (
    <div className="page-stack product-page community-workspace">
      <header className="page-heading">
        <div>
          <h2>Community</h2>
          <p className="page-description">
            Find study partners and collaborate through your SmartStudy workspace.
          </p>
        </div>
      </header>
      <Feedback error={status.error} loading={!loaded && !status.error} />
      {loaded && !loaded.enabled && (
        <Panel title="Community access is restricted">
          <p>
            Community features are available to adult accounts approved by an operator. Your study
            tools are available independently.
          </p>
        </Panel>
      )}
      {loaded?.enabled &&
        (!loaded.profile ? (
          <PreferencesPanel initial={null} refresh={props.refresh} />
        ) : (
          <>
            <nav className="community-navigation" aria-label="Community pages">
              <NavLink end to="/community">
                Overview
              </NavLink>
              {destinations.map((item) => (
                <NavLink key={item.path} to={`/community/${item.path}`}>
                  {item.label}
                </NavLink>
              ))}
              <NavLink to="/community/notifications">Notifications</NavLink>
              <NavLink to="/community/privacy">Privacy</NavLink>
              <NavLink to="/community/reports">My reports</NavLink>
              {loaded.moderator && <NavLink to="/community/moderation">Moderation</NavLink>}
            </nav>
            <Routes>
              <Route index element={<Overview revision={props.revision} />} />
              <Route path="friends" element={<Friends {...props} />} />
              <Route path="messages" element={<Messages {...props} />} />
              <Route path="groups" element={<StudyGroups {...props} />} />
              <Route path="challenges" element={<Challenges {...props} />} />
              <Route path="activities" element={<Activities {...props} />} />
              <Route path="leaderboard" element={<Leaderboard revision={props.revision} />} />
              <Route path="notifications" element={<Notifications {...props} />} />
              <Route
                path="privacy"
                element={<PreferencesPanel initial={loaded.profile} refresh={props.refresh} />}
              />
              <Route path="reports" element={<Reports revision={props.revision} />} />
              {loaded.moderator && <Route path="moderation" element={<Moderation {...props} />} />}
              <Route
                path="*"
                element={
                  <Panel title="Community page unavailable">
                    <Link to="/community">Return to Community</Link>
                  </Panel>
                }
              />
            </Routes>
          </>
        ))}
    </div>
  );
}
