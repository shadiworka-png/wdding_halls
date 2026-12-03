import { formatLogLine, type LogFields, type LogLevel } from "@/lib/observability/log-format";

/**
 * Server logger: JSON lines on stdout / stderr. Set LOG_LEVEL (debug, info,
 * warn, error; default info) to filter.
 */
const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };

function enabled(level: LogLevel): boolean {
  const min = (process.env.LOG_LEVEL as LogLevel | undefined) ?? "info";
  return ORDER[level] >= (ORDER[min] ?? ORDER.info);
}

function write(level: LogLevel, msg: string, fields?: LogFields) {
  if (!enabled(level)) return;
  const line = formatLogLine(level, msg, fields);
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: LogFields) => write("debug", msg, fields),
  info: (msg: string, fields?: LogFields) => write("info", msg, fields),
  warn: (msg: string, fields?: LogFields) => write("warn", msg, fields),
  error: (msg: string, fields?: LogFields) => write("error", msg, fields),
};
