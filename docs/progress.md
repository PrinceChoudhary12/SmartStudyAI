# V7 progress and analytics

V7 records qualifying activity when it happens. Existing study sessions, quiz attempts and Brain Gym results remain visible in analytics. The migration grants no historical XP or badges.

## Reward policy

| Activity             |       XP | Qualification and UTC daily limit                                                                                                                                                                                                                                            |
| -------------------- | -------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focus session        |       20 | Start through the focus timer. The server must observe at least five minutes and elapsed time must cover the recorded duration. A completed session earns once and overlapping rewarded sessions are excluded. Four rewards per day, with up to 60 goal minutes per session. |
| Planner task         |       10 | First eligible completion of a task, up to five distinct tasks per day. Reopening does not clear the reward key.                                                                                                                                                             |
| Quiz                 |   15 + 5 | Submit all answers to a quiz with at least three questions. The server grades the attempt. The bonus starts at 80% accuracy. Three distinct quizzes per day.                                                                                                                 |
| Flashcard            |        2 | Review a due card. Ten distinct cards per day. Another review of the same card on the same day earns no extra credit.                                                                                                                                                        |
| Brain Gym            |       10 | Submit a valid completed game. Two distinct game types per day. Score and reaction speed do not change the reward.                                                                                                                                                           |
| Daily or weekly goal | 25 or 75 | First completed goal for the cadence and period earns XP. Other completed goals still appear in history.                                                                                                                                                                     |

Level 1 begins at zero XP. Reaching level **L** requires **50 × (L − 1) × L XP** in total. The XP required to advance from level L is **100 × L**. Levels derive from the ledger and the dashboard shows whether the student crossed a level boundary today.

Browser activity and self-authored material can establish recorded participation. They cannot independently attest to attention, mastery, difficulty, or identity. The reward caps and qualification rules limit repeat credit.

## Streaks, goals and badges

Days use UTC. Weeks begin Monday at 00:00 UTC. The fixed policy cannot be changed through the API. Qualifying focus, quiz, and due review events contribute one study day regardless of count. The current run survives through the following UTC day so there is time to study. A second missed midnight clears the current run. Longest and most recent qualifying days come from the deduplicated activity dates.

A daily or weekly goal can target focus minutes or counts of focus sessions, quizzes, due reviews, tasks, and games. Progress counts qualifying V7 activity since activation or the target edit, within the current period. Pausing stops completion checks. Reactivation starts a new eligibility window. A successful completion stores the target and achieved value for that period, including after edits.

Badges unlock once and award no separate XP. Conditions are one and ten focus sessions, one and ten quizzes, one and fifty due reviews, one and fifteen valid games, streak records of 3, 7, 14 and 30 UTC days, and the first completed weekly goal.

## Data and privacy

The account row serializes reward-producing writes and goal changes. Activity, reward, goal completion and badge unlock commit together. Unique keys protect reward replay and concurrent writes. The additive migration adds the progress ledger, goal preferences, goal completions, badge unlocks, server-observed focus start times, and an optional average reaction measurement. Prior game rows do not contain individual timing samples. Existing study and practice records are preserved.

All progress endpoints require an authenticated cookie and use the session user as the owner. Analytics filters, entries and history cursors are scoped to that user. There is no XP write API or public ranking. The progress router limits each account to 180 requests per minute per API instance.

| Endpoint                                            | Result                                                                                              |
| --------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `GET /api/progress/summary`                         | Current XP, level, streak, achievements, goals and qualifying activities this week                  |
| `GET /api/progress/history?limit=25&cursor=…`       | XP ledger, capped at 50 entries per page and paged by an owner-scoped cursor                        |
| `PUT /api/progress/goals`                           | Create or edit the goal for a period and metric. Accepts `period`, `metric`, `target` and `active`. |
| `GET /api/progress/goals/history?page=1`            | 25 goal completion snapshots per page                                                               |
| `GET /api/progress/analytics?range=30d&subjectId=…` | UTC analytics with optional owned subject filter and separate quiz and game history                 |

Analytics ranges are `today`, `7d`, `30d`, `90d` and `all`. Database aggregation returns grouped rows instead of raw activity streams. The charts show up to 24 recent buckets, grouped by month for all-time. Recent quiz and game detail lists each return at most 30 rows. Game scores and reaction trends are grouped by game and difficulty. Reaction samples are browser-reported.

Study totals include completed focus logs, which can include manually reported durations. XP and goals use server-qualified events. Quiz averages are the mean of completed attempt percentages. Revision suggestions show the most frequently missed questions that still exist. Historical flashcard data held counters rather than an event log, so dated review frequency begins with qualifying V7 reviews. Subject analytics display recorded time, attempts and accuracy without a subject-completion percentage. Streaks report qualified learning days. Analytics activity days also include historical focus and quiz activity.
