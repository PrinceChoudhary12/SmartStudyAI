ALTER TABLE "ProgressEvent"
  ADD COLUMN "rewardStartsAt" TIMESTAMP(3),
  ADD COLUMN "rewardEndsAt" TIMESTAMP(3);

ALTER TABLE "GoalCompletion"
  ADD COLUMN "periodStartsAt" TIMESTAMP(3),
  ADD COLUMN "periodEndsAt" TIMESTAMP(3);
