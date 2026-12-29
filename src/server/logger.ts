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

/** Creates a single-line JSON logger with recursive redaction of sensitive keys. */
export function createLogger(sink: LogSink = defaultSink): StructuredLogger {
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
    error: (message, context) => emit("error", message, context),
  };
}

export const logger = createLogger();
