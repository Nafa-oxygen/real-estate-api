'use strict';

const { EventEmitter } = require('node:events');
const { registerGracefulShutdown } = require('../../../src/utils/gracefulShutdown');

function setup({ closeError, cleanup = jest.fn().mockResolvedValue() } = {}) {
  const processRef = new EventEmitter();
  processRef.exit = jest.fn();
  const server = { close: jest.fn((callback) => callback(closeError)) };
  const logger = { info: jest.fn(), error: jest.fn(), fatal: jest.fn() };
  const lifecycle = { shuttingDown: false };
  const { shutdown } = registerGracefulShutdown({
    server,
    logger,
    cleanup,
    lifecycle,
    processRef,
    timeoutMs: 1000,
  });
  return { processRef, server, logger, cleanup, lifecycle, shutdown };
}

describe('registerGracefulShutdown', () => {
  test('closes the server, runs cleanup and exits with 0', async () => {
    const ctx = setup();
    await ctx.shutdown('SIGTERM');
    expect(ctx.lifecycle.shuttingDown).toBe(true);
    expect(ctx.server.close).toHaveBeenCalled();
    expect(ctx.cleanup).toHaveBeenCalled();
    expect(ctx.processRef.exit).toHaveBeenCalledWith(0);
  });

  test('runs only once even if several signals arrive', async () => {
    const ctx = setup();
    await Promise.all([ctx.shutdown('SIGTERM'), ctx.shutdown('SIGINT')]);
    expect(ctx.cleanup).toHaveBeenCalledTimes(1);
  });

  test('exits with 1 when closing fails', async () => {
    const ctx = setup({ closeError: new Error('close failed') });
    await ctx.shutdown('SIGTERM');
    expect(ctx.logger.error).toHaveBeenCalled();
    expect(ctx.processRef.exit).toHaveBeenCalledWith(1);
  });

  test('reacts to SIGTERM and to fatal process errors', async () => {
    const ctx = setup();
    ctx.processRef.emit('SIGTERM');
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.processRef.exit).toHaveBeenCalledWith(0);

    const other = setup();
    other.processRef.emit('uncaughtException', new Error('boom'));
    await new Promise((resolve) => setImmediate(resolve));
    expect(other.logger.fatal).toHaveBeenCalled();
    expect(other.processRef.exit).toHaveBeenCalledWith(1);
  });

  test('handles unhandled promise rejections and SIGINT', async () => {
    const ctx = setup();
    ctx.processRef.emit('unhandledRejection', new Error('rejected'));
    await new Promise((resolve) => setImmediate(resolve));
    expect(ctx.logger.fatal).toHaveBeenCalled();
    expect(ctx.processRef.exit).toHaveBeenCalledWith(1);

    const other = setup();
    other.processRef.emit('SIGINT');
    await new Promise((resolve) => setImmediate(resolve));
    expect(other.processRef.exit).toHaveBeenCalledWith(0);
  });

  test('forces exit when cleanup hangs past the timeout', async () => {
    jest.useFakeTimers();
    const ctx = setup({ cleanup: () => new Promise(() => {}) });
    ctx.shutdown('SIGTERM');
    await Promise.resolve();
    jest.advanceTimersByTime(1500);
    expect(ctx.processRef.exit).toHaveBeenCalledWith(1);
    jest.useRealTimers();
  });
});
