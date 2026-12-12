/**
 * @omnimcp/core v0.5
 * Secure sessions, isolated credentials, MCP gateway, hub, auth
 */

import {
  APP_CATALOG,
  resolveApps,
  listIntegrations,
  integrationSetup,
  type ToolDescriptor,
  type AppDefinition,
} from "./catalog.js";
import {
  connectServers,
  listLiveTools,
  callLiveTool,
  type ConnectedServer,
  type LiveTool,
} from "./transport.js";
import {
  AccountStore,
  defaultAccountStore,
  type AccountInfo,
  type LinkAccountInput,
} from "./accounts.js";
import {
  ApprovalQueue,
  defaultApprovalQueue,
  needsApproval,
  ApprovalRequiredError,
  type ApprovalPolicy,
  type ApprovalRequest,
} from "./approvals.js";
import { SessionStore, defaultSessionStore } from "./session-store.js";
import { ToolRouter } from "./router.js";
import {
  UniversalConnector,
  defaultConnector,
  type RegisterLocalInput,
  type RegisterRemoteInput,
  type RegisteredConnector,
} from "./connector.js";
import { McpGateway, type GatewayOptions } from "./gateway.js";
import { IntegrationHub, defaultHub } from "./hub.js";
import { AuthManager, SecretVault, defaultAuth, OAUTH_PRESETS } from "./auth.js";
import {
  isolateServerEnv,
  effectiveToolPolicy,
  redactSecrets,
} from "./security.js";
import { OAuthStateStore } from "./oauth-state.js";
import { ConnectionService } from "./connections.js";
import type { MCPServerConfig } from "./types.js";

export type { MCPServerConfig } from "./types.js";
export type { AppDefinition, AppHosting, AppStatus, ToolDescriptor } from "./catalog.js";
export {
  APP_CATALOG,
  resolveApps,
  policyForTool,
  listIntegrations,
  integrationSetup,
} from "./catalog.js";
export type { ConnectedServer, LiveTool } from "./transport.js";
export { buildSubprocessEnv, SUBPROCESS_ENV_ALLOWLIST } from "./transport.js";
export type {
  AccountInfo,
  AccountRequirement,
  LinkAccountInput,
  AuthMethod,
} from "./accounts.js";
export { AccountStore, defaultAccountStore } from "./accounts.js";
export type {
  ApprovalPolicy,
  ApprovalRequest,
  ApprovalStatus,
  ApprovalDecision,
} from "./approvals.js";
export {
  ApprovalQueue,
  defaultApprovalQueue,
  needsApproval,
  ApprovalRequiredError,
  isRiskyToolName,
} from "./approvals.js";
export { SessionStore, defaultSessionStore } from "./session-store.js";
export { ToolRouter } from "./router.js";
export { UniversalConnector, defaultConnector } from "./connector.js";
export type {
  RegisterLocalInput,
  RegisterRemoteInput,
  RegisteredConnector,
} from "./connector.js";
export { McpGateway } from "./gateway.js";
export type { GatewayOptions, GatewayStatus } from "./gateway.js";
export { IntegrationHub, defaultHub } from "./hub.js";
export type { HubApp, HubSearchOptions } from "./hub.js";
export { AuthManager, SecretVault, defaultAuth, OAUTH_PRESETS } from "./auth.js";
export type { OAuthAppConfig, TokenSet } from "./auth.js";
export {
  isolateServerEnv,
  enforceApprovalPolicy,
  effectiveToolPolicy,
  redactSecrets,
} from "./security.js";
export { OAuthStateStore } from "./oauth-state.js";
export { ConnectionService, ConnectionError } from "./connections.js";
export type {
  ConnectionInfo,
  ConnectionTest,
  ConnectionAuthKind,
  ConnectionServiceOptions,
} from "./connections.js";
export { dataDir, defaultPath } from "./persist.js";

export interface SessionOptions {
  apps?: string[];
  servers?: MCPServerConfig[];
  includeConnectors?: boolean;
  mcp?: boolean;
  gateway?: boolean | GatewayOptions;
  allowedTools?: string[];
  /** Non-secret process env only (PATH, etc.) — never put API keys here if using accounts */
  env?: Record<string, string>;
  connect?: boolean;
  accountIds?: Record<string, string>;
  /** Can only tighten catalog policy, never loosen always/risky → never */
  approvalPolicy?: ApprovalPolicy;
  waitForApproval?: boolean;
  approvalTimeoutMs?: number;
}

