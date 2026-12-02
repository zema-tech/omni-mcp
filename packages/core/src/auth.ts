/**
 * Authentication — API keys, OAuth (state/CSRF, code exchange, refresh, revoke),
 * encrypted secret vault.
 */

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { AccountStore, type AccountInfo } from "./accounts.js";
import { OAuthStateStore } from "./oauth-state.js";
import { defaultPath } from "./persist.js";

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

function deriveKey(passphrase: string): Buffer {
  return scryptSync(passphrase, "omnimcp-vault-v1", 32);
}

function parseVaultKey(raw: string): Buffer {
  if (/^[0-9a-fA-F]{64}$/.test(raw)) return Buffer.from(raw, "hex");
  try {
    const b = Buffer.from(raw, "base64");
    if (b.length === 32) return b;
  } catch {
    /* */
  }
  return deriveKey(raw);
}

export class SecretVault {
  private key: Buffer | null;
  private filePath?: string;
  private data = new Map<string, string>();

  constructor(opts?: { key?: string; filePath?: string }) {
    const keySrc = opts?.key ?? process.env.OMNIMCP_VAULT_KEY;
    this.key = keySrc ? parseVaultKey(keySrc) : null;
    this.filePath =
      opts?.filePath ??
      process.env.OMNIMCP_VAULT_PATH ??
      defaultPath("vault.json");
    this.load();
  }

  get enabled(): boolean {
    return !!this.key;
  }

  private load() {
    if (!this.filePath || !existsSync(this.filePath)) return;
    try {
      const raw = JSON.parse(readFileSync(this.filePath, "utf8")) as Record<
        string,
        string
      >;
      for (const [k, v] of Object.entries(raw)) this.data.set(k, v);
    } catch {
      /* */
    }
  }

  private persist() {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true, mode: 0o700 });
    const obj: Record<string, string> = {};
    for (const [k, v] of this.data) obj[k] = v;
    writeFileSync(this.filePath, JSON.stringify(obj, null, 2), { mode: 0o600 });
  }

  private encrypt(plain: string): string {
    if (!this.key) return plain;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1:${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
  }

  private decrypt(blob: string): string {
    if (!this.key || !blob.startsWith("v1:")) return blob;
    const [, ivB64, tagB64, dataB64] = blob.split(":");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key,
      Buffer.from(ivB64, "base64"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  }

  setSecrets(id: string, secrets: Record<string, string>): void {
    this.data.set(id, this.encrypt(JSON.stringify(secrets)));
    this.persist();
  }

  getSecrets(id: string): Record<string, string> | null {
    const blob = this.data.get(id);
    if (!blob) return null;
    try {
      return JSON.parse(this.decrypt(blob)) as Record<string, string>;
    } catch {
      return null;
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
    const info = this.accounts.link({
      userId: input.userId,
      provider: input.provider,
      authMethod: "api_key",
      label: input.label,
      secrets: input.secrets,
    });
    this.vault.setSecrets(info.id, input.secrets);
    return info;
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

    const info = this.accounts.link({
      userId: input.userId,
      provider: input.provider,
      authMethod: "oauth",
      label: input.label,
      secrets,
    });
    this.vault.setSecrets(info.id, secrets);
    return info;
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
