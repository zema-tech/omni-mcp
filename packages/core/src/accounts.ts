/**
 * Accounts — connect credentials once, reuse across sessions.
 *
 * Inspired by Executor (Account / Provider / Account slot) and Composio (connected accounts).
 * Secrets are NEVER returned to the agent or LLM context — only injected into MCP server env.
 */

export type AuthMethod = "api_key" | "oauth" | "bearer" | "custom";

export interface AccountRequirement {
  /** Slot name on the app, e.g. "e2b" or "github" */
  name: string;
  /** Provider id this slot expects */
  provider: string;
  authMethod: AuthMethod;
  /** Env var name(s) injected into the MCP server process */
  envKeys: string[];
  optional?: boolean;
  description?: string;
}

export interface AccountRecord {
  id: string;
  /** Owner user id */
  userId: string;
  provider: string;
  authMethod: AuthMethod;
  label?: string;
  /** Opaque secrets — never serialize to agent-facing APIs */
  secrets: Record<string, string>;
  createdAt: string;
  updatedAt: string;
}

/** Public view without secrets */
export interface AccountInfo {
  id: string;
  userId: string;
  provider: string;
  authMethod: AuthMethod;
  label?: string;
  createdAt: string;
  updatedAt: string;
  /** Which secret keys are present (names only) */
  secretKeys: string[];
}

export interface LinkAccountInput {
  userId: string;
  provider: string;
  authMethod?: AuthMethod;
  label?: string;
  /** e.g. { E2B_API_KEY: "e2b_xxx" } */
  secrets: Record<string, string>;
  /** If set, update this account instead of creating */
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
  };
}

/**
 * In-memory account store (swap for DB / encrypted file later).
 * Scoped by userId — one user never sees another's accounts.
 */
export class AccountStore {
  private byId = new Map<string, AccountRecord>();

  link(input: LinkAccountInput): AccountInfo {
    const now = new Date().toISOString();
    if (input.accountId) {
      const existing = this.byId.get(input.accountId);
      if (!existing || existing.userId !== input.userId) {
        throw new Error(`Account ${input.accountId} not found for user`);
      }
      existing.secrets = { ...existing.secrets, ...input.secrets };
      existing.label = input.label ?? existing.label;
      existing.updatedAt = now;
      this.byId.set(existing.id, existing);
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
    return toInfo(record);
  }

  list(userId: string, provider?: string): AccountInfo[] {
    return [...this.byId.values()]
      .filter((a) => a.userId === userId && (!provider || a.provider === provider))
      .map(toInfo);
  }

  get(userId: string, accountId: string): AccountInfo | null {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId) return null;
    return toInfo(a);
  }

  /** Internal: resolve secrets for injection (never expose via Session public API) */
  resolveSecrets(userId: string, accountId: string): Record<string, string> | null {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId) return null;
    return { ...a.secrets };
  }

  /**
   * Pick the newest account for a provider, or a specific accountId.
   * Returns env map to merge into MCP server config.
   */
  envForProvider(
    userId: string,
    provider: string,
    accountId?: string,
  ): Record<string, string> {
    if (accountId) {
      return this.resolveSecrets(userId, accountId) ?? {};
    }
    const matches = [...this.byId.values()]
      .filter((a) => a.userId === userId && a.provider === provider)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    if (!matches.length) return {};
    return { ...matches[0].secrets };
  }

  unlink(userId: string, accountId: string): boolean {
    const a = this.byId.get(accountId);
    if (!a || a.userId !== userId) return false;
    this.byId.delete(accountId);
    return true;
  }
}

/** Default singleton for process-local use */
export const defaultAccountStore = new AccountStore();
