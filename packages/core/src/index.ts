/**
 * @omnimcp/core
 *
 * Open-source alternative to Composio — MCP-native.
 * Sessions + gateway + catalog + transport + accounts + approvals.
 */

import {
  APP_CATALOG,
  resolveApps,
  policyForTool,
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

export type { AppDefinition, ToolDescriptor } from "./catalog.js";
export {
  APP_CATALOG,
  resolveApps,
  policyForTool,
  listIntegrations,
  integrationSetup,
} from "./catalog.js";
export type { ConnectedServer, LiveTool } from "./transport.js";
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

export interface SessionOptions {
  apps?: string[];
  servers?: MCPServerConfig[];
  mcp?: boolean;
  allowedTools?: string[];
  env?: Record<string, string>;
  connect?: boolean;
  accountIds?: Record<string, string>;
  approvalPolicy?: ApprovalPolicy;
  waitForApproval?: boolean;
  approvalTimeoutMs?: number;
}

export interface MCPServerConfig {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  transport?: "stdio" | "sse" | "websocket";
}

export interface OmniMCPOptions {
  apiKey?: string;
  baseUrl?: string;
  provider?: any;
  env?: Record<string, string>;
  accounts?: AccountStore;
  approvals?: ApprovalQueue;
}

export interface Session {
  sessionId: string;
  userId: string;
  apps: string[];
  servers: MCPServerConfig[];
  connectionErrors: { name: string; error: string }[];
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
  /** Setup info for each app in this session (credentials needed + tools) */
  setup(): ReturnType<typeof integrationSetup>[];
  close(): Promise<void>;
  mcp?: { url: string };
}

export class OmniMCP {
  private options: OmniMCPOptions;
  private accounts: AccountStore;
  private approvals: ApprovalQueue;

  constructor(options: OmniMCPOptions = {}) {
    this.options = options;
    this.accounts = options.accounts ?? defaultAccountStore;
    this.approvals = options.approvals ?? defaultApprovalQueue;
  }

  listApps(): string[] {
    return Object.keys(APP_CATALOG);
  }

  /** All selectable integrations with metadata */
  listIntegrations(): AppDefinition[] {
    return listIntegrations();
  }

  /** Credential + tool checklist for one integration */
  integrationSetup(appId: string) {
    return integrationSetup(appId);
  }

  linkAccount(input: LinkAccountInput): AccountInfo {
    return this.accounts.link(input);
  }

  listAccounts(userId: string, provider?: string): AccountInfo[] {
    return this.accounts.list(userId, provider);
  }

  async create(userId: string, options: SessionOptions = {}): Promise<Session> {
    const sessionId = `sess_${userId}_${Date.now()}`;
    const appIds = options.apps ?? [];
    const shouldConnect = options.connect !== false;
    const waitForApproval = options.waitForApproval !== false;

    const resolved = resolveApps(appIds);
    if (resolved.unknown.length) {
      console.warn(
        `[OmniMCP] Unknown app ids (ignored): ${resolved.unknown.join(", ")}`,
      );
    }

    const fromAccounts: Record<string, string> = {};
    for (const app of resolved.apps) {
      for (const req of app.accountRequirements ?? []) {
        const accountId = options.accountIds?.[req.provider];
        const secrets = this.accounts.envForProvider(
          userId,
          req.provider,
          accountId,
        );
        Object.assign(fromAccounts, secrets);
      }
    }

    const sessionEnv = {
      ...this.options.env,
      ...fromAccounts,
      ...options.env,
    };

    const serverConfigs: MCPServerConfig[] = [
      ...resolved.servers.map((s) => ({
        ...s,
        env: { ...s.env, ...sessionEnv },
      })),
      ...(options.servers ?? []).map((s) => ({
        ...s,
        env: { ...s.env, ...sessionEnv },
      })),
    ];

    let catalogTools = resolved.tools;
    if (options.allowedTools?.length) {
      const allow = new Set(options.allowedTools);
      catalogTools = catalogTools.filter((t) => allow.has(t.name));
    }

    let connected: ConnectedServer[] = [];
    let connectionErrors: { name: string; error: string }[] = [];
    let cachedLive: LiveTool[] | null = null;

    if (shouldConnect && serverConfigs.length > 0) {
      const result = await connectServers(serverConfigs);
      connected = result.connected;
      connectionErrors = result.errors;
    }

    console.log(`[OmniMCP] Session ${sessionId} user=${userId}`);
    if (resolved.apps.length) {
      console.log(`  Apps: ${resolved.apps.map((a) => a.id).join(", ")}`);
    }
    if (connected.length) {
      console.log(`  Connected: ${connected.map((c) => c.name).join(", ")}`);
    }

    const refreshLive = async () => {
      if (!connected.length) return [] as LiveTool[];
      cachedLive = await listLiveTools(connected);
      if (options.allowedTools?.length) {
        const allow = new Set(options.allowedTools);
        cachedLive = cachedLive.filter((t) => allow.has(t.name));
      }
      return cachedLive;
    };

    const accounts = this.accounts;
    const approvals = this.approvals;

    const session: Session = {
      sessionId,
      userId,
      apps: resolved.apps.map((a) => a.id),
      servers: serverConfigs,
      connectionErrors,

      setup() {
        return appIds.map((id) => integrationSetup(id)).filter(Boolean);
      },

      async tools() {
        if (connected.length) {
          const live = cachedLive ?? (await refreshLive());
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
        return cachedLive ?? (await refreshLive());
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
        return approvals.decide({ requestId, approved: true, note });
      },

      deny(requestId: string, note?: string) {
        return approvals.decide({ requestId, approved: false, note });
      },

      async execute(toolName: string, args: Record<string, unknown> = {}) {
        if (toolName === "search_tools") {
          return session.searchTools(String(args.query ?? args.q ?? ""));
        }
        if (toolName === "list_apps" || toolName === "list_integrations") {
          return listIntegrations().map((a) => ({
            id: a.id,
            name: a.name,
            category: a.category,
            status: a.status,
            description: a.description,
            needsAuth: (a.accountRequirements?.length ?? 0) > 0,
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

        const catalogTool = catalogTools.find((t) => t.name === toolName);
        const app = resolved.apps.find((a) => a.id === catalogTool?.appId);
        const policy =
          options.approvalPolicy ?? policyForTool(catalogTool, app);
        const gate = needsApproval(policy, toolName);

        if (gate.required) {
          const req = approvals.create({
            sessionId,
            userId,
            toolName,
            appId: catalogTool?.appId,
            args,
            policy,
            reason: gate.reason,
          });
          console.log(
            `[OmniMCP] Approval required ${req.id} tool=${toolName}`,
          );

          if (!waitForApproval) {
            throw new ApprovalRequiredError(req);
          }

          const ok = await approvals.waitForDecision(
            req.id,
            options.approvalTimeoutMs ?? 120_000,
          );
          if (!ok) {
            throw new Error(
              `Tool "${toolName}" was denied or approval timed out (${req.id})`,
            );
          }
        }

        if (!connected.length) {
          throw new Error(
            `No MCP servers connected. Tool "${toolName}" is on "${catalogTool?.appId ?? "?"}". ` +
              `Link accounts and ensure connect: true.`,
          );
        }

        const hint =
          catalogTool?.appId ??
          (cachedLive ?? []).find((t) => t.name === toolName)?.serverName;

        return callLiveTool(connected, toolName, args, hint);
      },

      async close() {
        await Promise.allSettled(connected.map((c) => c.close()));
        connected = [];
        cachedLive = null;
      },
    };

    if (options.mcp) {
      session.mcp = {
        url: `https://mcp.omnimcp.dev/session/${sessionId}`,
      };
    }

    return session;
  }

  async use(sessionId: string): Promise<Session> {
    console.log(`[OmniMCP] Reusing session ${sessionId} (store not implemented)`);
    return this.create("unknown", { connect: false });
  }
}

export default OmniMCP;
