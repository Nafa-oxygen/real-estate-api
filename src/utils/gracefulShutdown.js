'use strict';

/**
 * Twelve-Factor, factor IX (Disposability): on SIGTERM/SIGINT the process stops
 * accepting new connections, lets in-flight requests finish, closes database
 * pools and exits. A timer forces the exit if cleanup hangs.
 */
function registerGracefulShutdown({
  server,
  logger,
  cleanup,
  timeoutMs = 10000,
  lifecycle = { shuttingDown: false },
  processRef = process,
}) {
  async function shutdown(reason, exitCode = 0) {
    if (lifecycle.shuttingDown) return;
    lifecycle.shuttingDown = true;
    logger.info({ reason }, 'Graceful shutdown started');

    const forceExitTimer = setTimeout(() => {
      logger.error({ timeoutMs }, 'Graceful shutdown timed out, forcing exit');
      processRef.exit(1);
    }, timeoutMs);
    if (typeof forceExitTimer.unref === 'function') forceExitTimer.unref();

    try {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
      logger.info('HTTP server closed');
      await cleanup();
      logger.info('Graceful shutdown completed');
      clearTimeout(forceExitTimer);
      processRef.exit(exitCode);
    } catch (error) {
      logger.error({ err: error }, 'Error during graceful shutdown');
      clearTimeout(forceExitTimer);
      processRef.exit(1);
    }
  }

  processRef.on('SIGTERM', () => shutdown('SIGTERM'));
  processRef.on('SIGINT', () => shutdown('SIGINT'));
  processRef.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    shutdown('unhandledRejection', 1);
  });
  processRef.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception');
    shutdown('uncaughtException', 1);
  });

  return { shutdown };
}

module.exports = { registerGracefulShutdown };
