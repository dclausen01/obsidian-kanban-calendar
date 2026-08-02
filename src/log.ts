/**
 * Logging that disappears from the production bundle.
 *
 * esbuild replaces `process.env.NODE_ENV` at build time, so `DEBUG` folds to
 * `false` and the bodies below are dropped. The plugin used to log around
 * twenty lines per render to the user's console.
 */
const DEBUG = process.env.NODE_ENV !== 'production';

const PREFIX = '[kanban-calendar]';

export function debug(...args: unknown[]): void {
  if (DEBUG) console.log(PREFIX, ...args);
}

/** Kept in production: a real failure the user may need to report. */
export function reportError(message: string, error?: unknown): void {
  console.error(`${PREFIX} ${message}`, error ?? '');
}
