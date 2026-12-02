import { OUTBOX_POLL_INTERVAL_MS } from './config/constants.js';
import { createAppDatabase, buildProductionApp, loadEnv } from './composition-root.js';

const env = loadEnv();
const database = createAppDatabase(env);
const { app, outboxWorker } = await buildProductionApp(env, database);

let closing = false;

async function shutdown(signal: string): Promise<void> {
  if (closing) {
    return;
  }
  closing = true;
  app.log.info({ signal }, 'shutting down');
  await app.close();
  await outboxWorker.stop();
  await database.close();
}

process.once('SIGINT', () => {
  void shutdown('SIGINT').then(() => process.exit(0));
});
process.once('SIGTERM', () => {
  void shutdown('SIGTERM').then(() => process.exit(0));
});

await app.listen({ host: env.HOST, port: env.PORT });
outboxWorker.start(OUTBOX_POLL_INTERVAL_MS);
