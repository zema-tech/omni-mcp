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
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { dirname, join } from "node:path";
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


// ── Encrypted-at-rest helpers (AES-256-GCM) ────────────────────────────────
// Key source, in order: explicit key / OMNIMCP_VAULT_KEY, else a generated
// local key file (0600) next to the data file. The local key file stops
// plaintext secrets sitting in accounts.json/vault.json (backups, accidental
// sharing of one file); it does NOT protect against someone who can read the
// whole data directory. Set OMNIMCP_VAULT_KEY (64-hex, base64-32, or a
// passphrase) for a key that never touches disk.

function parseVaultKey(raw: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  try {
    const b = Buffer.from(raw, "base64");
    if (b.length === 32) return b;
  } catch {
    /* fall through to passphrase */
  }
  return scryptSync(raw, "omnimcp-vault-v1", 32);
}

export function resolveVaultKey(opts: {
  key?: string;
  /** Data file the key protects; local key file lives beside it. */
  dataFilePath: string;
  keyPath?: string;
}): Buffer {
  const explicit = opts.key ?? process.env.OMNIMCP_VAULT_KEY;
  if (explicit) return parseVaultKey(explicit);
  const keyPath =
    opts.keyPath ??
    process.env.OMNIMCP_VAULT_KEY_PATH ??
    join(dirname(opts.dataFilePath), "vault.key");
  if (existsSync(keyPath)) {
    const raw = readFileSync(keyPath, "utf8").trim();
    if (raw) return parseVaultKey(raw);
  }
  ensureDir(dirname(keyPath));
  const generated = randomBytes(32).toString("hex");
  writeFileSync(keyPath, generated + "\n", { mode: 0o600 });
  return Buffer.from(generated, "hex");
}

export function encryptString(key: Buffer, plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

export function isEncryptedString(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("v1:");
}

/** Throws on wrong key / tampered data — callers must fail closed. */
export function decryptString(key: Buffer, blob: string): string {
  if (!isEncryptedString(blob)) {
    throw new Error("Value is not in encrypted v1 format");
  }
  const [, ivB64, tagB64, dataB64] = blob.split(":");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataB64, "base64")),
    decipher.final(),
  ]).toString("utf8");
}
