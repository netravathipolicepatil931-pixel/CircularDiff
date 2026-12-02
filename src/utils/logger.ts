export type LogLevel = 'info' | 'warn' | 'error';

export interface AppLogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  context?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN = /(token|password|secret|apikey|api_key|authorization|jwt|cookie)/i;
const MAX_LOG_ENTRIES = 100;
const logBuffer: AppLogEntry[] = [];

export function sanitizeLogContext(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(context)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      clean[k] = sanitizeLogContext(v as Record<string, unknown>);
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function record(level: LogLevel, scope: string, message: string, context?: Record<string, unknown>) {
  const entry: AppLogEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    level,
    scope,
    message,
    context: sanitizeLogContext(context),
  };

  logBuffer.unshift(entry);
  if (logBuffer.length > MAX_LOG_ENTRIES) {
    logBuffer.length = MAX_LOG_ENTRIES;
  }

  if (typeof console !== 'undefined') {
    const payload = entry.context ? [entry.scope, entry.message, entry.context] : [entry.scope, entry.message];
    if (level === 'error') console.error('[CircularDiff]', ...payload);
    else if (level === 'warn') console.warn('[CircularDiff]', ...payload);
    else console.info('[CircularDiff]', ...payload);
  }
}

export const logger = {
  info: (scope: string, message: string, context?: Record<string, unknown>) =>
    record('info', scope, message, context),
  warn: (scope: string, message: string, context?: Record<string, unknown>) =>
    record('warn', scope, message, context),
  error: (scope: string, message: string, context?: Record<string, unknown>) =>
    record('error', scope, message, context),
  getEntries: (): AppLogEntry[] => [...logBuffer],
  clear: () => {
    logBuffer.length = 0;
  },
};
