/**
 * Accounts — credentials scoped by userId; secrets never in agent context.
 * Optional file persistence (encrypted via SecretVault when used through AuthManager).
 */

import { defaultPath, readJsonFile, writeJsonFile } from "./persist.js";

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

export class AccountStore {
  private byId = new Map<string, AccountRecord>();
  private filePath?: string;

  constructor(opts?: { filePath?: string | false }) {
    if (opts?.filePath === false) {
      this.filePath = undefined;
    } else {
      this.filePath =
        opts?.filePath ??
        process.env.OMNIMCP_ACCOUNTS_PATH ??
        defaultPath("accounts.json");
      this.load();
    }
  }

  private load() {
    if (!this.filePath) return;
    const rows = readJsonFile<AccountRecord[]>(this.filePath, []);
    for (const r of rows) {
      if (!r.revokedAt) this.byId.set(r.id, r);
    }
  }

  private persist() {
    if (!this.filePath) return;
    writeJsonFile(this.filePath, [...this.byId.values()]);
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
