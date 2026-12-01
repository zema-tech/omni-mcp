/**
 * @omnimcp/core
 *
 * Open-source alternative to Composio — MCP-native.
 * Sessions + gateway + toolkit catalog + real MCP transport.
 *
 * DX inspired by Composio (create session → tools → execute)
 * and Executor (meta-tools skills/execute, credentials never in agent context).
 */

import { APP_CATALOG, resolveApps, type ToolDescriptor } from "./catalog.js";
import {
  connectServers,
  listLiveTools,
  callLiveTool,
  type ConnectedServer,
  type LiveTool,
} from "./transport.js";

export type { AppDefinition, ToolDescriptor } from "./catalog.js";
export { APP_CATALOG, resolveApps } from "./catalog.js";
export type { ConnectedServer, LiveTool } from "./transport.js";

export interface SessionOptions {
  /** App IDs from the OmniMCP catalog (e.g. "e2b-sandbox", "termux") */
  apps?: string[];
  /** Extra external MCP servers (stdio or remote URL) */
  servers?: MCPServerConfig[];
  /** Expose a hosted MCP endpoint for this session (placeholder URL) */
  mcp?: boolean;
  /** Restrict tools by name */
  allowedTools?: string[];
  /** Env forwarded to local stdio MCP servers (E2B_API_KEY, etc.) */
  env?: Record<string, string>;
  /**
   * If true (default), spawn/connect MCP servers on create and use live tools/list.
   * If false, only return catalog descriptors (no subprocesses).
   */
  connect?: boolean;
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
  /** Default env for all sessions */
  env?: Record<string, string>;
}

export interface Session {
  sessionId: string;
  userId: string;
  apps: string[];
  servers: MCPServerConfig[];
  /** Connection errors (server name → message) when connect: true */
  connectionErrors: { name: string; error: string }[];
  /** Catalog + live tools (progressive) */
  tools(): Promise<ToolDescriptor[]>;
  /** Live tools from connected MCP servers only */
  liveTools(): Promise<LiveTool[]>;
  /** Execute a tool by name via MCP transport */
  execute(toolName: string, args?: Record<string, unknown>): Promise<unknown>;
  /** Meta: search tools by keyword (Executor-style skills discovery) */
  searchTools(query: string): Promise<ToolDescriptor[]>;
  /** Tear down connected MCP clients/processes */
  close(): Promise<void>;
  mcp?: { url: string };
}

/**
 * @example
 * ```ts
 * const omni = new OmniMCP({ env: { E2B_API_KEY: process.env.E2B_API_KEY! } });
 * const session = await omni.create("user_123", {
 *   apps: ["e2b-sandbox"],
 *   // termux remote:
 *   // servers: [{ name: "termux", url: "https://xxxx.trycloudflare.com/mcp" }],
 * });
 * const tools = await session.tools();
 * await session.execute("create_sandbox", { resolution: [1280, 720] });
 * await session.close();
 * ```
 */
export class OmniMCP {
  private options: OmniMCPOptions;

  constructor(options: OmniMCPOptions = {}) {
    this.options = options;
  }

  listApps(): string[] {
    return Object.keys(APP_CATALOG);
  }

  async create(userId: string, options: SessionOptions = {}): Promise<Session> {
    const sessionId = `sess_${userId}_${Date.now()}`;
    const appIds = options.apps ?? [];
    const shouldConnect = options.connect !== false;

    const resolved = resolveApps(appIds);
    if (resolved.unknown.length) {
      console.warn(
        `[OmniMCP] Unknown app ids (ignored): ${resolved.unknown.join(", ")}`,
      );
    }

    const sessionEnv = { ...this.options.env, ...options.env };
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
    if (connectionErrors.length) {
      console.log(
        `  Connection errors: ${connectionErrors.map((e) => e.name).join(", ")}`,
      );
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

    const session: Session = {
      sessionId,
      userId,
      apps: resolved.apps.map((a) => a.id),
      servers: serverConfigs,
      connectionErrors,

      async tools() {
        // Prefer live MCP tools/list when connected; fall back to catalog
        if (connected.length) {
          const live = cachedLive ?? (await refreshLive());
          if (live.length) {
            return live.map((t) => ({
              name: t.name,
              description: t.description ?? "",
              appId: t.serverName,
              inputSchema: t.inputSchema,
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

      async execute(toolName: string, args: Record<string, unknown> = {}) {
        // Meta-tools (always local)
        if (toolName === "search_tools") {
          const q = String(args.query ?? args.q ?? "");
          return session.searchTools(q);
        }
        if (toolName === "list_apps") {
          return resolved.apps.map((a) => ({
            id: a.id,
            name: a.name,
            status: a.status,
          }));
        }

        if (!connected.length) {
          const tool = catalogTools.find((t) => t.name === toolName);
          throw new Error(
            `No MCP servers connected. Tool "${toolName}" is registered on "${tool?.appId ?? "?"}" ` +
              `but transport is offline. Check E2B_API_KEY / termux URL, or set connect: true.`,
          );
        }

        const hint =
          catalogTools.find((t) => t.name === toolName)?.appId ??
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
