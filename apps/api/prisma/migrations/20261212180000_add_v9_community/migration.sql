-- CreateEnum
CREATE TYPE "CommunityRelationshipState" AS ENUM ('PENDING', 'FRIENDS');

-- CreateEnum
CREATE TYPE "CommunityGroupRole" AS ENUM ('OWNER', 'MODERATOR', 'MEMBER');

-- CreateEnum
CREATE TYPE "CommunityMembershipState" AS ENUM ('INVITED', 'REQUESTED', 'ACTIVE');

-- CreateEnum
CREATE TYPE "CommunityGroupPolicy" AS ENUM ('INVITE_ONLY', 'APPROVAL');

-- CreateEnum
CREATE TYPE "CommunityChallengeState" AS ENUM ('INVITED', 'ACTIVE', 'COMPLETE', 'DECLINED', 'CANCELED');

-- CreateEnum
CREATE TYPE "CommunityChallengeKind" AS ENUM ('QUIZ', 'NUMBER_SEQUENCE');

-- CreateEnum
CREATE TYPE "CommunityReportStatus" AS ENUM ('OPEN', 'DISMISSED', 'ACTIONED');

-- CreateTable
CREATE TABLE "CommunityEligibility" (
    "userId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "suspendedAt" TIMESTAMP(3),
    "moderator" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "CommunityEligibility_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "CommunityProfile" (
    "userId" TEXT NOT NULL,
    "username" VARCHAR(24) NOT NULL,
    "displayName" VARCHAR(60) NOT NULL,
    "bio" VARCHAR(280) NOT NULL DEFAULT '',
    "interests" VARCHAR(120) NOT NULL DEFAULT '',
    "discoverable" BOOLEAN NOT NULL DEFAULT false,
    "friendRequests" BOOLEAN NOT NULL DEFAULT false,
    "directMessages" BOOLEAN NOT NULL DEFAULT false,
    "groupInvitations" BOOLEAN NOT NULL DEFAULT false,
    "challengeInvitations" BOOLEAN NOT NULL DEFAULT false,
    "leaderboard" BOOLEAN NOT NULL DEFAULT false,
    "shareCourse" BOOLEAN NOT NULL DEFAULT false,
    "shareInstitution" BOOLEAN NOT NULL DEFAULT false,
    "notifications" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "CommunityProfile_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "CommunityConnection" (
    "id" TEXT NOT NULL,
    "lowId" TEXT NOT NULL,
    "highId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "state" "CommunityRelationshipState" NOT NULL DEFAULT 'PENDING',
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityBlock" (
    "blockerId" TEXT NOT NULL,
    "blockedId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityBlock_pkey" PRIMARY KEY ("blockerId","blockedId")
);

-- CreateTable
CREATE TABLE "CommunityConversation" (
    "id" TEXT NOT NULL,
    "lowId" TEXT NOT NULL,
    "highId" TEXT NOT NULL,
    "lowReadAt" TIMESTAMP(3),
    "highReadAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityMessage" (
    "id" TEXT NOT NULL,
    "conversationId" TEXT NOT NULL,
    "senderId" TEXT NOT NULL,
    "requestKey" VARCHAR(36) NOT NULL,
    "text" VARCHAR(2000) NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityGroup" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "category" VARCHAR(80) NOT NULL,
    "topic" VARCHAR(100),
    "policy" "CommunityGroupPolicy" NOT NULL DEFAULT 'INVITE_ONLY',
    "maxMembers" INTEGER NOT NULL DEFAULT 12,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityGroup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityMembership" (
    "groupId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "state" "CommunityMembershipState" NOT NULL,
    "role" "CommunityGroupRole" NOT NULL DEFAULT 'MEMBER',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityMembership_pkey" PRIMARY KEY ("groupId","userId")
);

-- CreateTable
CREATE TABLE "CommunityPost" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "parentId" TEXT,
    "text" VARCHAR(2000) NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityResource" (
    "id" TEXT NOT NULL,
    "groupId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "title" VARCHAR(100) NOT NULL,
    "text" VARCHAR(3500) NOT NULL,
    "url" VARCHAR(500),
    "hiddenAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityResource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityChallenge" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "groupId" TEXT,
    "kind" "CommunityChallengeKind" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "snapshot" JSONB NOT NULL,
    "state" "CommunityChallengeState" NOT NULL DEFAULT 'INVITED',
    "requestKey" VARCHAR(36) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommunityChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityChallengeAttempt" (
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "total" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityChallengeAttempt_pkey" PRIMARY KEY ("challengeId","userId")
);

