import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './lib/prisma.js';
import { event } from './lib/telemetry.js';
import { startDraining } from './routes/health.js';

const server = app.listen(env.PORT, env.BIND_HOST, () => {
  event('info', 'server_ready', { port: env.PORT, environment: env.APP_ENV });
});
server.headersTimeout = 12000;
server.requestTimeout = 20000;
server.keepAliveTimeout = 5000;
let draining = false;

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (draining) return;
    draining = true;
    startDraining();
    event('info', 'server_draining', { signal });
    const deadline = setTimeout(() => {
      server.closeAllConnections();
      process.exitCode = 1;
    }, 15000);
    deadline.unref();
    server.close(async (error) => {
      if (error) process.exitCode = 1;
      try {
        await prisma.$disconnect();
      } catch {
        process.exitCode = 1;
      }
      clearTimeout(deadline);
      event('info', 'server_stopped');
    });
  });
}
