/**
 * MCP Gateway — one HTTP endpoint that multiplexes many MCP servers.
 *
 * Clients speak MCP over SSE/HTTP to the gateway; the gateway routes
 * tools/list and tools/call to the underlying connected servers.
 */

import { createServer, type IncomingMessage, type ServerResponse, type Server } from "node:http";
import type { ConnectedServer, LiveTool } from "./transport.js";
import { listLiveTools, callLiveTool } from "./transport.js";
import { ToolRouter } from "./router.js";

export interface GatewayOptions {
  host?: string;
  port?: number;
  /** Path for health check */
  healthPath?: string;
  /** Path for JSON tools API */
  toolsPath?: string;
  /** Path for JSON execute API */
  executePath?: string;
  /** Optional bearer token */
  apiKey?: string;
}

export interface GatewayStatus {
  running: boolean;
  url?: string;
  servers: string[];
  toolCount: number;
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
  const data = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  });
  res.end(data);
}

export class McpGateway {
  private servers: ConnectedServer[] = [];
  private router = new ToolRouter();
  private tools: LiveTool[] = [];
  private http?: Server;
  private opts: Required<GatewayOptions>;
  private baseUrl?: string;

  constructor(opts: GatewayOptions = {}) {
    this.opts = {
      host: opts.host ?? "127.0.0.1",
      port: opts.port ?? 3920,
      healthPath: opts.healthPath ?? "/health",
      toolsPath: opts.toolsPath ?? "/tools",
      executePath: opts.executePath ?? "/execute",
      apiKey: opts.apiKey ?? "",
    };
  }

  attach(servers: ConnectedServer[]): void {
    this.servers = servers;
    void this.refresh();
  }

  async refresh(): Promise<LiveTool[]> {
    this.tools = await listLiveTools(this.servers);
    this.router.rebuild(this.tools);
    return this.tools;
  }

  status(): GatewayStatus {
    return {
      running: !!this.http?.listening,
      url: this.baseUrl,
      servers: this.servers.map((s) => s.name),
      toolCount: this.tools.length,
    };
  }

  private auth(req: IncomingMessage): boolean {
    if (!this.opts.apiKey) return true;
    const h = req.headers.authorization ?? "";
    const key = h.startsWith("Bearer ") ? h.slice(7) : (req.headers["x-api-key"] as string);
    return key === this.opts.apiKey;
  }

  async start(): Promise<string> {
    if (this.http?.listening) return this.baseUrl!;

    await this.refresh();

    this.http = createServer(async (req, res) => {
      const url = new URL(req.url ?? "/", `http://${this.opts.host}:${this.opts.port}`);

      if (req.method === "OPTIONS") {
        res.writeHead(204, {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Api-Key",
        });
        res.end();
        return;
      }

      if (url.pathname === this.opts.healthPath) {
        json(res, 200, this.status());
        return;
      }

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
          const args = body.arguments ?? body.args ?? {};
          const hint = this.router.resolve(toolName);
          // strip namespace for actual MCP call
          const bare = toolName.includes("__")
            ? toolName.slice(toolName.indexOf("__") + 2)
            : toolName;
          const result = await callLiveTool(
            this.servers,
            bare,
            args,
            hint,
          );
          json(res, 200, { ok: true, result });
          return;
        }

        json(res, 404, {
          error: "not found",
          endpoints: [
            this.opts.healthPath,
            this.opts.toolsPath,
            this.opts.executePath,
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
    console.log(`[OmniMCP Gateway] listening on ${this.baseUrl}`);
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
