/**
 * MCP transport layer — connects OmniMCP sessions to real MCP servers.
 *
 * Patterns inspired by:
 * - Composio: toolkit sessions, progressive tool loading
 * - Executor: apps as process boundaries, credentials stay in env (never in agent context)
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import type { MCPServerConfig } from "./index.js";

export interface ConnectedServer {
  name: string;
  client: Client;
  /** Close transport + client */
  close: () => Promise<void>;
}

export interface LiveTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  /** Owning server name (= app id when from catalog) */
  serverName: string;
}

/**
 * Connect to one MCP server (stdio subprocess or remote SSE/HTTP URL).
 * Credentials are passed only via env / headers — never returned to the agent.
 */
export async function connectServer(
  config: MCPServerConfig,
): Promise<ConnectedServer> {
  const client = new Client(
    { name: "omnimcp-core", version: "0.2.0" },
    { capabilities: {} },
  );

  if (config.url) {
    // Remote MCP (Termux over LAN / Cloudflare tunnel, hosted endpoints)
    const url = new URL(config.url);
    const transport = new SSEClientTransport(url);
    await client.connect(transport);
    return {
      name: config.name,
      client,
      close: async () => {
        await client.close();
      },
    };
  }

  if (!config.command) {
    throw new Error(
      `MCP server "${config.name}" needs either command (stdio) or url (SSE)`,
    );
  }

  const transport = new StdioClientTransport({
    command: config.command,
    args: config.args ?? [],
    env: {
      ...process.env,
      ...config.env,
    } as Record<string, string>,
  });

  await client.connect(transport);

  return {
    name: config.name,
    client,
    close: async () => {
      await client.close();
    },
  };
}

/** Connect many servers; skip failures so one broken toolkit does not kill the session */
export async function connectServers(
  configs: MCPServerConfig[],
): Promise<{ connected: ConnectedServer[]; errors: { name: string; error: string }[] }> {
  const connected: ConnectedServer[] = [];
  const errors: { name: string; error: string }[] = [];

  for (const cfg of configs) {
    try {
      const c = await connectServer(cfg);
      connected.push(c);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      errors.push({ name: cfg.name, error: msg });
      console.warn(`[OmniMCP] Failed to connect server "${cfg.name}": ${msg}`);
    }
  }

  return { connected, errors };
}

/** Aggregate tools/list from all connected servers */
export async function listLiveTools(
  servers: ConnectedServer[],
): Promise<LiveTool[]> {
  const tools: LiveTool[] = [];

  for (const s of servers) {
    try {
      const result = await s.client.listTools();
      for (const t of result.tools ?? []) {
        tools.push({
          name: t.name,
          description: t.description,
          inputSchema: t.inputSchema as Record<string, unknown> | undefined,
          serverName: s.name,
        });
      }
    } catch (e) {
      console.warn(
        `[OmniMCP] listTools failed for "${s.name}":`,
        e instanceof Error ? e.message : e,
      );
    }
  }

  return tools;
}

/** Call a tool on the server that owns it */
export async function callLiveTool(
  servers: ConnectedServer[],
  toolName: string,
  args: Record<string, unknown>,
  serverHint?: string,
): Promise<unknown> {
  const candidates = serverHint
    ? servers.filter((s) => s.name === serverHint)
    : servers;

  // Prefer explicit hint; otherwise find server that lists the tool
  for (const s of candidates) {
    try {
      const listed = await s.client.listTools();
      const has = (listed.tools ?? []).some((t) => t.name === toolName);
      if (!has && serverHint === undefined) continue;
      if (!has && serverHint) {
        throw new Error(`Tool "${toolName}" not found on server "${s.name}"`);
      }

      const result = await s.client.callTool({ name: toolName, arguments: args });
      return result;
    } catch (e) {
      if (serverHint) throw e;
      // try next server
    }
  }

  throw new Error(
    `Tool "${toolName}" not found on any connected server (${servers.map((s) => s.name).join(", ") || "none"})`,
  );
}
