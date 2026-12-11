-- CreateEnum
CREATE TYPE "BrainGymGameType" AS ENUM ('memory_match', 'number_puzzle', 'reaction_test');

-- CreateEnum
CREATE TYPE "BrainGymDifficulty" AS ENUM ('easy', 'medium', 'hard');

-- CreateTable
CREATE TABLE "BrainGymResult" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "gameType" "BrainGymGameType" NOT NULL,
    "difficulty" "BrainGymDifficulty" NOT NULL,
    "score" INTEGER NOT NULL,
    "accuracy" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "moves" INTEGER,
    "attempts" INTEGER,
    "falseStarts" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrainGymResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BrainGymResult_userId_createdAt_idx" ON "BrainGymResult"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "BrainGymResult_userId_gameType_score_idx" ON "BrainGymResult"("userId", "gameType", "score");

-- AddForeignKey
ALTER TABLE "BrainGymResult" ADD CONSTRAINT "BrainGymResult_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
