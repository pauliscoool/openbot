import pino from 'pino';
import { getConfig } from '@openbot/config';
import { pinoRedactPaths } from '@openbot/shared';

export function createLogger(name: string) {
  const cfg = getConfig();
  return pino({
    name,
    level: cfg.OPENBOT_LOG_LEVEL,
    redact: { paths: pinoRedactPaths, remove: true },
    formatters: {
      bindings: (b) => ({ ...b, service: name }),
    },
  });
}
