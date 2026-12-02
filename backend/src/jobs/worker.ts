import 'dotenv/config';
import { Worker, Job } from 'bullmq';
import { getRedisConnection, QUEUE_NAMES } from './queue';
import { connectDatabase, disconnectDatabase, prisma } from '../database/client';
import { logger } from '../config/logger';

async function processNotification(job: Job): Promise<void> {
  logger.info(`[Worker] Processing notification job ${job.id} (${job.name})`);
  await prisma.backgroundJobRecord.upsert({
    where: { jobId: String(job.id) },
    create: {
      queue: QUEUE_NAMES.NOTIFICATIONS,
      jobId: String(job.id),
      jobType: job.name,
      payload: job.data,
      status: 'COMPLETED',
      attempts: job.attemptsMade + 1,
      processedAt: new Date(),
    },
    update: {
      status: 'COMPLETED',
      attempts: job.attemptsMade + 1,
      processedAt: new Date(),
    },
  });
}

async function processGenericJob(queue: string, job: Job): Promise<void> {
  logger.info(`[Worker] Processing ${queue} job ${job.id} (${job.name})`);
  await prisma.backgroundJobRecord.upsert({
    where: { jobId: String(job.id) },
    create: {
      queue,
      jobId: String(job.id),
      jobType: job.name,
      payload: job.data,
      status: 'COMPLETED',
      attempts: job.attemptsMade + 1,
      processedAt: new Date(),
    },
    update: {
      status: 'COMPLETED',
      attempts: job.attemptsMade + 1,
      processedAt: new Date(),
    },
  });
}

async function startWorker(): Promise<void> {
  await connectDatabase();
  const connection = getRedisConnection();

  const workers = [
    new Worker(QUEUE_NAMES.NOTIFICATIONS, processNotification, { connection }),
    new Worker(QUEUE_NAMES.REPORTS, (job) => processGenericJob(QUEUE_NAMES.REPORTS, job), { connection }),
    new Worker(QUEUE_NAMES.INTEGRATIONS, (job) => processGenericJob(QUEUE_NAMES.INTEGRATIONS, job), { connection }),
    new Worker(QUEUE_NAMES.ALERTS, (job) => processGenericJob(QUEUE_NAMES.ALERTS, job), { connection }),
  ];

  for (const w of workers) {
    w.on('failed', async (job, err) => {
      logger.error(`[Worker] Job ${job?.id} failed:`, err);
      if (job?.id) {
        await prisma.backgroundJobRecord.upsert({
          where: { jobId: String(job.id) },
          create: {
            queue: w.name,
            jobId: String(job.id),
            jobType: job.name,
            payload: job.data,
            status: 'FAILED',
            attempts: job.attemptsMade,
            error: err.message,
          },
          update: {
            status: 'FAILED',
            attempts: job.attemptsMade,
            error: err.message,
          },
        }).catch(() => undefined);
      }
    });
  }

  logger.info('🚀 EnterpriseX BullMQ worker started');

  const shutdown = async (): Promise<void> => {
    await Promise.all(workers.map((w) => w.close()));
    await connection.quit();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startWorker().catch((err) => {
  logger.error('Worker startup failed:', err);
  process.exit(1);
});
