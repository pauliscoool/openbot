import { describe, expect, it } from 'vitest';
import { loadConfig } from './index.js';

describe('config validation', () => {
  it('fails fast without a database URL', () => {
    expect(() =>
      loadConfig({
        OPENBOT_SECRET_KEY: 'dev-insecure-change-me',
        OPENBOT_REDIS_URL: 'redis://localhost:6379',
      } as NodeJS.ProcessEnv),
    ).toThrow(/OPENBOT_DATABASE_URL/);
  });

  it('rejects short secrets', () => {
    expect(() =>
      loadConfig({
        OPENBOT_SECRET_KEY: 'short',
        OPENBOT_DATABASE_URL: 'postgres://openbot:openbot@localhost:5432/openbot',
        OPENBOT_REDIS_URL: 'redis://localhost:6379',
      } as NodeJS.ProcessEnv),
    ).toThrow(/OPENBOT_SECRET_KEY/);
  });

  it('allows desktop inline queue without Redis', () => {
    const cfg = loadConfig({
      OPENBOT_SECRET_KEY: 'dev-insecure-change-me',
      OPENBOT_DATABASE_URL: 'postgres://openbot:openbot@127.0.0.1:45432/openbot',
      OPENBOT_QUEUE_DRIVER: 'inline',
      OPENBOT_DESKTOP: 'true',
    } as NodeJS.ProcessEnv);
    expect(cfg.OPENBOT_QUEUE_DRIVER).toBe('inline');
    expect(cfg.OPENBOT_DESKTOP).toBe(true);
  });
});