export interface OmniMCPOptions {
  apiKey?: string;
  baseUrl?: string;
  provider?: any;
  env?: Record<string, string>;
  accounts?: AccountStore;
  approvals?: ApprovalQueue;
  sessions?: SessionStore;
  connector?: UniversalConnector;
  auth?: AuthManager;
  hub?: IntegrationHub;
}

export interface Session {
  sessionId: string;
  userId: string;
  apps: string[];
  servers: MCPServerConfig[];
  connectionErrors: { name: string; error: string }[];
  gatewayUrl?: string;
  /** Gateway key (configured or generated) for the embedding process only. */
  gatewayApiKey?: string;
  tools(): Promise<ToolDescriptor[]>;
  liveTools(): Promise<LiveTool[]>;
  execute(toolName: string, args?: Record<string, unknown>): Promise<unknown>;
  searchTools(query: string): Promise<ToolDescriptor[]>;
  listAccounts(provider?: string): AccountInfo[];
  linkAccount(input: Omit<LinkAccountInput, "userId">): AccountInfo;
  unlinkAccount(accountId: string): boolean;
  pendingApprovals(): ApprovalRequest[];
  approve(requestId: string, note?: string): ApprovalRequest;
  deny(requestId: string, note?: string): ApprovalRequest;
  setup(): ReturnType<typeof integrationSetup>[];
  refresh(): Promise<LiveTool[]>;
  close(): Promise<void>;
  mcp?: { url: string };
}

export class OmniMCP {
  private options: OmniMCPOptions;
  private accounts: AccountStore;
  private approvals: ApprovalQueue;
  private sessions: SessionStore;
  private connector: UniversalConnector;
  private auth: AuthManager;
  private hub: IntegrationHub;
  private liveBySession = new Map<
    string,
    { connected: ConnectedServer[]; router: ToolRouter; gateway?: McpGateway }
  >();

  constructor(options: OmniMCPOptions = {}) {
    this.options = options;
    this.accounts = options.accounts ?? defaultAccountStore;
    this.approvals = options.approvals ?? defaultApprovalQueue;
    this.sessions = options.sessions ?? defaultSessionStore;
    this.connector = options.connector ?? defaultConnector;
    this.auth =
      options.auth ?? new AuthManager({ accounts: this.accounts });
    this.hub = options.hub ?? defaultHub;
  }

  listApps(): string[] {
    return Object.keys(APP_CATALOG);
  }

  listIntegrations(): AppDefinition[] {
    return listIntegrations();
  }

  searchHub(opts?: Parameters<IntegrationHub["list"]>[0]) {
    return this.hub.list({
      ...opts,
      accounts: opts?.accounts ?? this.accounts,
    });
  }

  integrationSetup(appId: string) {
    return integrationSetup(appId);
  }

  getAuth(): AuthManager {
    return this.auth;
  }

  /** Catalog connect flow sharing this instance's account store. */
  connectionService(): ConnectionService {
    return new ConnectionService({ accounts: this.accounts });
  }

  getHub(): IntegrationHub {
    return this.hub;
  }

  linkAccount(input: LinkAccountInput): AccountInfo {
    return this.accounts.link(input);
  }

  linkApiKey(input: {
    userId: string;
    provider: string;
    label?: string;
    secrets: Record<string, string>;
  }): AccountInfo {
    return this.auth.linkApiKey(input);
  }

  listAccounts(userId: string, provider?: string): AccountInfo[] {
    return this.accounts.list(userId, provider);
  }

  registerServer(config: MCPServerConfig): RegisteredConnector {
    return this.connector.register(config);
  }

  registerLocal(input: RegisterLocalInput): RegisteredConnector {
    return this.connector.registerLocal(input);
  }

  registerRemote(input: RegisterRemoteInput): RegisteredConnector {
    return this.connector.registerRemote(input);
  }

  listConnectors(): RegisteredConnector[] {
    return this.connector.list();
  }

  unregisterServer(name: string): boolean {
    return this.connector.unregister(name);
  }

  listSessions(userId?: string) {
    return this.sessions.list(userId);
  }

