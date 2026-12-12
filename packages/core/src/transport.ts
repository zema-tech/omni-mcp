/**
 * MCP transport layer — connects OmniMCP sessions to real MCP servers.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { SSEClientTransport } from "@modelcontextprotocol/sdk/client/sse.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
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

const MAX_HTTP_BODY_BYTES = 10 * 1024 * 1024;

/**
 * Fetch wrapper for remote MCP: hard timeout per request and a response
 * size ceiling (declared or streamed), so a hostile or broken endpoint
 * cannot hang the gateway or exhaust memory. SSE streams count too.
 */
export function limitedFetch(timeoutMs: number): typeof fetch {
  return async (input, init) => {
    const signal = AbortSignal.timeout(timeoutMs);
    const res = await fetch(input, {
      ...init,
      signal: init?.signal
        ? AbortSignal.any([init.signal, signal])
        : signal,
    });
    const declared = Number(res.headers.get("content-length") ?? 0);
    if (declared > MAX_HTTP_BODY_BYTES) {
      await res.body?.cancel().catch(() => {});
      throw new Error(
        `MCP HTTP response too large (${declared} bytes > ${MAX_HTTP_BODY_BYTES})`,
      );
    }
    if (!res.body) return res;
    let seen = 0;
    const counted = res.body.pipeThrough(
      new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          seen += chunk.byteLength;
          if (seen > MAX_HTTP_BODY_BYTES) {
            controller.error(
              new Error(
                `MCP HTTP response too large (>${MAX_HTTP_BODY_BYTES} bytes streamed)`,
              ),
            );
            return;
          }
          controller.enqueue(chunk);
        },
      }),
    );
    return new Response(counted, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  };
}

function assertRemoteUrl(name: string, raw: string): URL {
  const url = new URL(raw);
  const loopback = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
  if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) {
    throw new Error(
      `MCP server "${name}" remote URL must be https (http only on loopback): ${url.origin}`,
    );
  }
  return url;
}

export async function connectServer(
  config: MCPServerConfig,
): Promise<ConnectedServer> {
  const client = new Client(
    { name: "omnimcp-core", version: "0.5.0" },
    { capabilities: {} },
  );
  const timeoutMs = config.timeoutMs ?? 15_000;

  if (config.transport === "http") {
    if (!config.url) {
      throw new Error(`MCP server "${config.name}" (http) needs a url`);
    }
    const url = assertRemoteUrl(config.name, config.url);
    const hasHeaderAuth = Object.keys(config.headers ?? {}).some(
      (k) => k.toLowerCase() === "authorization",
    );
    if (!config.authProvider && !hasHeaderAuth && !config.noAuth) {
      throw new Error(
        `MCP server "${config.name}" is not connected yet: link it from the catalog (OAuth or API key) before connecting`,
      );
    }
    if (config.authProvider && !hasHeaderAuth) {
      const tokens = await config.authProvider.tokens();
      if (!tokens?.access_token && !tokens?.refresh_token) {
        throw new Error(
          `MCP server "${config.name}" has no stored OAuth tokens: complete the OAuth login from the catalog first`,
        );
      }
    }
    const transport = new StreamableHTTPClientTransport(url, {
      authProvider: config.authProvider,
      requestInit: config.headers ? { headers: config.headers } : undefined,
      fetch: limitedFetch(timeoutMs),
      reconnectionOptions: {
        maxRetries: 1,
        initialReconnectionDelay: 500,
        maxReconnectionDelay: 2_000,
        reconnectionDelayGrowFactor: 2,
      },
    });
    await client.connect(transport, { timeout: timeoutMs });
    return {
      name: config.name,
      client,
      close: async () => {
        await transport.terminateSession().catch(() => {});
        await client.close();
      },
    };
  }

  if (config.url) {
    const url = assertRemoteUrl(config.name, config.url);
    const transport = new SSEClientTransport(url, {
      requestInit: config.headers ? { headers: config.headers } : undefined,
      fetch: limitedFetch(timeoutMs),
    });
    await client.connect(transport, { timeout: timeoutMs });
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

  await client.connect(transport, { timeout: timeoutMs });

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
        const result = await s.client.listTools(undefined, { timeout: 30_000 });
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
      const listed = await s.client.listTools(undefined, { timeout: 30_000 });
      const has = (listed.tools ?? []).some((t) => t.name === toolName);
      if (!has) {
        if (serverHint) {
          throw new Error(`Tool "${toolName}" not found on server "${s.name}"`);
        }
        continue;
      }
      return await s.client.callTool(
        { name: toolName, arguments: args },
        undefined,
        { timeout: 60_000 },
      );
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
