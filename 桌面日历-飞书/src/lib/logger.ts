const PREFIX = '[桌面日历]';

/** 极简日志：桌面端没有远端日志，直接打控制台，便于 devtools 排查 */
export const logger = {
  info: (...args: unknown[]): void => {
    console.info(PREFIX, ...args);
  },
  warn: (...args: unknown[]): void => {
    console.warn(PREFIX, ...args);
  },
  error: (...args: unknown[]): void => {
    console.error(PREFIX, ...args);
  },
};