  async create(userId: string, options: SessionOptions = {}): Promise<Session> {
    const sessionId = `sess_${userId}_${Date.now()}`;
    const appIds = options.apps ?? [];
    const shouldConnect = options.connect !== false;
    const waitForApproval = options.waitForApproval !== false;

    const resolved = resolveApps(appIds);
    if (resolved.unknown.length) {
      console.warn(`[OmniMCP] Unknown app ids: ${resolved.unknown.join(", ")}`);
    }

    const connectorConfigs =
      options.includeConnectors !== false ? this.connector.configs() : [];

    const byName = new Map<string, MCPServerConfig>();
    for (const s of [
      ...resolved.servers,
      ...connectorConfigs,
      ...(options.servers ?? []),
    ]) {
      byName.set(s.name, { ...s });
    }

    // Per-server credential isolation (no cross-provider secret leak)
    let serverConfigs = isolateServerEnv({
      userId,
      accounts: this.accounts,
      apps: resolved.apps,
      accountIds: options.accountIds,
      safeEnv: { ...this.options.env, ...options.env },
      baseServers: [...byName.values()],
    });

    // Connectors without catalog app still get safeEnv only
    serverConfigs = serverConfigs.map((s) => {
      const hasApp = resolved.apps.some(
        (a) => a.id === s.name || a.server?.name === s.name,
      );
      if (hasApp) return s;
      return {
        ...s,
        env: { ...this.options.env, ...options.env, ...s.env },
      };
    });

    let catalogTools = resolved.tools;
    if (options.allowedTools?.length) {
      const allow = new Set(options.allowedTools);
      catalogTools = catalogTools.filter((t) => allow.has(t.name));
    }

    const connections = this.connectionService();
    serverConfigs = serverConfigs.map((s) => {
      if (s.transport !== "http") return s;
      const app = resolved.apps.find((a) => a.id === s.name);
      return app
        ? { ...s, authProvider: connections.oauthProvider(userId, app.id) }
        : s;
    });

    let connected: ConnectedServer[] = [];
    let connectionErrors: { name: string; error: string }[] = [];
    const router = new ToolRouter();
    let cachedLive: LiveTool[] | null = null;
    let gateway: McpGateway | undefined;
    let gatewayUrl: string | undefined;
    let gatewayApiKey: string | undefined;

    if (shouldConnect && serverConfigs.length > 0) {
      const result = await connectServers(serverConfigs);
      connected = result.connected;
      connectionErrors = result.errors;
      if (connected.length) {
        cachedLive = await listLiveTools(connected);
        router.rebuild(cachedLive);
      }
    }

    if (options.gateway && connected.length) {
      const gwOpts =
        typeof options.gateway === "object" ? options.gateway : {};
      gateway = new McpGateway({
        ...gwOpts,
        approvals: this.approvals,
        sessionId,
        userId,
        allowedTools: options.allowedTools ?? gwOpts.allowedTools,
        connections: gwOpts.connections ?? connections,
        defaultApprovalPolicy: options.approvalPolicy ?? "risky",
      });
      gateway.attach(connected);
      gatewayUrl = await gateway.start();
      gatewayApiKey = gateway.apiKey || undefined;
    }

    const now = new Date().toISOString();
    this.sessions.save({
      sessionId,
      userId,
      apps: resolved.apps.map((a) => a.id),
      servers: serverConfigs,
      routes: router.toRecord(),
      createdAt: now,
      updatedAt: now,
      meta: { gatewayUrl },
    });

    this.liveBySession.set(sessionId, { connected, router, gateway });

    console.log(`[OmniMCP] Session ${sessionId} user=${userId}`);
    if (resolved.apps.length) {
      console.log(`  Apps: ${resolved.apps.map((a) => a.id).join(", ")}`);
    }
    if (connected.length) {
      console.log(`  Connected: ${connected.map((c) => c.name).join(", ")}`);
    }
    if (gatewayUrl) console.log(`  Gateway: ${gatewayUrl}`);

    const accounts = this.accounts;
    const approvals = this.approvals;
    const sessions = this.sessions;
    const liveBySession = this.liveBySession;
    const connector = this.connector;
    const hub = this.hub;

    const refresh = async () => {
      if (!connected.length) return [] as LiveTool[];
      cachedLive = await listLiveTools(connected);
      if (options.allowedTools?.length) {
        const allow = new Set(options.allowedTools);
        cachedLive = cachedLive.filter((t) => allow.has(t.name));
      }
      router.rebuild(cachedLive);
      sessions.updateRoutes(sessionId, router.toRecord());
      gateway?.attach(connected);
      return cachedLive;
    };

    const session: Session = {
      sessionId,
      userId,
      apps: resolved.apps.map((a) => a.id),
      servers: serverConfigs,
      connectionErrors,
      gatewayUrl,
      gatewayApiKey,

      setup() {
        return appIds.map((id) => integrationSetup(id)).filter(Boolean);
      },

      async tools() {
        if (connected.length) {
          const live = cachedLive ?? (await refresh());
          if (live.length) {
            return live.map((t) => ({
              name: t.name,
              description: t.description ?? "",
              appId: t.serverName,
              inputSchema: t.inputSchema,
              approval: catalogTools.find((c) => c.name === t.name)?.approval,
            }));
          }
        }
        return catalogTools;
      },

      async liveTools() {
        return cachedLive ?? (await refresh());
      },

      async refresh() {
        return refresh();
      },

      async searchTools(query: string) {
        const all = await session.tools();
        const q = query.toLowerCase();
        return all.filter(
          (t) =>
            t.name.toLowerCase().includes(q) ||
            t.description.toLowerCase().includes(q) ||
            t.appId.toLowerCase().includes(q),
        );
      },

      listAccounts(provider?: string) {
        return accounts.list(userId, provider);
      },

      linkAccount(input) {
        return accounts.link({ ...input, userId });
      },

      unlinkAccount(accountId: string) {
        return accounts.unlink(userId, accountId);
      },

      pendingApprovals() {
        return approvals.listPending(sessionId, userId);
      },

      approve(requestId: string, note?: string) {
        return approvals.decide({
          requestId,
          approved: true,
          note,
          userId,
        });
      },

      deny(requestId: string, note?: string) {
        return approvals.decide({
          requestId,
          approved: false,
          note,
          userId,
        });
      },

      async execute(toolName: string, args: Record<string, unknown> = {}) {
        if (toolName === "search_tools") {
          return session.searchTools(String(args.query ?? args.q ?? ""));
        }
        if (toolName === "list_apps" || toolName === "list_integrations") {
          return hub.list({ userId, accounts }).map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            status: a.status,
            description: a.description,
            needsAuth: a.requiresAuth,
            linked: a.linked,
          }));
        }
        if (toolName === "integration_setup") {
          return integrationSetup(String(args.appId ?? args.app ?? ""));
        }
        if (toolName === "list_accounts") {
          return session.listAccounts(
            args.provider ? String(args.provider) : undefined,
          );
        }
        if (toolName === "pending_approvals") {
          return session.pendingApprovals();
        }
        if (toolName === "list_connectors") {
          return connector.list().map((c) => ({
            id: c.id,
            source: c.source,
            url: c.config.url,
            command: c.config.command,
            lastError: c.lastError,
          }));
        }

