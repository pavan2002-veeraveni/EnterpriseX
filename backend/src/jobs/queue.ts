import { Queue, Worker, QueueEvents } from 'bullmq';
import IORedis from 'ioredis';
import { config } from '../config';
import { logger } from '../config/logger';

let connection: IORedis | null = null;
const queues: Queue[] = [];
const workers: Worker[] = [];
const queueEvents: QueueEvents[] = [];

export const QUEUE_NAMES = {
  NOTIFICATIONS: 'notifications',
  REPORTS: 'reports',
  INTEGRATIONS: 'integrations',
  ALERTS: 'alerts',
} as const;

export function getRedisConnection(): IORedis {
  if (!connection) {
    connection = new IORedis(config.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
    });
  }
  return connection;
}

export async function initializeQueues(): Promise<void> {
  try {
    const conn = getRedisConnection();
    
    for (const name of Object.values(QUEUE_NAMES)) {
      const queue = new Queue(name, {
        connection: conn,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: { count: 100 },
          removeOnFail: { count: 50 },
        },
      });
      queues.push(queue);
    }
    
    logger.info('✅ BullMQ queues initialized');
  } catch (error) {
    logger.error('Failed to initialize queues:', error);
    // Don't crash the server if Redis is unavailable in development
    if (config.NODE_ENV === 'production') throw error;
  }
}

export async function getQueue(name: string): Promise<Queue | undefined> {
  return queues.find((q) => q.name === name);
}

export async function addJob(
  queueName: string,
  jobType: string,
  payload: unknown,
  options?: { delay?: number; priority?: number; jobId?: string }
): Promise<void> {
  try {
    const queue = await getQueue(queueName);
    if (!queue) {
      logger.warn(`Queue '${queueName}' not found, skipping job: ${jobType}`);
      return;
    }
    await queue.add(jobType, payload, {
      ...options,
      jobId: options?.jobId,
    });
    logger.debug(`Job added to ${queueName}: ${jobType}`);
  } catch (error) {
    logger.error(`Failed to add job to ${queueName}:`, error);
  }
}

export async function closeQueues(): Promise<void> {
  for (const worker of workers) await worker.close();
  for (const qe of queueEvents) await qe.close();
  for (const queue of queues) await queue.close();
  if (connection) await connection.quit();
  logger.info('BullMQ queues closed');
}
