-- CreateEnum
CREATE TYPE "AcademicKind" AS ENUM ('exam', 'assignment', 'practical', 'viva', 'class', 'study_session', 'project', 'personal', 'goal', 'daily_study');

-- CreateEnum
CREATE TYPE "ExamStatus" AS ENUM ('planned', 'preparing', 'ready', 'completed');

-- CreateEnum
CREATE TYPE "AcademicPriority" AS ENUM ('low', 'normal', 'high');

-- CreateEnum
CREATE TYPE "ReminderState" AS ENUM ('pending', 'claimed', 'delivered', 'expired');

-- CreateTable
CREATE TABLE "AcademicEvent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "subjectId" TEXT,
    "title" VARCHAR(150) NOT NULL,
    "kind" "AcademicKind" NOT NULL,
    "examType" VARCHAR(60),
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3),
    "location" VARCHAR(150),
    "notes" VARCHAR(2000),
    "topics" JSONB NOT NULL,
    "status" "ExamStatus" NOT NULL DEFAULT 'planned',
    "priority" "AcademicPriority" NOT NULL DEFAULT 'normal',
    "revision" INTEGER NOT NULL DEFAULT 0,
    "revisionSavedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AcademicEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationPreferences" (
    "userId" TEXT NOT NULL,
    "timeZone" VARCHAR(64) NOT NULL DEFAULT 'UTC',
    "preferredTime" VARCHAR(5) NOT NULL DEFAULT '08:00',
    "quietStart" VARCHAR(5),
    "quietEnd" VARCHAR(5),
    "defaultDays" INTEGER[] DEFAULT ARRAY[1]::INTEGER[],
    "disabledKinds" "AcademicKind"[] DEFAULT ARRAY[]::"AcademicKind"[],
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "pushEnabled" BOOLEAN NOT NULL DEFAULT false,
    "nextDailyAt" TIMESTAMP(3),

    CONSTRAINT "NotificationPreferences_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AcademicReminder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "eventId" TEXT,
    "kind" "AcademicKind" NOT NULL,
    "rule" JSONB,
    "dailyKey" TEXT,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "availableAt" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "state" "ReminderState" NOT NULL DEFAULT 'pending',
    "claimToken" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "deliveredAt" TIMESTAMP(3),
    "readAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AcademicReminder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushDevice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "label" VARCHAR(80) NOT NULL,
    "sessionVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushDevice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushDelivery" (
    "id" TEXT NOT NULL,
    "reminderId" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "attempt" INTEGER NOT NULL,
    "outcome" VARCHAR(24) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PushDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AcademicEvent_userId_startsAt_idx" ON "AcademicEvent"("userId", "startsAt");

-- CreateIndex
CREATE INDEX "AcademicEvent_subjectId_idx" ON "AcademicEvent"("subjectId");

-- CreateIndex
CREATE INDEX "NotificationPreferences_nextDailyAt_idx" ON "NotificationPreferences"("nextDailyAt");

-- CreateIndex
CREATE UNIQUE INDEX "AcademicReminder_dailyKey_key" ON "AcademicReminder"("dailyKey");

-- CreateIndex
CREATE INDEX "AcademicReminder_userId_state_scheduledAt_idx" ON "AcademicReminder"("userId", "state", "scheduledAt");

-- CreateIndex
CREATE INDEX "AcademicReminder_state_availableAt_idx" ON "AcademicReminder"("state", "availableAt");

-- CreateIndex
CREATE INDEX "AcademicReminder_state_leaseUntil_idx" ON "AcademicReminder"("state", "leaseUntil");

-- CreateIndex
CREATE INDEX "AcademicReminder_eventId_idx" ON "AcademicReminder"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "PushDevice_endpoint_key" ON "PushDevice"("endpoint");

-- CreateIndex
CREATE INDEX "PushDevice_userId_idx" ON "PushDevice"("userId");

-- CreateIndex
CREATE INDEX "PushDelivery_deviceId_idx" ON "PushDelivery"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "PushDelivery_reminderId_deviceId_attempt_key" ON "PushDelivery"("reminderId", "deviceId", "attempt");

-- AddForeignKey
ALTER TABLE "AcademicEvent" ADD CONSTRAINT "AcademicEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicEvent" ADD CONSTRAINT "AcademicEvent_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "Subject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotificationPreferences" ADD CONSTRAINT "NotificationPreferences_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicReminder" ADD CONSTRAINT "AcademicReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AcademicReminder" ADD CONSTRAINT "AcademicReminder_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "AcademicEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDevice" ADD CONSTRAINT "PushDevice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_reminderId_fkey" FOREIGN KEY ("reminderId") REFERENCES "AcademicReminder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushDelivery" ADD CONSTRAINT "PushDelivery_deviceId_fkey" FOREIGN KEY ("deviceId") REFERENCES "PushDevice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
