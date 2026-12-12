/**
 * Authentication — API keys, OAuth (state/CSRF, code exchange, refresh, revoke),
 * encrypted secret vault.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { AccountStore, type AccountInfo } from "./accounts.js";
import { OAuthStateStore } from "./oauth-state.js";
import {
  defaultPath,
  resolveVaultKey,
  encryptString,
  decryptString,
  isEncryptedString,
} from "./persist.js";

export interface OAuthAppConfig {
  provider: string;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  redirectUri?: string;
  revokeUrl?: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenType?: string;
  scope?: string;
}

export const OAUTH_PRESETS: Record<
  string,
  Omit<OAuthAppConfig, "clientId" | "clientSecret">
> = {
  google: {
    provider: "google",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    revokeUrl: "https://oauth2.googleapis.com/revoke",
    scopes: [
      "https://www.googleapis.com/auth/gmail.modify",
      "https://www.googleapis.com/auth/drive",
    ],
    redirectUri: "http://127.0.0.1:8787/callback",
  },
  github: {
    provider: "github",
    authorizeUrl: "https://github.com/login/oauth/authorize",
    tokenUrl: "https://github.com/login/oauth/access_token",
    scopes: ["repo", "read:org"],
    redirectUri: "http://127.0.0.1:8787/callback",
  },
  slack: {
    provider: "slack",
    authorizeUrl: "https://slack.com/oauth/v2/authorize",
    tokenUrl: "https://slack.com/api/oauth.v2.access",
    scopes: ["channels:read", "chat:write", "users:read"],
    redirectUri: "http://127.0.0.1:8787/callback",
  },
};

/**
 * Encrypted secret vault (AES-256-GCM, always on). Account secrets live in
 * AccountStore, already encrypted — this vault is a standalone store for
 * callers that need one, not a second copy of account credentials.
 * Legacy plaintext vault.json entries are re-encrypted on first load.
 */
export class SecretVault {
  private key: Buffer;
  private filePath: string;
  private data = new Map<string, string>();

  constructor(opts?: { key?: string; filePath?: string; keyPath?: string }) {
    this.filePath =
      opts?.filePath ??
      process.env.OMNIMCP_VAULT_PATH ??
      defaultPath("vault.json");
    this.key = resolveVaultKey({
      key: opts?.key,
      dataFilePath: this.filePath,
      keyPath: opts?.keyPath,
    });
    this.load();
  }

  /** Always true: encryption is no longer optional. */
  get enabled(): boolean {
    return true;
  }

  private load() {
    if (!existsSync(this.filePath)) return;
    let raw: Record<string, string>;
    try {
      raw = JSON.parse(readFileSync(this.filePath, "utf8")) as Record<
        string,
        string
      >;
    } catch {
      throw new Error(
        `Vault file ${this.filePath} is not valid JSON; refusing to overwrite it.`,
      );
    }
    let migrated = false;
    for (const [k, v] of Object.entries(raw)) {
      if (isEncryptedString(v)) {
        this.data.set(k, v);
      } else {
        // Legacy plaintext entry: encrypt it now, persist below.
        this.data.set(k, encryptString(this.key, v));
        migrated = true;
      }
    }
    if (migrated) this.persist();
  }

  private persist() {
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const obj: Record<string, string> = {};
    for (const [k, v] of this.data) obj[k] = v;
    writeFileSync(this.filePath, JSON.stringify(obj, null, 2), { mode: 0o600 });
  }

  setSecrets(id: string, secrets: Record<string, string>): void {
    this.data.set(id, encryptString(this.key, JSON.stringify(secrets)));
    this.persist();
  }

  /** Throws on wrong key instead of silently returning nothing. */
  getSecrets(id: string): Record<string, string> | null {
    const blob = this.data.get(id);
    if (!blob) return null;
    try {
      return JSON.parse(decryptString(this.key, blob)) as Record<
        string,
        string
      >;
    } catch {
      throw new Error(
        `Cannot decrypt vault entry "${id}": wrong OMNIMCP_VAULT_KEY or corrupted vault file.`,
      );
    }
  }

  delete(id: string): boolean {
    const ok = this.data.delete(id);
    if (ok) this.persist();
    return ok;
  }
}

function parseTokenResponse(data: Record<string, unknown>): TokenSet {
  // Slack oauth.v2 nests access_token sometimes at top level still
  const access =
    data.access_token ??
    (data.authed_user as { access_token?: string } | undefined)?.access_token;
  return {
    accessToken: String(access ?? ""),
    refreshToken: data.refresh_token ? String(data.refresh_token) : undefined,
    expiresAt: data.expires_in
      ? Date.now() + Number(data.expires_in) * 1000
      : undefined,
    tokenType: data.token_type ? String(data.token_type) : "Bearer",
    scope: data.scope ? String(data.scope) : undefined,
  };
}

