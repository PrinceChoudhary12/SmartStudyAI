-- CreateEnum
CREATE TYPE "EducationLevel" AS ENUM ('school', 'diploma', 'undergraduate', 'postgraduate', 'doctoral', 'professional', 'other');

-- CreateEnum
CREATE TYPE "AcademicSystem" AS ENUM ('grade', 'year', 'semester', 'term', 'custom');

-- CreateTable
CREATE TABLE "EducationProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "educationLevel" "EducationLevel" NOT NULL,
    "course" VARCHAR(120) NOT NULL,
    "specialization" VARCHAR(120),
    "institution" VARCHAR(200),
    "courseStartYear" INTEGER,
    "currentYear" VARCHAR(40),
    "academicSystem" "AcademicSystem" NOT NULL,
    "currentTerm" VARCHAR(60),
    "courseDurationYears" DOUBLE PRECISION,
    "customAcademicDetails" VARCHAR(120),
    "subjectNames" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "onboardingCompletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EducationProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlannerTask" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(1000),
    "dueAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlannerTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EducationProfile_userId_key" ON "EducationProfile"("userId");

-- CreateIndex
CREATE INDEX "PlannerTask_userId_dueAt_idx" ON "PlannerTask"("userId", "dueAt");

-- CreateIndex
CREATE INDEX "PlannerTask_subjectId_idx" ON "PlannerTask"("subjectId");

-- AddForeignKey
ALTER TABLE "EducationProfile" ADD CONSTRAINT "EducationProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannerTask" ADD CONSTRAINT "PlannerTask_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlannerTask" ADD CONSTRAINT "PlannerTask_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;
