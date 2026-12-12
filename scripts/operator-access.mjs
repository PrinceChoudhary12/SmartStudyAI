import console from 'node:console';
import process from 'node:process';
import { createRequire } from 'node:module';
import { URL } from 'node:url';

const [action, userId] = process.argv.slice(2);
if (
  !['grant-admin', 'revoke-admin'].includes(action) ||
  !/^[a-zA-Z0-9_-]{1,64}$/.test(userId ?? '')
) {
  console.error('Usage: operator-access.mjs <grant-admin|revoke-admin> <existing-user-id>');
  process.exit(1);
}
if (!process.env.DATABASE_URL || process.env.CONFIRM_OPERATOR_CHANGE !== 'yes') {
  console.error('Set DATABASE_URL explicitly and confirm the intended operator change.');
  process.exit(1);
}

const location = import.meta.url.endsWith('/scripts/operator-access.mjs')
  ? '../apps/api/package.json'
  : './package.json';
const require = createRequire(new URL(location, import.meta.url));
const { PrismaClient } = require('@prisma/client');
const db = new PrismaClient();
try {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042509)`;
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { operatorAccount: true },
    });
    if (!user || user.operatorAccount?.restrictedAt)
      throw new Error('Target must be an unrestricted existing account.');
    const administrator = action === 'grant-admin';
    if (administrator === Boolean(user.operatorAccount?.administrator)) return;
    if (
      !administrator &&
      (await tx.operatorAccount.count({ where: { administrator: true, restrictedAt: null } })) <= 1
    ) {
      throw new Error('Grant a second administrator before revoking the final administrator.');
    }
    await tx.operatorAccount.upsert({
      where: { userId },
      create: { userId, administrator },
      update: { administrator },
    });
    await tx.operatorAudit.create({
      data: { targetId: userId, action, reason: 'Authorized offline operator command' },
    });
  });
  console.log('Operator access updated.');
} catch (error) {
  const safeMessages = [
    'Target must be an unrestricted existing account.',
    'Grant a second administrator before revoking the final administrator.',
  ];
  console.error(
    error instanceof Error && safeMessages.includes(error.message)
      ? error.message
      : 'Operator change failed.',
  );
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
