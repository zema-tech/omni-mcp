/**
 * @omnimcp/core
 *
 * Open-source alternative to Composio.
 * Sessions + unified MCP gateway + custom MCP servers.
 */

import { APP_CATALOG, resolveApps, type ToolDescriptor } from "./catalog.js";

export type { AppDefinition, ToolDescriptor } from "./catalog.js";
export { APP_CATALOG, resolveApps } from "./catalog.js";

export interface SessionOptions {
  /** App IDs from the OmniMCP catalog (e.g. "e2b-sandbox", "termux", "gmail") */
  apps?: string[];
  /** Extra external MCP servers (stdio or remote URL) */
  servers?: MCPServerConfig[];
  /** Expose a hosted MCP endpoint for this session */
  mcp?: boolean;
  /** Restrict which tools are available (by name) */
  allowedTools?: string[];
  /** Env vars forwarded to local stdio MCP servers (e.g. E2B_API_KEY) */
  env?: Record<string, string>;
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
  /** API key / base URL for self-hosted control plane (future) */
  apiKey?: string;
  baseUrl?: string;
  /** Provider adapter (OpenAI Agents, Anthropic, etc.) */
  provider?: any;
  /** Default env for all sessions (E2B_API_KEY, etc.) */
  env?: Record<string, string>;
}

export interface Session {
  sessionId: string;
  userId: string;
  /** Resolved app ids for this session */
  apps: string[];
  /** MCP server configs attached to this session */
  servers: MCPServerConfig[];
  /** Get tool descriptors (progressive loading; not raw MCP list yet) */
  tools(): Promise<ToolDescriptor[]>;
  /** Execute a tool by name (routes to the owning MCP server) */
  execute(toolName: string, args: Record<string, unknown>): Promise<any>;
  /** MCP endpoint (when mcp: true) */
  mcp?: { url: string };
}

/**
 * Main entry point — mirrors Composio's DX
 *
 * @example
 * ```ts
 * const omni = new OmniMCP({ env: { E2B_API_KEY: process.env.E2B_API_KEY! } });
 * const session = await omni.create("user_123", {
 *   apps: ["e2b-sandbox", "termux"],
 * });
 * const tools = await session.tools();
 * ```
 */
export class OmniMCP {
  private options: OmniMCPOptions;

  constructor(options: OmniMCPOptions = {}) {
    this.options = options;
  }

  /** List known app ids from the built-in catalog */
  listApps(): string[] {
    return Object.keys(APP_CATALOG);
  }

  /**
   * Create a new session for a user (same idea as composio.create)
   */
  async create(userId: string, options: SessionOptions = {}): Promise<Session> {
    const sessionId = `sess_${userId}_${Date.now()}`;
    const appIds = options.apps ?? [];

    const resolved = resolveApps(appIds);
    if (resolved.unknown.length) {
      console.warn(
        `[OmniMCP] Unknown app ids (ignored): ${resolved.unknown.join(", ")}`,
      );
    }

    // Merge catalog servers + explicit servers; inject env
    const sessionEnv = { ...this.options.env, ...options.env };
    const servers: MCPServerConfig[] = [
      ...resolved.servers.map((s) => ({
        ...s,
        env: { ...s.env, ...sessionEnv },
      })),
      ...(options.servers ?? []).map((s) => ({
        ...s,
        env: { ...s.env, ...sessionEnv },
      })),
    ];

    let toolList = resolved.tools;
    if (options.allowedTools?.length) {
      const allow = new Set(options.allowedTools);
      toolList = toolList.filter((t) => allow.has(t.name));
    }

    console.log(`[OmniMCP] Creating session ${sessionId} for user ${userId}`);
    if (resolved.apps.length) {
      console.log(
        `  Apps: ${resolved.apps.map((a) => a.id).join(", ")} (${toolList.length} tools)`,
      );
    }
    if (servers.length) {
      console.log(
        `  Servers: ${servers.map((s) => s.name + (s.url ? `@${s.url}` : "")).join(", ")}`,
      );
    }

    const session: Session = {
      sessionId,
      userId,
      apps: resolved.apps.map((a) => a.id),
      servers,
      async tools() {
        return toolList;
      },
      async execute(toolName: string, args: Record<string, unknown>) {
        const tool = toolList.find((t) => t.name === toolName);
        if (!tool) {
          throw new Error(
            `Unknown tool "${toolName}" in session ${sessionId}. Available: ${
              toolList.map((t) => t.name).join(", ") || "(none)"
            }`,
          );
        }
        // Transport layer (stdio/SSE call into real MCP servers) lands in Phase 2.
        // For now we surface a clear error with routing info.
        const server = servers.find((s) => s.name === tool.appId);
        throw new Error(
          `Tool "${toolName}" is registered on app "${tool.appId}" ` +
            `(server: ${server?.command ?? server?.url ?? "n/a"}). ` +
            `MCP transport execution is not wired yet — start the server standalone ` +
            `or wait for gateway Phase 2.`,
        );
      },
    };

    if (options.mcp) {
      session.mcp = {
        url: `https://mcp.omnimcp.dev/session/${sessionId}`,
      };
    }

    return session;
  }

  /**
   * Re-use an existing session (placeholder — needs session store)
   */
  async use(sessionId: string): Promise<Session> {
    console.log(`[OmniMCP] Reusing session ${sessionId}`);
    return this.create("unknown", {});
  }
}

export default OmniMCP;
