/**
 * Authentication — API keys, OAuth client config, encrypted secret vault.
 * Roadmap item 5.
 *
 * Secrets are encrypted at rest with AES-256-GCM when OMNIMCP_VAULT_KEY is set
 * (32-byte key, base64 or hex). Without a key, secrets stay in-memory only.
 */

import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
  createHash,
} from "node:crypto";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  AccountStore,
  type LinkAccountInput,
  type AccountInfo,
  type AuthMethod,
} from "./accounts.js";

export interface OAuthAppConfig {
  provider: string;
  clientId: string;
  clientSecret: string;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string[];
  redirectUri?: string;
}

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: number;
  tokenType?: string;
  scope?: string;
}

/** Built-in OAuth endpoint templates (fill client id/secret at runtime) */
export const OAUTH_PRESETS: Record<
  string,
  Omit<OAuthAppConfig, "clientId" | "clientSecret">
> = {
  google: {
    provider: "google",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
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
    /* fall through */
  }
  return deriveKey(raw);
}

export class SecretVault {
  private key: Buffer | null;
  private filePath?: string;
  /** id → encrypted blob or plaintext map */
  private data = new Map<string, string>();

  constructor(opts?: { key?: string; filePath?: string }) {
    const keySrc = opts?.key ?? process.env.OMNIMCP_VAULT_KEY;
    this.key = keySrc ? parseVaultKey(keySrc) : null;
    this.filePath = opts?.filePath ?? process.env.OMNIMCP_VAULT_PATH;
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
      /* ignore */
    }
  }

  private persist() {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    const obj: Record<string, string> = {};
    for (const [k, v] of this.data) obj[k] = v;
    writeFileSync(this.filePath, JSON.stringify(obj, null, 2), {
      mode: 0o600,
    });
  }

  private encrypt(plain: string): string {
    if (!this.key) return plain;
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key, iv);
    const enc = Buffer.concat([
      cipher.update(plain, "utf8"),
      cipher.final(),
    ]);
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

/**
 * Auth manager: links accounts through the AccountStore and optionally
 * mirrors secrets into the encrypted vault.
 */
export class AuthManager {
  private accounts: AccountStore;
  private vault: SecretVault;
  private oauthConfigs = new Map<string, OAuthAppConfig>();

  constructor(opts?: {
    accounts?: AccountStore;
    vault?: SecretVault;
  }) {
    this.accounts = opts?.accounts ?? new AccountStore();
    this.vault = opts?.vault ?? new SecretVault();
  }

  get accountStore(): AccountStore {
    return this.accounts;
  }

  get secretVault(): SecretVault {
    return this.vault;
  }

  /** Register OAuth app credentials for a provider */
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

  /** Build authorize URL for browser redirect */
  buildAuthorizeUrl(
    provider: string,
    state?: string,
  ): { url: string; state: string } {
    const cfg = this.oauthConfigs.get(provider);
    if (!cfg) throw new Error(`OAuth not configured for "${provider}"`);
    const st =
      state ??
      createHash("sha256").update(randomBytes(32)).digest("hex").slice(0, 24);
    const u = new URL(cfg.authorizeUrl);
    u.searchParams.set("client_id", cfg.clientId);
    u.searchParams.set("redirect_uri", cfg.redirectUri ?? "");
    u.searchParams.set("response_type", "code");
    u.searchParams.set("scope", cfg.scopes.join(" "));
    u.searchParams.set("state", st);
    u.searchParams.set("access_type", "offline");
    u.searchParams.set("prompt", "consent");
    return { url: u.toString(), state: st };
  }

  /** Exchange authorization code for tokens */
  async exchangeCode(
    provider: string,
    code: string,
  ): Promise<TokenSet> {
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
    if (!res.ok) {
      throw new Error(
        `Token exchange failed: ${JSON.stringify(data)}`,
      );
    }
    return {
      accessToken: String(data.access_token ?? ""),
      refreshToken: data.refresh_token
        ? String(data.refresh_token)
        : undefined,
      expiresAt: data.expires_in
        ? Date.now() + Number(data.expires_in) * 1000
        : undefined,
      tokenType: data.token_type ? String(data.token_type) : "Bearer",
      scope: data.scope ? String(data.scope) : undefined,
    };
  }

  /** Link API key account + vault mirror */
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

  /** Link OAuth tokens as account secrets (env-style keys per provider) */
  linkOAuthTokens(input: {
    userId: string;
    provider: string;
    tokens: TokenSet;
    label?: string;
    /** Map token fields → env keys expected by MCP servers */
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
    const map = input.envMap ?? defaults[input.provider] ?? {
      accessToken: `${input.provider.toUpperCase()}_TOKEN`,
    };
    const secrets: Record<string, string> = {};
    if (input.tokens.accessToken && map.accessToken) {
      secrets[map.accessToken] = input.tokens.accessToken;
    }
    if (input.tokens.refreshToken && map.refreshToken) {
      secrets[map.refreshToken] = input.tokens.refreshToken;
    }
    // also keep generic keys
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
