import { Prisma, PrismaClient } from '@prisma/client';
import { setTimeout } from 'node:timers/promises';

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn'] : [],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

export async function retryWriteConflict<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    // P2034 confirms PostgreSQL aborted the write. Connection loss can have an
    // uncertain commit outcome, so those errors are passed to the caller.
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2034') {
      throw error;
    }
    await setTimeout(30 + Math.floor(Math.random() * 30));
    return write();
  }
}
