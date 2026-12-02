/**
 * Shared persistence helpers for accounts, connectors, sessions, oauth.
 * Default data dir: OMNIMCP_DATA_DIR or ~/.omnimcp
 */

import {
  readFileSync,
  writeFileSync,
  existsSync,
  mkdirSync,
  renameSync,
} from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

export function dataDir(): string {
  return (
    process.env.OMNIMCP_DATA_DIR ??
    join(homedir(), ".omnimcp")
  );
}

export function ensureDir(path: string): void {
  mkdirSync(path, { recursive: true, mode: 0o700 });
}

export function readJsonFile<T>(path: string, fallback: T): T {
  if (!existsSync(path)) return fallback;
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch {
    return fallback;
  }
}

/** Atomic-ish write: temp file then rename */
export function writeJsonFile(path: string, data: unknown): void {
  ensureDir(join(path, ".."));
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
  renameSync(tmp, path);
}

export function defaultPath(name: string): string {
  return join(dataDir(), name);
}
