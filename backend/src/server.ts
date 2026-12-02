import 'dotenv/config';
import { createApp } from './app';
import { config } from './config';
import { logger } from './config/logger';
import { connectDatabase, disconnectDatabase } from './database/client';
import { initializeQueues, closeQueues } from './jobs/queue';

async function bootstrap(): Promise<void> {
  try {
    // Connect to database
    await connectDatabase();

    // Initialize background job queues
    await initializeQueues();

    // Create and start Express app
    const app = createApp();
    const server = app.listen(config.PORT, () => {
      logger.info(`🚀 EnterpriseX API running on port ${config.PORT} [${config.NODE_ENV}]`);
      logger.info(`📋 API docs available at http://localhost:${config.PORT}/api/v1/docs`);
    });

    // Graceful shutdown
    const shutdown = async (signal: string): Promise<void> => {
      logger.info(`${signal} received. Starting graceful shutdown...`);
      server.close(async () => {
        try {
          await closeQueues();
          await disconnectDatabase();
          logger.info('Graceful shutdown complete');
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown:', error);
          process.exit(1);
        }
      });
      // Force exit after 30 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 30000);
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception:', error);
      process.exit(1);
    });
    process.on('unhandledRejection', (reason) => {
      logger.error('Unhandled Rejection:', reason);
      process.exit(1);
    });

  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

bootstrap();
