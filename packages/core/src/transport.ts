/**
 * MCP transport layer — connects OmniMCP sessions to real MCP servers.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import type { MCPServerConfig } from "./types.js";

export interface ConnectedServer {
  name: string;
  client: Client;
  close: () => Promise<void>;
}

export interface LiveTool {
  name: string;
  description?: string;
  inputSchema?: Record<string, unknown>;
  serverName: string;
}

/**
 * Environment for a stdio MCP subprocess: only the variables declared for
 * that server (config.env, already isolated per provider by security.ts)
 * plus a small non-secret allowlist the OS/runtime needs. The host process
 * environment — which may hold unrelated API keys — is never inherited.
 */
export const SUBPROCESS_ENV_ALLOWLIST = [
  "PATH",
  "HOME",
  "USER",
  "LOGNAME",
  "SHELL",
  "TMPDIR",
  "TEMP",
  "TMP",
  "LANG",
  "LC_ALL",
  "TERM",
  "NODE_ENV",
  "SystemRoot",
  "windir",
  "APPDATA",
  "LOCALAPPDATA",
] as const;

export function buildSubprocessEnv(
  declared: Record<string, string> | undefined,
  source: NodeJS.ProcessEnv = process.env,
): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of SUBPROCESS_ENV_ALLOWLIST) {
    const v = source[key];
    if (v !== undefined) env[key] = v;
  }
  for (const [k, v] of Object.entries(declared ?? {})) {
    if (v !== undefined) env[k] = v;
  }
  return env;
}

export async function connectServer(
  config: MCPServerConfig,
): Promise<ConnectedServer> {
  const client = new Client(
    { name: "omnimcp-core", version: "0.3.0" },
    { capabilities: {} },
  );

  if (config.transport === "http") {
    throw new Error(
      `MCP server "${config.name}" uses Streamable HTTP, which OmniMCP does not support yet (catalogued as planned)`,
    );
  }

  if (config.url) {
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

  const env = buildSubprocessEnv(config.env);

  const transport = new StdioClientTransport({
    command: config.command,
    args: config.args ?? [],
    env,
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

export async function connectServers(
  configs: MCPServerConfig[],
): Promise<{ connected: ConnectedServer[]; errors: { name: string; error: string }[] }> {
  const connected: ConnectedServer[] = [];
  const errors: { name: string; error: string }[] = [];

  await Promise.all(
    configs.map(async (cfg) => {
      try {
        connected.push(await connectServer(cfg));
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        errors.push({ name: cfg.name, error: msg });
        console.warn(`[OmniMCP] Failed to connect "${cfg.name}": ${msg}`);
      }
    }),
  );

  return { connected, errors };
}

export async function listLiveTools(
  servers: ConnectedServer[],
): Promise<LiveTool[]> {
  const tools: LiveTool[] = [];

  await Promise.all(
    servers.map(async (s) => {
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
    }),
  );

  return tools;
}

export async function callLiveTool(
  servers: ConnectedServer[],
  toolName: string,
  args: Record<string, unknown>,
  serverHint?: string,
): Promise<unknown> {
  const candidates = serverHint
    ? servers.filter((s) => s.name === serverHint)
    : servers;

  if (serverHint && candidates.length === 0) {
    throw new Error(`No connected server named "${serverHint}"`);
  }

  let lastError: unknown;

  for (const s of candidates) {
    try {
      const listed = await s.client.listTools();
      const has = (listed.tools ?? []).some((t) => t.name === toolName);
      if (!has) {
        if (serverHint) {
          throw new Error(`Tool "${toolName}" not found on server "${s.name}"`);
        }
        continue;
      }
      return await s.client.callTool({ name: toolName, arguments: args });
    } catch (e) {
      lastError = e;
      if (serverHint) throw e;
    }
  }

  throw (
    lastError ??
    new Error(
      `Tool "${toolName}" not found on any connected server (${servers.map((s) => s.name).join(", ") || "none"})`,
    )
  );
}
