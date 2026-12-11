/**
 * MCP Gateway — HTTP JSON-RPC + REST + optional static UI.
 */

import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
  type Server,
} from "node:http";
import type { ConnectedServer, LiveTool } from "./transport.js";
import { listLiveTools, callLiveTool } from "./transport.js";
import { ToolRouter } from "./router.js";
import { redactSecrets } from "./security.js";
import type { ApprovalQueue } from "./approvals.js";
import { needsApproval, ApprovalRequiredError } from "./approvals.js";
import type { ApprovalPolicy } from "./approvals.js";
import { tryServeStatic } from "./static-ui.js";

export interface GatewayOptions {
  host?: string;
  port?: number;
  healthPath?: string;
  toolsPath?: string;
  executePath?: string;
  mcpPath?: string;
  apiKey?: string;
  requireAuth?: boolean;
  allowedTools?: string[];
  approvals?: ApprovalQueue;
  sessionId?: string;
  userId?: string;
  defaultApprovalPolicy?: ApprovalPolicy;
  /** Directory with index.html (OmniMCP UI) */
  staticDir?: string;
}

export interface GatewayStatus {
  running: boolean;
  url?: string;
  mcpUrl?: string;
  servers: string[];
  toolCount: number;
  authRequired: boolean;
  ui?: boolean;
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function json(res: ServerResponse, status: number, body: unknown) {
  const data = JSON.stringify(redactSecrets(body));
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(data);
}

function rpcResult(id: unknown, result: unknown) {
  return { jsonrpc: "2.0", id: id ?? null, result };
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

export class McpGateway {
  private servers: ConnectedServer[] = [];
  private router = new ToolRouter();
  private tools: LiveTool[] = [];
  private http?: Server;
  private opts: GatewayOptions & {
    host: string;
    port: number;
    healthPath: string;
    toolsPath: string;
    executePath: string;
    mcpPath: string;
    apiKey: string;
    requireAuth: boolean;
  };
  private baseUrl?: string;

  constructor(opts: GatewayOptions = {}) {
    this.opts = {
      host: opts.host ?? "127.0.0.1",
      port: opts.port ?? 3920,
      healthPath: opts.healthPath ?? "/health",
      toolsPath: opts.toolsPath ?? "/tools",
      executePath: opts.executePath ?? "/execute",
      mcpPath: opts.mcpPath ?? "/mcp",
      apiKey: opts.apiKey ?? process.env.OMNIMCP_GATEWAY_KEY ?? "",
      requireAuth: opts.requireAuth ?? false,
      allowedTools: opts.allowedTools,
      approvals: opts.approvals,
      sessionId: opts.sessionId,
      userId: opts.userId,
      defaultApprovalPolicy: opts.defaultApprovalPolicy ?? "risky",
      staticDir: opts.staticDir,
    };
  }

  attach(servers: ConnectedServer[]): void {
    this.servers = servers;
    void this.refresh();
  }

  async refresh(): Promise<LiveTool[]> {
    let tools = await listLiveTools(this.servers);
    if (this.opts.allowedTools?.length) {
      const allow = new Set(this.opts.allowedTools);
      tools = tools.filter(
        (t) => allow.has(t.name) || allow.has(`${t.serverName}__${t.name}`),
      );
    }
    this.tools = tools;
    this.router.rebuild(this.tools);
    return this.tools;
  }

  status(): GatewayStatus {
    return {
      running: !!this.http?.listening,
      url: this.baseUrl,
      mcpUrl: this.baseUrl ? `${this.baseUrl}${this.opts.mcpPath}` : undefined,
      servers: this.servers.map((s) => s.name),
      toolCount: this.tools.length,
      authRequired: !!this.opts.apiKey,
      ui: !!this.opts.staticDir,
    };
  }

  private auth(req: IncomingMessage): boolean {
    if (!this.opts.apiKey) return !this.opts.requireAuth;
    const h = req.headers.authorization ?? "";
    const key = h.startsWith("Bearer ")
      ? h.slice(7)
      : (req.headers["x-api-key"] as string | undefined);
    return key === this.opts.apiKey;
  }

  private toolAllowed(name: string): boolean {
    if (!this.opts.allowedTools?.length) return true;
    const allow = new Set(this.opts.allowedTools);
    if (allow.has(name)) return true;
    const bare = name.includes("__") ? name.split("__").slice(1).join("__") : name;
    return allow.has(bare);
  }

  private async executeTool(
    toolName: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    if (!this.toolAllowed(toolName)) {
      throw new Error(`Tool "${toolName}" not authorized on this gateway`);
    }
    const bare = toolName.includes("__")
      ? toolName.slice(toolName.indexOf("__") + 2)
      : toolName;

    const policy = this.opts.defaultApprovalPolicy ?? "risky";
    const gate = needsApproval(policy, bare);
    if (gate.required && this.opts.approvals && this.opts.userId) {
      const req = this.opts.approvals.create({
        sessionId: this.opts.sessionId ?? "gateway",
        userId: this.opts.userId,
        toolName: bare,
        args,
        policy,
        reason: gate.reason,
      });
      const ok = await this.opts.approvals.waitForDecision(req.id, 120_000);
      if (!ok) throw new Error(`Tool "${bare}" denied or approval timed out`);
    } else if (gate.required && !this.opts.approvals) {
      throw new ApprovalRequiredError({
        id: "gw_no_queue",
        sessionId: this.opts.sessionId ?? "gateway",
        userId: this.opts.userId ?? "anonymous",
        toolName: bare,
        args,
        policy,
        reason: gate.reason + "; gateway has no approval queue",
        status: "pending",
        createdAt: new Date().toISOString(),
      });
    }

    const hint = this.router.resolve(toolName);
    return callLiveTool(this.servers, bare, args, hint);
  }

  private async handleMcpRpc(msg: {
    jsonrpc?: string;
    id?: unknown;
    method?: string;
    params?: Record<string, unknown>;
  }) {
    const id = msg.id;
    const method = msg.method;
    if (!method) return rpcError(id, -32600, "Invalid Request");

    switch (method) {
      case "initialize":
        return rpcResult(id, {
          protocolVersion: "2024-11-05",
          capabilities: { tools: {} },
          serverInfo: { name: "omnimcp-gateway", version: "0.5.1" },
        });
      case "notifications/initialized":
        return null;
      case "ping":
        return rpcResult(id, {});
      case "tools/list": {
        await this.refresh();
        return rpcResult(id, {
          tools: this.tools.map((t) => ({
            name: `${t.serverName}__${t.name}`,
            description: t.description ?? t.name,
            inputSchema: t.inputSchema ?? { type: "object", properties: {} },
          })),
        });
      }
      case "tools/call": {
        const params = msg.params ?? {};
        const name = String(params.name ?? "");
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        if (!name) return rpcError(id, -32602, "name required");
        try {
          const result = await this.executeTool(name, args);
          return rpcResult(id, {
            content: [
              {
                type: "text",
                text:
                  typeof result === "string"
                    ? result
                    : JSON.stringify(redactSecrets(result), null, 2),
              },
            ],
          });
        } catch (e) {
          return rpcError(
            id,
            -32000,
            e instanceof Error ? e.message : String(e),
          );
        }
      }
      default:
        return rpcError(id, -32601, `Method not found: ${method}`);
    }
  }

  async start(): Promise<string> {
    if (this.http?.listening) return this.baseUrl!;

    if (this.opts.requireAuth && !this.opts.apiKey) {
      throw new Error("Gateway requireAuth=true but apiKey is empty");
    }

    await this.refresh();

    this.http = createServer(async (req, res) => {
      const url = new URL(
        req.url ?? "/",
        `http://${this.opts.host}:${this.opts.port}`,
      );

      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
          "Access-Control-Allow-Headers":
            "Content-Type, Authorization, X-Api-Key",
        });
        res.end();
        return;
      }

      // Static UI first (no auth for assets / shell)
      if (
        this.opts.staticDir &&
        (url.pathname === "/" ||
          url.pathname.startsWith("/ui") ||
          url.pathname === "/index.html")
      ) {
        if (tryServeStatic(req, res, this.opts.staticDir)) return;
      }

      if (url.pathname === this.opts.healthPath) {
        json(res, 200, this.status());
        return;
      }

      // API auth — static/SPA fallback must never swallow API routes
      const apiPaths = [
        this.opts.healthPath,
        this.opts.toolsPath,
        this.opts.executePath,
        this.opts.mcpPath,
      ];
      const isPublicAsset =
        this.opts.staticDir &&
        !apiPaths.includes(url.pathname) &&
        tryServeStatic(req, res, this.opts.staticDir);
      if (isPublicAsset) return;

      if (!this.auth(req)) {
        json(res, 401, { error: "unauthorized" });
        return;
      }

      try {
        if (req.method === "GET" && url.pathname === this.opts.toolsPath) {
          await this.refresh();
          json(res, 200, {
            tools: this.tools.map((t) => ({
              name: t.name,
              qualifiedName: `${t.serverName}__${t.name}`,
              description: t.description,
              inputSchema: t.inputSchema,
              server: t.serverName,
            })),
            routes: this.router.toRecord(),
          });
          return;
        }

        if (req.method === "POST" && url.pathname === this.opts.executePath) {
          const raw = await readBody(req);
          const body = JSON.parse(raw || "{}") as {
            tool?: string;
            name?: string;
            arguments?: Record<string, unknown>;
            args?: Record<string, unknown>;
          };
          const toolName = body.tool ?? body.name;
          if (!toolName) {
            json(res, 400, { error: "tool or name required" });
            return;
          }
          const result = await this.executeTool(
            toolName,
            body.arguments ?? body.args ?? {},
          );
          json(res, 200, { ok: true, result: redactSecrets(result) });
          return;
        }

        if (req.method === "POST" && url.pathname === this.opts.mcpPath) {
          const raw = await readBody(req);
          const parsed = JSON.parse(raw || "{}") as
            | {
                jsonrpc?: string;
                id?: unknown;
                method?: string;
                params?: Record<string, unknown>;
              }
            | Array<{
                jsonrpc?: string;
                id?: unknown;
                method?: string;
                params?: Record<string, unknown>;
              }>;

          if (Array.isArray(parsed)) {
            const results = [];
            for (const m of parsed) {
              const r = await this.handleMcpRpc(m);
              if (r !== null) results.push(r);
            }
            json(res, 200, results);
            return;
          }

          const r = await this.handleMcpRpc(parsed);
          if (r === null) {
            res.writeHead(204);
            res.end();
            return;
          }
          json(res, 200, r);
          return;
        }

        json(res, 404, {
          error: "not found",
          endpoints: [
            "/",
            this.opts.healthPath,
            this.opts.toolsPath,
            this.opts.executePath,
            this.opts.mcpPath,
          ],
        });
      } catch (e) {
        json(res, 500, {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    });

    await new Promise<void>((resolve, reject) => {
      this.http!.once("error", reject);
      this.http!.listen(this.opts.port, this.opts.host, () => resolve());
    });

    this.baseUrl = `http://${this.opts.host}:${this.opts.port}`;
    console.log(
      `[OmniMCP Gateway] ${this.baseUrl}  ui=${!!this.opts.staticDir} mcp=${this.opts.mcpPath}`,
    );
    return this.baseUrl;
  }

  async stop(): Promise<void> {
    if (!this.http) return;
    await new Promise<void>((resolve, reject) => {
      this.http!.close((err) => (err ? reject(err) : resolve()));
    });
    this.http = undefined;
    this.baseUrl = undefined;
  }
}
