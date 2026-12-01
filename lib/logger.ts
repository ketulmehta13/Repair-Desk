import "server-only";

type Level = "debug" | "info" | "warn" | "error";
type Fields = Record<string, unknown>;

/**
 * Minimal structured logger: one JSON object per line, which Vercel's log
 * drains (and most log platforms) index without extra config.
 */
function write(level: Level, msg: string, fields?: Fields) {
  const entry = {
    level,
    msg,
    time: new Date().toISOString(),
    ...fields,
  };
  const line = JSON.stringify(entry, (_key, value) =>
    value instanceof Error ? { name: value.name, message: value.message, stack: value.stack } : value,
  );
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const logger = {
  debug: (msg: string, fields?: Fields) => {
    if (process.env.NODE_ENV !== "production") write("debug", msg, fields);
  },
  info: (msg: string, fields?: Fields) => write("info", msg, fields),
  warn: (msg: string, fields?: Fields) => write("warn", msg, fields),
  error: (msg: string, fields?: Fields) => write("error", msg, fields),
};
