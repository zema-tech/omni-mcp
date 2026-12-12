/**
 * Accounts — credentials scoped by userId; secrets never in agent context.
 * File persistence is always encrypted at rest (AES-256-GCM, see persist.ts):
 * accounts.json never contains plaintext secrets. Legacy plaintext files are
 * migrated to the encrypted format on first load, in place.
 */

import { existsSync, readFileSync } from "node:fs";
import {
  defaultPath,
  writeJsonFile,
  resolveVaultKey,
  encryptString,
  decryptString,
  isEncryptedString,
} from "./persist.js";

export type AuthMethod = "api_key" | "oauth" | "bearer" | "custom";

export interface AccountRequirement {
  name: string;
  provider: string;
  authMethod: AuthMethod;
  envKeys: string[];
  optional?: boolean;
  description?: string;
}

export interface AccountRecord {
  id: string;
  userId: string;
  provider: string;
  authMethod: AuthMethod;
  label?: string;
  secrets: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  revokedAt?: string;
}

export interface AccountInfo {
  id: string;
  userId: string;
  provider: string;
  authMethod: AuthMethod;
  label?: string;
  createdAt: string;
  updatedAt: string;
  secretKeys: string[];
  revoked?: boolean;
}

export interface LinkAccountInput {
  userId: string;
  provider: string;
  authMethod?: AuthMethod;
  label?: string;
  secrets: Record<string, string>;
  accountId?: string;
}

function toInfo(a: AccountRecord): AccountInfo {
  return {
    id: a.id,
    userId: a.userId,
    provider: a.provider,
    authMethod: a.authMethod,
    label: a.label,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
    secretKeys: Object.keys(a.secrets),
    revoked: !!a.revokedAt,
  };
}

interface StoredAccountRecord extends Omit<AccountRecord, "secrets"> {
  /** AES-256-GCM blob of the JSON secrets object — never plaintext. */
  secrets: string;
}

export class AccountStore {
  private byId = new Map<string, AccountRecord>();
  private filePath?: string;
  private vaultKey?: Buffer;

  constructor(opts?: {
    filePath?: string | false;
    vaultKey?: string;
    vaultKeyPath?: string;
  }) {
    if (opts?.filePath === false) {
      this.filePath = undefined;
    } else {
      this.filePath =
        opts?.filePath ??
        process.env.OMNIMCP_ACCOUNTS_PATH ??
        defaultPath("accounts.json");
      this.vaultKey = resolveVaultKey({
        key: opts?.vaultKey,
        dataFilePath: this.filePath,
        keyPath: opts?.vaultKeyPath,
      });
      this.load();
    }
  }

  private load() {
    if (!this.filePath || !this.vaultKey) return;
    if (!existsSync(this.filePath)) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(readFileSync(this.filePath, "utf8"));
    } catch {
      throw new Error(
        `Accounts file ${this.filePath} is not valid JSON; refusing to overwrite it. Fix or move it, then re-link accounts.`,
      );
    }
    // Legacy format: bare array with plaintext secrets → migrate in place.
    // Current format: { version: 2, accounts: [...] } with encrypted secrets.
    const legacy = Array.isArray(parsed);
    const rows = (
      legacy
        ? (parsed as AccountRecord[])
        : ((parsed as { accounts?: unknown[] }).accounts ?? [])
    ) as Array<AccountRecord | StoredAccountRecord>;
    let migrated = legacy;
    for (const r of rows) {
      let secrets: Record<string, string>;
      if (isEncryptedString(r.secrets)) {
        try {
          secrets = JSON.parse(
            decryptString(this.vaultKey, r.secrets),
          ) as Record<string, string>;
        } catch {
          throw new Error(
            `Cannot decrypt accounts in ${this.filePath}: wrong OMNIMCP_VAULT_KEY or corrupted file. Refusing to overwrite; restore the right key or move the file and re-link.`,
          );
        }
      } else {
        // Plaintext secrets (legacy): keep them, re-persist encrypted below.
        secrets = { ...((r.secrets ?? {}) as Record<string, string>) };
        migrated = true;
      }
      if (!r.revokedAt) this.byId.set(r.id, { ...r, secrets });
    }
    if (migrated) this.persist();
  }

  private persist() {
    if (!this.filePath || !this.vaultKey) return;
    const accounts: StoredAccountRecord[] = [...this.byId.values()].map(
      (a) => ({
        ...a,
        secrets: encryptString(this.vaultKey!, JSON.stringify(a.secrets)),
      }),
    );
    writeJsonFile(this.filePath, { version: 2, accounts });
  }

  link(input: LinkAccountInput): AccountInfo {
    const now = new Date().toISOString();
    if (input.accountId) {
      const existing = this.byId.get(input.accountId);
      if (!existing || existing.userId !== input.userId) {
        throw new Error(`Account ${input.accountId} not found for user`);
      }
      if (existing.revokedAt) throw new Error(`Account ${input.accountId} revoked`);
      existing.secrets = { ...existing.secrets, ...input.secrets };
      existing.label = input.label ?? existing.label;
      existing.updatedAt = now;
      this.persist();
      return toInfo(existing);
    }

    const id = `acc_${input.userId}_${input.provider}_${Date.now()}`;
    const record: AccountRecord = {
      id,
      userId: input.userId,
      provider: input.provider,
      authMethod: input.authMethod ?? "api_key",
      label: input.label,
      secrets: { ...input.secrets },
      createdAt: now,
      updatedAt: now,
    };
    this.byId.set(id, record);
    this.persist();
    return toInfo(record);
  }

  list(userId: string, provider?: string): AccountInfo[] {
    return [...this.byId.values()]
      .filter(
        (a) =>
          a.userId === userId &&
          !a.revokedAt &&
          (!provider || a.provider === provider),
      )
      .map(toInfo);
  }

  get(userId: string, accountId: string): AccountInfo | null {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId || a.revokedAt) return null;
    return toInfo(a);
  }

  resolveSecrets(userId: string, accountId: string): Record<string, string> | null {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId || a.revokedAt) return null;
    return { ...a.secrets };
  }

  /**
   * Secrets for ONE provider only — never merge unrelated providers.
   * Used for per-server env isolation.
   */
  envForProvider(
    userId: string,
    provider: string,
    accountId?: string,
  ): Record<string, string> {
    if (accountId) {
      const a = this.byId.get(accountId);
      if (!a || a.userId !== userId || a.revokedAt) return {};
      if (a.provider !== provider) {
        throw new Error(
          `Account ${accountId} is provider "${a.provider}", not "${provider}"`,
        );
      }
      return { ...a.secrets };
    }
    const matches = [...this.byId.values()]
      .filter(
        (a) => a.userId === userId && a.provider === provider && !a.revokedAt,
      )
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    if (!matches.length) return {};
    return { ...matches[0].secrets };
  }

  unlink(userId: string, accountId: string): boolean {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId) return false;
    this.byId.delete(accountId);
    this.persist();
    return true;
  }

  revoke(userId: string, accountId: string): boolean {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId) return false;
    a.revokedAt = new Date().toISOString();
    a.secrets = {};
    a.updatedAt = a.revokedAt;
    this.persist();
    return true;
  }
}

export const defaultAccountStore = new AccountStore();