export class AuthManager {
  private accounts: AccountStore;
  private vault: SecretVault;
  private oauthConfigs = new Map<string, OAuthAppConfig>();
  private stateStore: OAuthStateStore;

  constructor(opts?: {
    accounts?: AccountStore;
    vault?: SecretVault;
    stateStore?: OAuthStateStore;
  }) {
    this.accounts = opts?.accounts ?? new AccountStore();
    this.vault = opts?.vault ?? new SecretVault();
    this.stateStore = opts?.stateStore ?? new OAuthStateStore();
  }

  get accountStore(): AccountStore {
    return this.accounts;
  }

  get secretVault(): SecretVault {
    return this.vault;
  }

  configureOAuth(config: OAuthAppConfig): void {
    this.oauthConfigs.set(config.provider, config);
  }

  configureOAuthFromPreset(
    provider: string,
    clientId: string,
    clientSecret: string,
    extra?: Partial<OAuthAppConfig>,
  ): void {
    const preset = OAUTH_PRESETS[provider];
    if (!preset) throw new Error(`No OAuth preset for "${provider}"`);
    this.configureOAuth({
      ...preset,
      ...extra,
      provider,
      clientId,
      clientSecret,
    });
  }

  getOAuthConfig(provider: string): OAuthAppConfig | undefined {
    return this.oauthConfigs.get(provider);
  }

  /** Start OAuth: persist CSRF state bound to userId */
  beginOAuth(
    provider: string,
    userId: string,
  ): { url: string; state: string } {
    const cfg = this.oauthConfigs.get(provider);
    if (!cfg) throw new Error(`OAuth not configured for "${provider}"`);
    const pending = this.stateStore.create({ provider, userId });
    const u = new URL(cfg.authorizeUrl);
    u.searchParams.set("client_id", cfg.clientId);
    u.searchParams.set("redirect_uri", cfg.redirectUri ?? "");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", cfg.scopes.join(" "));
    u.searchParams.set("state", pending.state);
    u.searchParams.set("access_type", "offline");
    u.searchParams.set("prompt", "consent");
    return { url: u.toString(), state: pending.state };
  }

  /** @deprecated use beginOAuth(provider, userId) */
  buildAuthorizeUrl(
    provider: string,
    state?: string,
  ): { url: string; state: string } {
    if (state) {
      const cfg = this.oauthConfigs.get(provider);
      if (!cfg) throw new Error(`OAuth not configured for "${provider}"`);
      const u = new URL(cfg.authorizeUrl);
      u.searchParams.set("client_id", cfg.clientId);
      u.searchParams.set("redirect_uri", cfg.redirectUri ?? "");
      u.searchParams.set("response_type", "code");
      u.searchParams.set("scope", cfg.scopes.join(" "));
      u.searchParams.set("state", state);
      return { url: u.toString(), state };
    }
    return this.beginOAuth(provider, "anonymous");
  }

