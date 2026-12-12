-- CreateEnum
CREATE TYPE "ProgressKind" AS ENUM ('study', 'task', 'quiz', 'review', 'game', 'goal');

-- CreateEnum
CREATE TYPE "GoalPeriod" AS ENUM ('daily', 'weekly');

-- CreateEnum
CREATE TYPE "GoalMetric" AS ENUM ('studyMinutes', 'sessions', 'quizzes', 'reviews', 'tasks', 'games');

-- AlterTable
ALTER TABLE "StudySession" ADD COLUMN     "rewardStartedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "BrainGymResult" ADD COLUMN     "reactionAverageMs" INTEGER;

-- CreateTable
CREATE TABLE "ProgressEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ProgressKind" NOT NULL,
    "key" VARCHAR(160) NOT NULL,
    "sourceId" VARCHAR(120) NOT NULL,
    "subjectId" TEXT,
    "units" INTEGER NOT NULL DEFAULT 1,
    "xp" INTEGER NOT NULL,
    "policy" INTEGER NOT NULL DEFAULT 1,
    "day" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProgressEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProgressGoal" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" "GoalPeriod" NOT NULL,
    "metric" "GoalMetric" NOT NULL,
    "target" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "activeFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgressGoal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoalCompletion" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" "GoalPeriod" NOT NULL,
    "metric" "GoalMetric" NOT NULL,
    "startsOn" DATE NOT NULL,
    "target" INTEGER NOT NULL,
    "achieved" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GoalCompletion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AchievementUnlock" (
    "userId" TEXT NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AchievementUnlock_pkey" PRIMARY KEY ("userId","code")
);

-- CreateIndex
CREATE INDEX "ProgressEvent_userId_kind_day_idx" ON "ProgressEvent"("userId", "kind", "day");

-- CreateIndex
CREATE INDEX "ProgressEvent_userId_createdAt_id_idx" ON "ProgressEvent"("userId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "ProgressEvent_userId_kind_key_key" ON "ProgressEvent"("userId", "kind", "key");

-- CreateIndex
CREATE UNIQUE INDEX "ProgressGoal_userId_period_metric_key" ON "ProgressGoal"("userId", "period", "metric");

-- CreateIndex
CREATE INDEX "GoalCompletion_userId_createdAt_idx" ON "GoalCompletion"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GoalCompletion_userId_period_metric_startsOn_key" ON "GoalCompletion"("userId", "period", "metric", "startsOn");

-- AddForeignKey
ALTER TABLE "ProgressEvent" ADD CONSTRAINT "ProgressEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgressGoal" ADD CONSTRAINT "ProgressGoal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoalCompletion" ADD CONSTRAINT "GoalCompletion_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AchievementUnlock" ADD CONSTRAINT "AchievementUnlock_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ProgressEvent" ADD CONSTRAINT "ProgressEvent_positive_values" CHECK (xp > 0 AND units > 0 AND policy > 0);
ALTER TABLE "ProgressGoal" ADD CONSTRAINT "ProgressGoal_positive_target" CHECK (target > 0);
ALTER TABLE "GoalCompletion" ADD CONSTRAINT "GoalCompletion_met_target" CHECK (target > 0 AND achieved >= target);
