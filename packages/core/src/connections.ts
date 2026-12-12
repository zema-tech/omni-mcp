/**
 * Catalog connections — the Composio-style click-to-connect flow, self-hosted.
 *
 * Click a server in the catalog:
 *   - remote OAuth servers: discovery (RFC 9728/8414), dynamic client
 *     registration when the vendor supports it, PKCE S256, one-time state,
 *     loopback callback, tokens stored encrypted in AccountStore;
 *   - local servers: the declared API-key env vars, validated by name,
 *     stored encrypted, never returned to the UI;
 *   - then a read-only probe: initialize + tools/list, never a tool call.
 *
 * Secrets live only in AccountStore (AES-256-GCM at rest). This module
 * never returns secret values, never logs them, and pending OAuth flows
 * (state + PKCE verifier) live in memory for 10 minutes, not on disk.
 */

import { randomBytes } from "node:crypto";
import { auth, type OAuthClientProvider, type OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { APP_CATALOG, type AppDefinition } from "./catalog.js";
import type { AccountStore } from "./accounts.js";
import {
  connectServer,
  listLiveTools,
  limitedFetch,
  type ConnectedServer,
} from "./transport.js";
import type { MCPServerConfig } from "./types.js";

const TOKENS_KEY = "OMNIMCP_OAUTH_TOKENS";
const CLIENT_KEY = "OMNIMCP_OAUTH_CLIENT";
const DISCOVERY_KEY = "OMNIMCP_OAUTH_DISCOVERY";
const EXPIRES_KEY = "OMNIMCP_OAUTH_EXPIRES_AT";
const OAUTH_SECRET_KEYS = [TOKENS_KEY, CLIENT_KEY, DISCOVERY_KEY, EXPIRES_KEY];

export type ConnectionAuthKind = "oauth" | "api_key" | "custom" | "none";

export interface ConnectionTest {
  ok: boolean;
  appId: string;
  toolCount?: number;
  tools?: string[];
  error?: string;
  testedAt: string;
}

export interface ConnectionInfo {
  appId: string;
  name: string;
  category: string;
  status: AppDefinition["status"];
  hosting: AppDefinition["hosting"];
  description: string;
  optIn: boolean;
  authKind: ConnectionAuthKind;
  endpoint?: string;
  oauthScopes?: string[];
  oauthClient?: "own" | "cimd";
  requirements: {
    name: string;
    provider: string;
    authMethod: string;
    envKeys: string[];
    optional?: boolean;
    description?: string;
  }[];
  linked: boolean;
  accountId?: string;
  credentialKeys: string[];
  expiresAt?: string;
  lastTest?: ConnectionTest;
}

interface PendingOAuth {
  state: string;
  nonce: string;
  appId: string;
  userId: string;
  redirectUri: string;
  codeVerifier?: string;
  authorizationUrl?: string;
  expiresAt: number;
}

export interface ConnectionServiceOptions {
  accounts: AccountStore;
  catalog?: Record<string, AppDefinition>;
  /** Injectable for tests (mock OAuth / MCP servers). */
  fetchFn?: typeof fetch;
  connectFn?: (config: MCPServerConfig) => Promise<ConnectedServer>;
  /** CIMD URL for vendors that require it (Vercel). */
  clientMetadataUrl?: string;
  oauthTtlMs?: number;
}

export class ConnectionError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function authKindOf(app: AppDefinition): ConnectionAuthKind {
  if (app.hosting === "remote") {
    return (app.accountRequirements?.length ?? 0) > 0 ? "oauth" : "none";
  }
  const reqs = app.accountRequirements ?? [];
  if (!reqs.length) return "none";
  // Local servers whose requirement says "oauth" still take env fields
  // (client id/secret, refresh token) through the API-key panel; the OAuth
  // browser login flow is only for remote servers.
  return "api_key";
}

export class ConnectionService {
  private accounts: AccountStore;
  private catalog: Record<string, AppDefinition>;
  private fetchFn: typeof fetch;
  private connectFn: (config: MCPServerConfig) => Promise<ConnectedServer>;
  private clientMetadataUrl?: string;
  private oauthTtlMs: number;
  private pending = new Map<string, PendingOAuth>();
  private lastTests = new Map<string, ConnectionTest>();

  constructor(opts: ConnectionServiceOptions) {
    this.accounts = opts.accounts;
    this.catalog = opts.catalog ?? APP_CATALOG;
    this.fetchFn = opts.fetchFn ?? limitedFetch(15_000);
    this.connectFn = opts.connectFn ?? connectServer;
    this.clientMetadataUrl =
      opts.clientMetadataUrl ?? process.env.OMNIMCP_OAUTH_CLIENT_METADATA_URL;
    this.oauthTtlMs = opts.oauthTtlMs ?? 600_000;
  }

  private app(appId: string): AppDefinition {
    const app = this.catalog[appId];
    if (!app) throw new ConnectionError(`Unknown catalog app "${appId}"`, 404);
    return app;
  }

  /** Latest account record for this app (provider is the app id: isolated). */
  private account(userId: string, appId: string) {
    const infos = this.accounts
      .list(userId, appId)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
    const info = infos[0];
    if (!info) return undefined;
    const secrets = this.accounts.resolveSecrets(userId, info.id) ?? {};
    return { info, secrets };
  }

  private saveSecrets(
    userId: string,
    app: AppDefinition,
    patch: Record<string, string>,
    remove: string[] = [],
  ): void {
    const existing = this.account(userId, app.id);
    const secrets = { ...(existing?.secrets ?? {}), ...patch };
    for (const k of remove) delete secrets[k];
    if (existing) this.accounts.unlink(userId, existing.info.id);
    if (!Object.keys(secrets).length) return;
    this.accounts.link({
      userId,
      provider: app.id,
      authMethod: authKindOf(app) === "oauth" ? "oauth" : "api_key",
      label: app.name,
      secrets,
    });
  }

  private declaredEnvKeys(app: AppDefinition): string[] {
    return [
      ...new Set(
        (app.accountRequirements ?? []).flatMap((r) => r.envKeys),
      ),
    ];
  }

  private isLinked(userId: string, app: AppDefinition): boolean {
    const acc = this.account(userId, app.id);
    if (authKindOf(app) === "oauth" && app.hosting === "remote") {
      return !!acc?.secrets[TOKENS_KEY];
    }
    const required = (app.accountRequirements ?? [])
      .filter((r) => !r.optional)
      .flatMap((r) => r.envKeys);
    if (!required.length) return false;
    return required.every((k) => !!acc?.secrets[k]);
  }

  info(userId: string, appId: string): ConnectionInfo {
    const app = this.app(appId);
    const acc = this.account(userId, appId);
    return {
      appId: app.id,
      name: app.name,
      category: app.category,
      status: app.status,
      hosting: app.hosting,
      description: app.description,
      optIn: !!app.optIn,
      authKind: authKindOf(app),
      endpoint: app.endpoint,
      oauthScopes: app.oauthScopes,
      oauthClient: app.oauthClient,
      requirements: (app.accountRequirements ?? []).map((r) => ({
        name: r.name,
        provider: r.provider,
        authMethod: r.authMethod,
        envKeys: r.envKeys,
        optional: r.optional,
        description: r.description,
      })),
      linked: this.isLinked(userId, app),
      accountId: acc?.info.id,
      credentialKeys: acc ? Object.keys(acc.secrets) : [],
      expiresAt: acc?.secrets[EXPIRES_KEY],
      lastTest: this.lastTests.get(`${userId}:${appId}`),
    };
  }

  list(userId: string): ConnectionInfo[] {
    return Object.keys(this.catalog).map((id) => this.info(userId, id));
  }

  // ── API key / custom env linking (local servers) ──────────────────

  linkApiKey(input: {
    userId: string;
    appId: string;
    secrets: Record<string, string>;
  }): ConnectionInfo {
    const app = this.app(input.appId);
    if (app.hosting === "remote") {
      throw new ConnectionError(
        `"${app.name}" is a hosted remote server: connect it with OAuth, not an API key`,
      );
    }
    const declared = new Set(this.declaredEnvKeys(app));
    const entries = Object.entries(input.secrets ?? {});
    for (const [key, value] of entries) {
      if (!declared.has(key)) {
        throw new ConnectionError(
          `Env var "${key}" is not declared for "${app.name}" (declared: ${[...declared].join(", ") || "none"})`,
        );
      }
      if (typeof value !== "string" || !value.trim()) {
        throw new ConnectionError(`Env var "${key}" must be a non-empty string`);
      }
      if (value.length > 8192) {
        throw new ConnectionError(`Env var "${key}" is too long`);
      }
    }
    const required = (app.accountRequirements ?? [])
      .filter((r) => !r.optional)
      .flatMap((r) => r.envKeys);
    const existing = this.account(input.userId, app.id)?.secrets ?? {};
    const missing = required.filter(
      (k) => !input.secrets[k] && !existing[k],
    );
    if (missing.length) {
      throw new ConnectionError(
        `Missing required credential(s) for "${app.name}": ${missing.join(", ")}`,
      );
    }
    if (entries.length) this.saveSecrets(input.userId, app, input.secrets);
    return this.info(input.userId, app.id);
  }

  disconnect(userId: string, appId: string): ConnectionInfo {
    const app = this.app(appId);
    const acc = this.account(userId, appId);
    if (acc) this.accounts.unlink(userId, acc.info.id);
    this.lastTests.delete(`${userId}:${appId}`);
    return this.info(userId, appId);
  }

  // ── OAuth (remote servers) ────────────────────────────────────────

  private provider(
    userId: string,
    app: AppDefinition,
    pending?: PendingOAuth,
    redirectUri?: string,
  ): OAuthClientProvider {
    const service = this;
    const read = () => service.account(userId, app.id)?.secrets ?? {};
    const parse = <T,>(raw: string | undefined): T | undefined => {
      if (!raw) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return undefined;
      }
    };
    return {
      get redirectUrl() {
        return redirectUri;
      },
      clientMetadataUrl: service.clientMetadataUrl,
      get clientMetadata() {
        return {
          client_name: "OmniMCP (self-hosted)",
          redirect_uris: redirectUri ? [redirectUri] : [],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: "none",
          scope: app.oauthScopes?.join(" "),
        };
      },
      state: () => pending?.state ?? "",
      clientInformation: () =>
        parse<OAuthClientInformationMixed>(read()[CLIENT_KEY]),
      saveClientInformation: (info) => {
        service.saveSecrets(userId, app, {
          [CLIENT_KEY]: JSON.stringify(info),
        });
      },
      tokens: () => parse<OAuthTokens>(read()[TOKENS_KEY]),
      saveTokens: (tokens) => {
        const patch: Record<string, string> = {
          [TOKENS_KEY]: JSON.stringify(tokens),
        };
        if (tokens.expires_in) {
          patch[EXPIRES_KEY] = new Date(
            Date.now() + tokens.expires_in * 1000,
          ).toISOString();
        }
        service.saveSecrets(userId, app, patch);
      },
      redirectToAuthorization: (url) => {
        if (pending) {
          url.searchParams.set("nonce", pending.nonce);
          pending.authorizationUrl = url.toString();
        }
      },
      saveCodeVerifier: (verifier) => {
        if (pending) pending.codeVerifier = verifier;
      },
      codeVerifier: () => {
        if (!pending?.codeVerifier) {
          throw new Error("No PKCE code verifier for this OAuth flow");
        }
        return pending.codeVerifier;
      },
      saveDiscoveryState: (state: OAuthDiscoveryState) => {
        service.saveSecrets(userId, app, {
          [DISCOVERY_KEY]: JSON.stringify(state),
        });
      },
      discoveryState: () =>
        parse<OAuthDiscoveryState>(read()[DISCOVERY_KEY]),
      invalidateCredentials: (scope) => {
        const remove =
          scope === "all"
            ? OAUTH_SECRET_KEYS
            : scope === "tokens"
              ? [TOKENS_KEY, EXPIRES_KEY]
              : scope === "client"
                ? [CLIENT_KEY]
                : scope === "discovery"
                  ? [DISCOVERY_KEY]
                  : [];
        if (remove.length) service.saveSecrets(userId, app, {}, remove);
      },
    };
  }

  /**
   * Begin OAuth for a remote catalog server. Returns the authorization URL
   * to send the browser to, or authorized=true when stored tokens refreshed.
   * The caller (gateway) supplies the loopback redirect URI.
   */
  async startOAuth(input: {
    userId: string;
    appId: string;
    redirectUri: string;
    clientId?: string;
    clientSecret?: string;
  }): Promise<{ authorizationUrl?: string; authorized?: boolean }> {
    const app = this.app(input.appId);
    if (app.hosting !== "remote" || !app.endpoint) {
      throw new ConnectionError(
        `"${app.name}" is not a hosted remote OAuth server`,
      );
    }
    if (app.oauthClient === "cimd" && !this.clientMetadataUrl) {
      throw new ConnectionError(
        `"${app.name}" requires a Client ID Metadata Document: publish one and set OMNIMCP_OAUTH_CLIENT_METADATA_URL to its https URL, then retry`,
        409,
      );
    }
    if (input.clientId) {
      this.saveSecrets(input.userId, app, {
        [CLIENT_KEY]: JSON.stringify({
          client_id: input.clientId,
          ...(input.clientSecret
            ? { client_secret: input.clientSecret }
            : {}),
        }),
      });
    } else if (
      app.oauthClient === "own" &&
      !this.account(input.userId, app.id)?.secrets[CLIENT_KEY]
    ) {
      throw new ConnectionError(
        `"${app.name}" needs your own OAuth client: create one in your vendor project, register redirect URI ${input.redirectUri}, then paste client ID/secret in the connect panel`,
        409,
      );
    }

    const pending: PendingOAuth = {
      state: randomBytes(32).toString("base64url"),
      nonce: randomBytes(16).toString("base64url"),
      appId: app.id,
      userId: input.userId,
      redirectUri: input.redirectUri,
      expiresAt: Date.now() + this.oauthTtlMs,
    };
    this.pending.set(pending.state, pending);
    try {
      const result = await auth(
        this.provider(input.userId, app, pending, input.redirectUri),
        {
          serverUrl: app.endpoint,
          scope: app.oauthScopes?.join(" "),
          fetchFn: this.fetchFn as never,
        },
      );
      if (result === "AUTHORIZED") {
        this.pending.delete(pending.state);
        return { authorized: true };
      }
      if (!pending.authorizationUrl) {
        throw new ConnectionError(
          `OAuth discovery for "${app.name}" produced no authorization URL`,
          502,
        );
      }
      return { authorizationUrl: pending.authorizationUrl };
    } catch (e) {
      this.pending.delete(pending.state);
      if (e instanceof ConnectionError) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      const hint = /register|registration|client/i.test(msg)
        ? " If the vendor does not support dynamic client registration, create your own OAuth client and paste its ID/secret in the connect panel."
        : "";
      throw new ConnectionError(
        `OAuth start failed for "${app.name}": ${msg}.${hint}`,
        502,
      );
    }
  }

  /**
   * OAuth callback: one-time state, code exchange via the SDK (PKCE),
   * tokens saved encrypted. Returns the app/user the flow belonged to.
   */
  async finishOAuth(input: {
    code?: string;
    state?: string;
    error?: string;
    errorDescription?: string;
  }): Promise<{ appId: string; userId: string }> {
    if (!input.state) {
      throw new ConnectionError("OAuth callback is missing state", 400);
    }
    const pending = this.pending.get(input.state);
    this.pending.delete(input.state); // one-time, whatever happens next
    if (!pending || pending.expiresAt < Date.now()) {
      throw new ConnectionError(
        "OAuth state is invalid or expired: start the connection again from the catalog",
        400,
      );
    }
    if (input.error) {
      throw new ConnectionError(
        `OAuth provider returned an error: ${input.error}${input.errorDescription ? ` (${input.errorDescription})` : ""}`,
        400,
      );
    }
    if (!input.code) {
      throw new ConnectionError("OAuth callback is missing the code", 400);
    }
    const app = this.app(pending.appId);
    try {
      const result = await auth(
        this.provider(pending.userId, app, pending, pending.redirectUri),
        {
          serverUrl: app.endpoint!,
          authorizationCode: input.code,
          scope: app.oauthScopes?.join(" "),
          fetchFn: this.fetchFn as never,
        },
      );
      if (result !== "AUTHORIZED") {
        throw new ConnectionError(
          `OAuth code exchange for "${app.name}" did not authorize`,
          502,
        );
      }
    } catch (e) {
      if (e instanceof ConnectionError) throw e;
      throw new ConnectionError(
        `OAuth code exchange failed for "${app.name}": ${e instanceof Error ? e.message : String(e)}`,
        502,
      );
    }
    return { appId: pending.appId, userId: pending.userId };
  }

  /** OAuth provider for session/gateway connections to a remote app. */
  oauthProvider(userId: string, appId: string): OAuthClientProvider {
    return this.provider(userId, this.app(appId));
  }

  // ── Read-only connection probe ────────────────────────────────────

  private serverConfig(userId: string, app: AppDefinition): MCPServerConfig {
    if (!app.server) {
      throw new ConnectionError(
        `"${app.name}" has no launch configuration in the catalog`,
        409,
      );
    }
    if (app.hosting === "remote") {
      return {
        ...app.server,
        url: app.endpoint ?? app.server.url,
        transport: "http",
        ...(authKindOf(app) === "oauth"
          ? { authProvider: this.provider(userId, app) }
          : { noAuth: true }),
      };
    }
    const secrets = this.account(userId, app.id)?.secrets ?? {};
    const env: Record<string, string> = { ...(app.server.env ?? {}) };
    for (const key of this.declaredEnvKeys(app)) {
      if (secrets[key] !== undefined) env[key] = secrets[key];
    }
    return { ...app.server, env };
  }

  /**
   * initialize + tools/list only — never calls a tool. With keep=true the
   * live connection is returned for the gateway to adopt; otherwise it is
   * closed before returning.
   */
  async testConnection(input: {
    userId: string;
    appId: string;
    confirmOptIn?: boolean;
    keep?: boolean;
  }): Promise<{ test: ConnectionTest; server?: ConnectedServer }> {
    const app = this.app(input.appId);
    const testedAt = new Date().toISOString();
    const fail = (error: string) => {
      const test: ConnectionTest = {
        ok: false,
        appId: app.id,
        error,
        testedAt,
      };
      this.lastTests.set(`${input.userId}:${app.id}`, test);
      return { test };
    };
    if (app.status === "planned") {
      return fail(
        `"${app.name}" is planned, not executable yet: ${app.description}`,
      );
    }
    if (app.optIn && !input.confirmOptIn) {
      return fail(
        `"${app.name}" is opt-in (dangerous or personal-session server): confirm explicitly before OmniMCP starts it`,
      );
    }
    let server: ConnectedServer | undefined;
    try {
      server = await this.connectFn(this.serverConfig(input.userId, app));
      const tools = await listLiveTools([server]);
      const test: ConnectionTest = {
        ok: true,
        appId: app.id,
        toolCount: tools.length,
        tools: tools.map((t) => t.name),
        testedAt,
      };
      this.lastTests.set(`${input.userId}:${app.id}`, test);
      if (!input.keep) {
        await server.close().catch(() => {});
        return { test };
      }
      return { test, server };
    } catch (e) {
      await server?.close().catch(() => {});
      return fail(e instanceof Error ? e.message : String(e));
    }
  }
}
