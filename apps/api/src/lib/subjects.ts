import type { Prisma } from '@prisma/client';

// Serialize subject names for each user across onboarding, creation and renames.
// Existing subjects and their associated study data keep their identifiers.
export async function lockSubjectNames(transaction: Prisma.TransactionClient, userId: string) {
  await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
}