-- CreateTable
CREATE TABLE "CommunityActivity" (
    "id" TEXT NOT NULL,
    "hostId" TEXT NOT NULL,
    "guestId" TEXT NOT NULL,
    "groupId" TEXT,
    "topic" VARCHAR(100) NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "minutes" INTEGER NOT NULL,
    "accepted" BOOLEAN,
    "hostDoneAt" TIMESTAMP(3),
    "guestDoneAt" TIMESTAMP(3),
    "canceledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityNotification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" VARCHAR(40) NOT NULL,
    "targetId" TEXT NOT NULL,
    "key" VARCHAR(160) NOT NULL,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityReport" (
    "id" TEXT NOT NULL,
    "reporterId" TEXT NOT NULL,
    "targetType" VARCHAR(24) NOT NULL,
    "targetId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "category" VARCHAR(32) NOT NULL,
    "details" VARCHAR(500) NOT NULL,
    "status" "CommunityReportStatus" NOT NULL DEFAULT 'OPEN',
    "evidence" VARCHAR(3500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityModerationAction" (
    "id" TEXT NOT NULL,
    "moderatorId" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "action" VARCHAR(32) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityModerationAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommunityWrite" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CommunityWrite_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CommunityProfile_username_key" ON "CommunityProfile"("username");

-- CreateIndex
CREATE INDEX "CommunityConnection_highId_updatedAt_id_idx" ON "CommunityConnection"("highId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "CommunityConnection_lowId_updatedAt_id_idx" ON "CommunityConnection"("lowId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityConnection_lowId_highId_key" ON "CommunityConnection"("lowId", "highId");

-- CreateIndex
CREATE INDEX "CommunityBlock_blockedId_blockerId_idx" ON "CommunityBlock"("blockedId", "blockerId");

-- CreateIndex
CREATE INDEX "CommunityConversation_lowId_updatedAt_id_idx" ON "CommunityConversation"("lowId", "updatedAt", "id");

-- CreateIndex
CREATE INDEX "CommunityConversation_highId_updatedAt_id_idx" ON "CommunityConversation"("highId", "updatedAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityConversation_lowId_highId_key" ON "CommunityConversation"("lowId", "highId");

-- CreateIndex
CREATE INDEX "CommunityMessage_conversationId_createdAt_id_idx" ON "CommunityMessage"("conversationId", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityMessage_conversationId_senderId_requestKey_key" ON "CommunityMessage"("conversationId", "senderId", "requestKey");

-- CreateIndex
CREATE INDEX "CommunityGroup_policy_archivedAt_createdAt_id_idx" ON "CommunityGroup"("policy", "archivedAt", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityMembership_userId_state_groupId_idx" ON "CommunityMembership"("userId", "state", "groupId");

-- CreateIndex
CREATE INDEX "CommunityMembership_groupId_state_idx" ON "CommunityMembership"("groupId", "state");

-- CreateIndex
CREATE INDEX "CommunityPost_groupId_parentId_createdAt_id_idx" ON "CommunityPost"("groupId", "parentId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityResource_groupId_createdAt_id_idx" ON "CommunityResource"("groupId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityChallenge_hostId_createdAt_id_idx" ON "CommunityChallenge"("hostId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityChallenge_guestId_createdAt_id_idx" ON "CommunityChallenge"("guestId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityChallenge_groupId_state_expiresAt_idx" ON "CommunityChallenge"("groupId", "state", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityChallenge_hostId_requestKey_key" ON "CommunityChallenge"("hostId", "requestKey");

-- CreateIndex
CREATE INDEX "CommunityActivity_hostId_startsAt_id_idx" ON "CommunityActivity"("hostId", "startsAt", "id");

-- CreateIndex
CREATE INDEX "CommunityActivity_guestId_startsAt_id_idx" ON "CommunityActivity"("guestId", "startsAt", "id");

-- CreateIndex
CREATE INDEX "CommunityActivity_groupId_startsAt_id_idx" ON "CommunityActivity"("groupId", "startsAt", "id");

-- CreateIndex
CREATE INDEX "CommunityNotification_userId_createdAt_id_idx" ON "CommunityNotification"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "CommunityNotification_userId_readAt_idx" ON "CommunityNotification"("userId", "readAt");

-- CreateIndex
CREATE INDEX "CommunityNotification_actorId_userId_idx" ON "CommunityNotification"("actorId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityNotification_userId_key_key" ON "CommunityNotification"("userId", "key");

-- CreateIndex
CREATE INDEX "CommunityReport_status_createdAt_id_idx" ON "CommunityReport"("status", "createdAt", "id");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityReport_reporterId_targetType_targetId_key" ON "CommunityReport"("reporterId", "targetType", "targetId");

-- CreateIndex
CREATE UNIQUE INDEX "CommunityModerationAction_reportId_key" ON "CommunityModerationAction"("reportId");

-- CreateIndex
CREATE INDEX "CommunityWrite_userId_scope_createdAt_idx" ON "CommunityWrite"("userId", "scope", "createdAt");

-- CreateIndex
CREATE INDEX "CommunityWrite_createdAt_idx" ON "CommunityWrite"("createdAt");

-- AddForeignKey
ALTER TABLE "CommunityEligibility" ADD CONSTRAINT "CommunityEligibility_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityProfile" ADD CONSTRAINT "CommunityProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConnection" ADD CONSTRAINT "CommunityConnection_lowId_fkey" FOREIGN KEY ("lowId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConnection" ADD CONSTRAINT "CommunityConnection_highId_fkey" FOREIGN KEY ("highId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityBlock" ADD CONSTRAINT "CommunityBlock_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityBlock" ADD CONSTRAINT "CommunityBlock_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConversation" ADD CONSTRAINT "CommunityConversation_lowId_fkey" FOREIGN KEY ("lowId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityConversation" ADD CONSTRAINT "CommunityConversation_highId_fkey" FOREIGN KEY ("highId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessage" ADD CONSTRAINT "CommunityMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "CommunityConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMessage" ADD CONSTRAINT "CommunityMessage_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityGroup" ADD CONSTRAINT "CommunityGroup_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMembership" ADD CONSTRAINT "CommunityMembership_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CommunityGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityMembership" ADD CONSTRAINT "CommunityMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CommunityGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityPost" ADD CONSTRAINT "CommunityPost_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "CommunityPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityResource" ADD CONSTRAINT "CommunityResource_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CommunityGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityResource" ADD CONSTRAINT "CommunityResource_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityChallenge" ADD CONSTRAINT "CommunityChallenge_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityChallenge" ADD CONSTRAINT "CommunityChallenge_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityChallenge" ADD CONSTRAINT "CommunityChallenge_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CommunityGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityChallengeAttempt" ADD CONSTRAINT "CommunityChallengeAttempt_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "CommunityChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityActivity" ADD CONSTRAINT "CommunityActivity_hostId_fkey" FOREIGN KEY ("hostId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityActivity" ADD CONSTRAINT "CommunityActivity_guestId_fkey" FOREIGN KEY ("guestId") REFERENCES "CommunityProfile"("userId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityActivity" ADD CONSTRAINT "CommunityActivity_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "CommunityGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityNotification" ADD CONSTRAINT "CommunityNotification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityReport" ADD CONSTRAINT "CommunityReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityModerationAction" ADD CONSTRAINT "CommunityModerationAction_moderatorId_fkey" FOREIGN KEY ("moderatorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityModerationAction" ADD CONSTRAINT "CommunityModerationAction_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "CommunityReport"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommunityWrite" ADD CONSTRAINT "CommunityWrite_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- Enforce canonical relationship pairs and preserve participant integrity.
ALTER TABLE "CommunityConnection" ADD CONSTRAINT "CommunityConnection_pair" CHECK ("lowId" < "highId" AND "requestedBy" IN ("lowId", "highId"));
ALTER TABLE "CommunityConversation" ADD CONSTRAINT "CommunityConversation_pair" CHECK ("lowId" < "highId");
ALTER TABLE "CommunityBlock" ADD CONSTRAINT "CommunityBlock_distinct" CHECK ("blockerId" <> "blockedId");
ALTER TABLE "CommunityChallenge" ADD CONSTRAINT "CommunityChallenge_distinct" CHECK ("hostId" <> "guestId");
ALTER TABLE "CommunityActivity" ADD CONSTRAINT "CommunityActivity_distinct" CHECK ("hostId" <> "guestId");
ALTER TABLE "CommunityGroup" ADD CONSTRAINT "CommunityGroup_capacity" CHECK ("maxMembers" BETWEEN 2 AND 30);
CREATE UNIQUE INDEX "CommunityMembership_single_owner" ON "CommunityMembership"("groupId") WHERE "role" = 'OWNER';