        const bare = toolName.includes("__")
          ? toolName.slice(toolName.indexOf("__") + 2)
          : toolName;

        const catalogTool = catalogTools.find(
          (t) => t.name === bare || t.name === toolName,
        );
        const app = resolved.apps.find((a) => a.id === catalogTool?.appId);
        const policy = effectiveToolPolicy(
          catalogTool,
          app,
          options.approvalPolicy,
        );
        const gate = needsApproval(policy, bare);

        if (gate.required) {
          const req = approvals.create({
            sessionId,
            userId,
            toolName: bare,
            appId: catalogTool?.appId ?? router.resolve(toolName),
            args,
            policy,
            reason: gate.reason,
          });
          if (!waitForApproval) throw new ApprovalRequiredError(req);
          const ok = await approvals.waitForDecision(
            req.id,
            options.approvalTimeoutMs ?? 120_000,
          );
          if (!ok) {
            throw new Error(`Tool "${bare}" denied or timed out (${req.id})`);
          }
        }

        if (!connected.length) {
          throw new Error(
            `No MCP servers connected for tool "${toolName}". Link accounts / register connectors.`,
          );
        }

        const hint =
          router.resolve(toolName) ??
          catalogTool?.appId ??
          (cachedLive ?? []).find((t) => t.name === bare)?.serverName;

        const result = await callLiveTool(connected, bare, args, hint);
        return redactSecrets(result);
      },

      async close() {
        await gateway?.stop();
        await Promise.allSettled(connected.map((c) => c.close()));
        connected = [];
        cachedLive = null;
        liveBySession.delete(sessionId);
        sessions.markClosed(sessionId);
      },
    };

    if (options.mcp || gatewayUrl) {
      session.mcp = {
        url:
          gatewayUrl
            ? `${gatewayUrl}/mcp`
            : `https://mcp.omnimcp.dev/session/${sessionId}`,
      };
    }

    return session;
  }

  async use(sessionId: string, opts?: { connect?: boolean }): Promise<Session> {
    const record = this.sessions.get(sessionId);
    if (!record || record.closedAt) {
      throw new Error(`Session "${sessionId}" not found or closed`);
    }
    return this.create(record.userId, {
      apps: record.apps,
      servers: record.servers,
      connect: opts?.connect !== false,
      includeConnectors: false,
    });
  }
}

export default OmniMCP;
