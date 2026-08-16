type LogLevel = "info" | "warn" | "error" | "debug";

type LogFields = Record<string, unknown>;

function write(level: LogLevel, message: string, fields: LogFields = {}) {
  const payload = {
    level,
    message,
    timestamp: new Date().toISOString(),
    ...fields,
  };
  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }
  if (level === "warn") {
    console.warn(line);
    return;
  }
  console.log(line);
}

export const logger = {
  info: (fields: LogFields, message: string) => write("info", message, fields),
  warn: (fields: LogFields, message: string) => write("warn", message, fields),
  error: (fields: LogFields, message: string) => write("error", message, fields),
  debug: (fields: LogFields, message: string) => write("debug", message, fields),
};
