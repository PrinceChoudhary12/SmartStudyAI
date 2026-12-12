import console from 'node:console';
import { URL } from 'node:url';
import process from 'node:process';
import { createRequire } from 'node:module';

const [command, userId] = process.argv.slice(2);
const commands = ['grant-adult', 'grant-moderator', 'remove-moderator', 'suspend'];
if (!commands.includes(command) || !/^[a-zA-Z0-9_-]{1,64}$/.test(userId ?? '')) {
  console.error(
    'Usage: node scripts/community-access.mjs <grant-adult|grant-moderator|remove-moderator|suspend> <user-id>',
  );
  process.exit(1);
}
if (!process.env.DATABASE_URL) {
  console.error('Set DATABASE_URL explicitly to the intended database.');
  process.exit(1);
}
if (
  (command === 'grant-adult' || command === 'grant-moderator') &&
  process.env.VERIFIED_ADULT !== 'yes'
) {
  console.error(
    'Verify adult eligibility through your operator policy first and set VERIFIED_ADULT=yes.',
  );
  process.exit(1);
}

const require = createRequire(new URL('../apps/api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();
try {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(8042509)`;
    const user = await tx.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!user) throw new Error('User account was not found.');
    if (command === 'grant-adult' || command === 'grant-moderator') {
      const moderator = command === 'grant-moderator';
      await tx.communityEligibility.upsert({
        where: { userId },
        create: { userId, moderator },
        update: { suspendedAt: null, ...(moderator && { moderator }) },
      });
    } else {
      await tx.communityEligibility.updateMany({
        where: { userId },
        data: command === 'suspend' ? { suspendedAt: new Date() } : { moderator: false },
      });
      if (command === 'suspend')
        await tx.communityNotification.deleteMany({
          where: { OR: [{ userId }, { actorId: userId }] },
        });
    }
  });
  console.log('Community access updated.');
} catch (error) {
  console.error('Unable to update community access.', error instanceof Error ? error.name : '');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
