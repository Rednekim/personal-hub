import * as Sentry from "@sentry/nextjs";

export type LogLevel = "debug" | "info" | "warn" | "error";

export type LogContext = Record<string, unknown>;

export interface LogSink {
  debug: (line: string) => void;
  info: (line: string) => void;
  warn: (line: string) => void;
  error: (line: string) => void;
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|authorization|cookie|apikey|api_key/i;

/** Drops the bound parameters that Drizzle appends to query error messages. */
function cleanMessage(message: string): string {
  return message.split("\nparams:")[0] ?? "";
}

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 8) {
    return "[TRUNCATED]";
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: cleanMessage(value.message),
      code: "code" in value ? value.code : undefined,
      cause: value.cause === undefined ? undefined : sanitizeValue(value.cause, depth + 1),
    };
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (value !== null && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      clean[key] = SENSITIVE_KEY_PATTERN.test(key) ? "[REDACTED]" : sanitizeValue(entry, depth + 1);
    }
    return clean;
  }
  return value;
}

/** Copies an error without query parameters, so it can leave the app. */
function toReportableError(error: Error, depth = 0): Error {
  const message = cleanMessage(error.message);
  const cause =
    depth < 8 && error.cause instanceof Error
      ? toReportableError(error.cause, depth + 1)
      : undefined;
  const clean = new Error(message, { cause });
  clean.name = error.name;
  // A stack starts with the message, so the raw one must be replaced there too.
  clean.stack = error.stack?.includes(error.message)
    ? error.stack.replace(error.message, () => message)
    : `${error.name}: ${message}`;
  if ("code" in error) {
    Object.assign(clean, { code: error.code });
  }
  return clean;
}

export type CaptureError = (error: Error, message: string) => void;

const reportToSentry: CaptureError = (error, message) => {
  Sentry.captureException(error, { extra: { event: message } });
};

const defaultSink: LogSink = {
  debug: (line) => console.debug(line),
  info: (line) => console.log(line),
  warn: (line) => console.warn(line),
  error: (line) => console.error(line),
};

export interface StructuredLogger {
  debug: (message: string, context?: LogContext) => void;
  info: (message: string, context?: LogContext) => void;
  warn: (message: string, context?: LogContext) => void;
  error: (message: string, context?: LogContext) => void;
}

/**
 * Creates a single-line JSON logger with recursive redaction of sensitive keys.
 * Errors passed to `error` are also handed to `captureError`, cleaned.
 */
export function createLogger(
  sink: LogSink = defaultSink,
  captureError: CaptureError = reportToSentry,
): StructuredLogger {
  const emit = (level: LogLevel, message: string, context?: LogContext): void => {
    const sanitizedContext =
      context !== undefined ? (sanitizeValue(context) as Record<string, unknown>) : {};
    const payload = {
      timestamp: new Date().toISOString(),
      level,
      message,
      ...sanitizedContext,
    };
    sink[level](JSON.stringify(payload));
  };

  return {
    debug: (message, context) => emit("debug", message, context),
    info: (message, context) => emit("info", message, context),
    warn: (message, context) => emit("warn", message, context),
    error: (message, context) => {
      emit("error", message, context);
      for (const value of Object.values(context ?? {})) {
        if (value instanceof Error) {
          captureError(toReportableError(value), message);
        }
      }
    },
  };
}

export const logger = createLogger();