  async exchangeCode(provider: string, code: string): Promise<TokenSet> {
    const cfg = this.oauthConfigs.get(provider);
    if (!cfg) throw new Error(`OAuth not configured for "${provider}"`);
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      code,
      grant_type: "authorization_code",
      redirect_uri: cfg.redirectUri ?? "",
    });
    const res = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body,
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Token exchange failed: ${JSON.stringify(data)}`);
    return parseTokenResponse(data);
  }

  /**
   * Complete OAuth: validate state → exchange code → link account for state.userId
   */
  async completeOAuth(input: {
    state: string;
    code: string;
    label?: string;
  }): Promise<{ account: AccountInfo; tokens: TokenSet; userId: string }> {
    const pending = this.stateStore.take(input.state);
    if (!pending) throw new Error("Invalid or expired OAuth state");
    const tokens = await this.exchangeCode(pending.provider, input.code);
    if (!tokens.accessToken) throw new Error("No access_token in response");
    const account = this.linkOAuthTokens({
      userId: pending.userId,
      provider: pending.provider,
      tokens,
      label: input.label,
    });
    return { account, tokens, userId: pending.userId };
  }

  async refreshAccessToken(
    provider: string,
    refreshToken: string,
  ): Promise<TokenSet> {
    const cfg = this.oauthConfigs.get(provider);
    if (!cfg) throw new Error(`OAuth not configured for "${provider}"`);
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    });
    const res = await fetch(cfg.tokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body,
    });
    const data = (await res.json()) as Record<string, unknown>;
    if (!res.ok) throw new Error(`Refresh failed: ${JSON.stringify(data)}`);
    const tokens = parseTokenResponse(data);
    // keep old refresh if provider did not rotate
    if (!tokens.refreshToken) tokens.refreshToken = refreshToken;
    return tokens;
  }

  /** Refresh and update linked account secrets */
  async refreshAccount(
    userId: string,
    accountId: string,
  ): Promise<AccountInfo> {
    const secrets = this.accounts.resolveSecrets(userId, accountId);
    if (!secrets) throw new Error("Account not found");
    const info = this.accounts.get(userId, accountId);
    if (!info) throw new Error("Account not found");
    const refresh =
      secrets.REFRESH_TOKEN ??
      secrets.GOOGLE_REFRESH_TOKEN ??
      secrets.refresh_token;
    if (!refresh) throw new Error("No refresh token on account");
    const tokens = await this.refreshAccessToken(info.provider, refresh);
    return this.linkOAuthTokens({
      userId,
      provider: info.provider,
      tokens,
      label: info.label,
      // link creates new — update existing via accountId path
    });
  }

  async revokeToken(provider: string, token: string): Promise<void> {
    const cfg = this.oauthConfigs.get(provider);
    const url =
      cfg?.revokeUrl ??
      (provider === "google"
        ? "https://oauth2.googleapis.com/revoke"
        : undefined);
    if (!url) {
      // best-effort local revoke only
      return;
    }
    await fetch(`${url}?token=${encodeURIComponent(token)}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
    });
  }

  /** Revoke remote token (if possible) + clear local account */
  async revokeAccount(userId: string, accountId: string): Promise<boolean> {
    const secrets = this.accounts.resolveSecrets(userId, accountId);
    const info = this.accounts.get(userId, accountId);
    if (secrets && info) {
      const token =
        secrets.ACCESS_TOKEN ??
        secrets.GITHUB_TOKEN ??
        secrets.GOOGLE_ACCESS_TOKEN ??
        Object.values(secrets)[0];
      if (token) {
        try {
          await this.revokeToken(info.provider, token);
        } catch {
          /* local revoke still proceeds */
        }
      }
    }
    this.vault.delete(accountId);
    return this.accounts.revoke(userId, accountId);
  }

  linkApiKey(input: {
    userId: string;
    provider: string;
    label?: string;
    secrets: Record<string, string>;
  }): AccountInfo {
    // AccountStore persists secrets encrypted; no second vault copy.
    return this.accounts.link({
      userId: input.userId,
      provider: input.provider,
      authMethod: "api_key",
      label: input.label,
      secrets: input.secrets,
    });
  }

  linkOAuthTokens(input: {
    userId: string;
    provider: string;
    tokens: TokenSet;
    label?: string;
    envMap?: Record<string, string>;
  }): AccountInfo {
    const defaults: Record<string, Record<string, string>> = {
      google: {
        accessToken: "GOOGLE_ACCESS_TOKEN",
        refreshToken: "GOOGLE_REFRESH_TOKEN",
      },
      github: { accessToken: "GITHUB_TOKEN" },
      slack: { accessToken: "SLACK_BOT_TOKEN" },
    };
    const map =
      input.envMap ??
      defaults[input.provider] ?? {
        accessToken: `${input.provider.toUpperCase()}_TOKEN`,
      };
    const secrets: Record<string, string> = {};
    if (input.tokens.accessToken && map.accessToken) {
      secrets[map.accessToken] = input.tokens.accessToken;
    }
    if (input.tokens.refreshToken && map.refreshToken) {
      secrets[map.refreshToken] = input.tokens.refreshToken;
    }
    secrets.ACCESS_TOKEN = input.tokens.accessToken;
    if (input.tokens.refreshToken) {
      secrets.REFRESH_TOKEN = input.tokens.refreshToken;
    }

    return this.accounts.link({
      userId: input.userId,
      provider: input.provider,
      authMethod: "oauth",
      label: input.label,
      secrets,
    });
  }

  listAccounts(userId: string, provider?: string): AccountInfo[] {
    return this.accounts.list(userId, provider);
  }

  unlink(userId: string, accountId: string): boolean {
    this.vault.delete(accountId);
    return this.accounts.unlink(userId, accountId);
  }
}

export const defaultAuth = new AuthManager();
