/**
 * MCP Gateway — HTTP JSON-RPC + REST + optional static UI.
 *
 * Fail-closed by default: auth is required (a random key is generated when
 * none is configured — read it from `gateway.apiKey` in the embedding
 * process, or set OMNIMCP_GATEWAY_KEY), CORS only reflects the local UI
 * origin, bodies are size-limited, requests are rate-limited, and tool
 * approval policy comes from the catalog, never loosened by the gateway.
 */

import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
  type Server,
} from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { ConnectedServer, LiveTool } from "./transport.js";
import { listLiveTools, callLiveTool } from "./transport.js";
import { ToolRouter } from "./router.js";
import { redactSecrets, effectiveToolPolicy } from "./security.js";
import { APP_CATALOG } from "./catalog.js";
import type { ApprovalQueue } from "./approvals.js";
import { needsApproval, ApprovalRequiredError } from "./approvals.js";
import type { ApprovalPolicy } from "./approvals.js";
import { tryServeStatic } from "./static-ui.js";
import {
  ConnectionService,
  ConnectionError,
} from "./connections.js";

export interface GatewayOptions {
  host?: string;
  port?: number;
  healthPath?: string;
  toolsPath?: string;
  executePath?: string;
  mcpPath?: string;
  apiKey?: string;
  /** Default true. Set false only for explicit local experiments. */
  requireAuth?: boolean;
  /** Max request body bytes (default 1 MiB). */
  maxBodyBytes?: number;
  /** Max API requests per minute per client IP (default 300, 0 = off). */
  rateLimitPerMinute?: number;
  allowedTools?: string[];
  approvals?: ApprovalQueue;
  sessionId?: string;
  userId?: string;
  defaultApprovalPolicy?: ApprovalPolicy;
  /** Directory with index.html (OmniMCP UI) */
  staticDir?: string;
  /** Catalog connect flow (OAuth/API key). Requires userId. */
  connections?: ConnectionService;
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

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let rejected = false;
    req.on("data", (c: Buffer) => {
      if (rejected) return; // drain and discard; memory stays bounded
      size += c.length;
      if (size > maxBytes) {
        rejected = true;
        chunks.length = 0;
        reject(new HttpError(413, `Request body exceeds ${maxBytes} bytes`));
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJsonBody(raw: string): unknown {
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new HttpError(400, "Request body is not valid JSON");
  }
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
    maxBodyBytes: number;
    rateLimitPerMinute: number;
  };
  private baseUrl?: string;
  private generatedKey = false;
  private rateBuckets = new Map<string, { count: number; resetAt: number }>();

  constructor(opts: GatewayOptions = {}) {
    this.opts = {
      host: opts.host ?? "127.0.0.1",
      port: opts.port ?? 3920,
      healthPath: opts.healthPath ?? "/health",
      toolsPath: opts.toolsPath ?? "/tools",
      executePath: opts.executePath ?? "/execute",
      mcpPath: opts.mcpPath ?? "/mcp",
      apiKey: opts.apiKey ?? process.env.OMNIMCP_GATEWAY_KEY ?? "",
      requireAuth: opts.requireAuth ?? true,
      allowedTools: opts.allowedTools,
      approvals: opts.approvals,
      sessionId: opts.sessionId,
      userId: opts.userId,
      defaultApprovalPolicy: opts.defaultApprovalPolicy ?? "risky",
      staticDir: opts.staticDir,
      connections: opts.connections,
      maxBodyBytes: opts.maxBodyBytes ?? 1024 * 1024,
      rateLimitPerMinute: opts.rateLimitPerMinute ?? 300,
    };
    if (this.opts.requireAuth && !this.opts.apiKey) {
      this.opts.apiKey = randomBytes(32).toString("base64url");
      this.generatedKey = true;
    }
  }

  /**
   * The configured/generated gateway key, for the embedding process only
   * (e.g. host prints a generated key once). Never exposed over HTTP.
   */
  get apiKey(): string {
    return this.opts.apiKey;
  }

  get apiKeyGenerated(): boolean {
    return this.generatedKey;
  }

  attach(servers: ConnectedServer[]): void {
    this.servers = servers;
    void this.refresh();
  }

  /** Adopt a freshly probed connection, replacing any same-name server. */
  async addServer(server: ConnectedServer): Promise<void> {
    const old = this.servers.filter((s) => s.name === server.name);
    this.servers = [
      ...this.servers.filter((s) => s.name !== server.name),
      server,
    ];
    await Promise.allSettled(old.map((s) => s.close()));
    await this.refresh();
  }

  async removeServer(name: string): Promise<void> {
    const old = this.servers.filter((s) => s.name === name);
    this.servers = this.servers.filter((s) => s.name !== name);
    await Promise.allSettled(old.map((s) => s.close()));
    await this.refresh();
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
      authRequired: this.opts.requireAuth,
      ui: !!this.opts.staticDir,
    };
  }


  private connectionService(): ConnectionService {
    if (!this.opts.connections || !this.opts.userId) {
      throw new HttpError(
        409,
        "catalog connections are not configured on this gateway (needs ConnectionService + userId)",
      );
    }
    return this.opts.connections;
  }

  // Public base URL when hosted (Render sets RENDER_EXTERNAL_URL); the
  // OAuth provider must redirect the browser back here, not to loopback.
  private publicBaseUrl(): string | undefined {
    const raw =
      process.env.OMNIMCP_PUBLIC_URL ?? process.env.RENDER_EXTERNAL_URL;
    if (!raw) return undefined;
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" && url.protocol !== "http:") {
        return undefined;
      }
      return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
    } catch {
      return undefined;
    }
  }

  private oauthRedirectUri(): string {
    const publicBase = this.publicBaseUrl();
    if (publicBase) return `${publicBase}/oauth/callback`;
    const boundPort = this.http?.listening
      ? (this.http.address() as { port: number }).port
      : this.opts.port;
    return `http://127.0.0.1:${boundPort}/oauth/callback`;
  }

  /** Probe (initialize + tools/list) and adopt the live server on success. */
  private async probeAndAdopt(appId: string, confirmOptIn?: boolean) {
    const service = this.connectionService();
    const { test, server } = await service.testConnection({
      userId: this.opts.userId!,
      appId,
      confirmOptIn,
      keep: true,
    });
    if (test.ok && server) await this.addServer(server);
    return test;
  }

  private callbackPage(
    req: IncomingMessage,
    res: ServerResponse,
    ok: boolean,
    title: string,
    detail: string,
  ) {
    const esc = (v: string) =>
      v.replace(/[&<>"']/g, (c) =>
        ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
      );
    const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OmniMCP · ${esc(title)}</title><style>body{font-family:system-ui,sans-serif;background:#090b14;color:#e8eaf2;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:34rem;padding:2rem;text-align:center}a{color:#8ab4ff}</style></head><body><main><h1>${ok ? "✓" : "✗"} ${esc(title)}</h1><p>${esc(detail)}</p><p><a href="/#integrations">Torna al catalogo OmniMCP</a></p></main></body></html>`;
    res.writeHead(ok ? 200 : 400, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    });
    res.end(html);
  }

  private auth(req: IncomingMessage): boolean {
    if (!this.opts.requireAuth) return true;
    const h = req.headers.authorization ?? "";
    const key = h.startsWith("Bearer ")
      ? h.slice(7)
      : (req.headers["x-api-key"] as string | undefined);
    if (!key || !this.opts.apiKey) return false;
    // Hash both sides so timingSafeEqual always compares equal lengths.
    const a = createHash("sha256").update(key).digest();
    const b = createHash("sha256").update(this.opts.apiKey).digest();
    return timingSafeEqual(a, b);
  }

  /** CORS: reflect only the local UI origin (same host/port, loopback). */
  private corsOrigin(req: IncomingMessage): string | undefined {
    const origin = req.headers.origin;
    if (!origin) return undefined;
    try {
      const u = new URL(origin);
      const loopback = ["127.0.0.1", "localhost", "::1"].includes(u.hostname);
      const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
      const boundPort = this.http?.listening
        ? (this.http.address() as { port: number }).port
        : this.opts.port;
      if (loopback && port === boundPort) return origin;
    } catch {
      /* not a valid origin */
    }
    return undefined;
  }

  private json(
    req: IncomingMessage,
    res: ServerResponse,
    status: number,
    body: unknown,
  ) {
    const data = JSON.stringify(redactSecrets(body));
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    const origin = this.corsOrigin(req);
    if (origin) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Vary"] = "Origin";
    }
    res.writeHead(status, headers);
    res.end(data);
  }

  private rateLimited(req: IncomingMessage): boolean {
    const limit = this.opts.rateLimitPerMinute;
    if (!limit) return false;
    const ip = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    const bucket = this.rateBuckets.get(ip);
    if (!bucket || bucket.resetAt <= now) {
      this.rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      return false;
    }
    bucket.count += 1;
    return bucket.count > limit;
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

    // Catalog policy wins: a tool marked "always" (e.g. discord
    // send_message) gates even when its name looks harmless, and the
    // gateway default can only tighten it, never loosen it.
    const hint0 = this.router.resolve(toolName);
    const apps = Object.values(APP_CATALOG);
    const app =
      apps.find((a) => a.id === hint0 || a.server?.name === hint0) ??
      apps.find((a) => a.tools?.some((t) => t.name === bare));
    const catalogTool = app?.tools?.find((t) => t.name === bare);
    const policy = effectiveToolPolicy(
      catalogTool,
      app,
      this.opts.defaultApprovalPolicy,
    );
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
    } else if (gate.required) {
      // Fail closed: no queue or no userId means no execution, ever.
      throw new ApprovalRequiredError({
        id: "gw_no_queue",
        sessionId: this.opts.sessionId ?? "gateway",
        userId: this.opts.userId ?? "anonymous",
        toolName: bare,
        args,
        policy,
        reason:
          gate.reason +
          (!this.opts.approvals
            ? "; gateway has no approval queue"
            : "; gateway has no userId for approvals"),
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

    await this.refresh();

    this.http = createServer(async (req, res) => {
      const url = new URL(
        req.url ?? "/",
        `http://${this.opts.host}:${this.opts.port}`,
      );

      if (req.method === "OPTIONS") {
        const origin = this.corsOrigin(req);
        if (!origin) {
          res.writeHead(403);
          res.end();
          return;
        }
        res.writeHead(204, {
          "Access-Control-Allow-Origin": origin,
          "Access-Control-Allow-Methods": "GET,POST,DELETE,OPTIONS",
          "Access-Control-Allow-Headers":
            "Content-Type, Authorization, X-Api-Key",
          Vary: "Origin",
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

      // API auth — static/SPA fallback must never swallow API routes
      const apiPaths = [
        this.opts.healthPath,
        this.opts.toolsPath,
        this.opts.executePath,
        this.opts.mcpPath,
      ];
      const isApiPath =
        apiPaths.includes(url.pathname) ||
        url.pathname === "/approvals" ||
        url.pathname.startsWith("/approvals/") ||
        url.pathname === "/connections" ||
        url.pathname.startsWith("/connections/") ||
        url.pathname === "/oauth/callback";
      const isPublicAsset =
        this.opts.staticDir &&
        !isApiPath &&
        tryServeStatic(req, res, this.opts.staticDir);
      if (isPublicAsset) return;

      // OAuth callback: no gateway key in the browser redirect; the
      // one-time, short-lived state is the credential. Rate limit applies.
      if (req.method === "GET" && url.pathname === "/oauth/callback") {
        if (this.rateLimited(req)) {
          this.callbackPage(req, res, false, "Troppi tentativi", "Riprova tra un minuto dal catalogo.");
          return;
        }
        try {
          const service = this.connectionService();
          const { appId } = await service.finishOAuth({
            code: url.searchParams.get("code") ?? undefined,
            state: url.searchParams.get("state") ?? undefined,
            error: url.searchParams.get("error") ?? undefined,
            errorDescription:
              url.searchParams.get("error_description") ?? undefined,
          });
          const test = await this.probeAndAdopt(appId);
          this.callbackPage(
            req,
            res,
            test.ok,
            test.ok ? "Collegato" : "Login riuscito, prova fallita",
            test.ok
              ? `${appId}: connessione verificata, ${test.toolCount} tool disponibili.`
              : `${appId}: token salvati cifrati, ma la prova di connessione è fallita: ${test.error}`,
          );
        } catch (e) {
          this.callbackPage(
            req,
            res,
            false,
            "Collegamento non riuscito",
            e instanceof Error ? e.message : String(e),
          );
        }
        return;
      }

      if (this.rateLimited(req)) {
        this.json(req, res, 429, { error: "rate limit exceeded" });
        return;
      }

      if (!this.auth(req)) {
        this.json(req, res, 401, { error: "unauthorized" });
        return;
      }

      try {

        if (url.pathname === "/connections" && req.method === "GET") {
          const service = this.connectionService();
          this.json(req, res, 200, {
            connections: service.list(this.opts.userId!),
          });
          return;
        }

        const connMatch = url.pathname.match(
          /^\/connections\/([^/]+)(?:\/(api-key|oauth\/start|test|disconnect))?$/,
        );
        if (connMatch) {
          const service = this.connectionService();
          const userId = this.opts.userId!;
          const appId = decodeURIComponent(connMatch[1]);
          const action = connMatch[2];
          try {
            if (!action && req.method === "GET") {
              this.json(req, res, 200, {
                connection: service.info(userId, appId),
              });
              return;
            }
            if (action === "disconnect" && (req.method === "POST" || req.method === "DELETE")) {
              const connection = service.disconnect(userId, appId);
              await this.removeServer(appId);
              this.json(req, res, 200, { ok: true, connection });
              return;
            }
            if (req.method === "POST" && action) {
              const body = parseJsonBody(
                await readBody(req, this.opts.maxBodyBytes),
              ) as Record<string, unknown>;
              if (action === "api-key") {
                const secrets = (body.secrets ?? {}) as Record<string, string>;
                service.linkApiKey({ userId, appId, secrets });
                const test = await this.probeAndAdopt(
                  appId,
                  body.confirmOptIn === true,
                );
                this.json(req, res, 200, {
                  ok: true,
                  connection: service.info(userId, appId),
                  test,
                });
                return;
              }
              if (action === "oauth/start") {
                const started = await service.startOAuth({
                  userId,
                  appId,
                  redirectUri: this.oauthRedirectUri(),
                  clientId:
                    typeof body.clientId === "string" ? body.clientId : undefined,
                  clientSecret:
                    typeof body.clientSecret === "string"
                      ? body.clientSecret
                      : undefined,
                });
                const test = started.authorized
                  ? await this.probeAndAdopt(appId)
                  : undefined;
                this.json(req, res, 200, {
                  ok: true,
                  ...started,
                  connection: service.info(userId, appId),
                  test,
                });
                return;
              }
              if (action === "test") {
                const test = await this.probeAndAdopt(
                  appId,
                  body.confirmOptIn === true,
                );
                this.json(req, res, 200, {
                  ok: test.ok,
                  connection: service.info(userId, appId),
                  test,
                });
                return;
              }
            }
          } catch (e) {
            if (e instanceof ConnectionError) {
              this.json(req, res, e.status, { error: e.message });
              return;
            }
            throw e;
          }
          this.json(req, res, 405, { error: "method not allowed" });
          return;
        }

        if (req.method === "GET" && url.pathname === this.opts.healthPath) {
          this.json(req, res, 200, this.status());
          return;
        }

        if (req.method === "GET" && url.pathname === "/approvals") {
          const pending = this.opts.approvals
            ? this.opts.approvals.listPending(
                this.opts.sessionId,
                this.opts.userId,
              )
            : [];
          this.json(req, res, 200, { approvals: pending });
          return;
        }

        const decideMatch = url.pathname.match(
          /^\/approvals\/([^/]+)\/decide$/,
        );
        if (req.method === "POST" && decideMatch) {
          if (!this.opts.approvals || !this.opts.userId) {
            this.json(req, res, 409, {
              error: "gateway has no approval queue/user configured",
            });
            return;
          }
          const raw = await readBody(req, this.opts.maxBodyBytes);
          const body = parseJsonBody(raw) as { approved?: unknown };
          if (typeof body.approved !== "boolean") {
            this.json(req, res, 400, { error: "approved (boolean) required" });
            return;
          }
          try {
            const decided = this.opts.approvals.decide({
              requestId: decodeURIComponent(decideMatch[1]),
              approved: body.approved,
              userId: this.opts.userId,
            });
            this.json(req, res, 200, { ok: true, approval: decided });
          } catch (e) {
            this.json(req, res, 409, {
              error: e instanceof Error ? e.message : String(e),
            });
          }
          return;
        }

        if (req.method === "GET" && url.pathname === this.opts.toolsPath) {
          await this.refresh();
          this.json(req, res, 200, {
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
          const raw = await readBody(req, this.opts.maxBodyBytes);
          const body = parseJsonBody(raw) as {
            tool?: string;
            name?: string;
            arguments?: Record<string, unknown>;
            args?: Record<string, unknown>;
          };
          const toolName = body.tool ?? body.name;
          if (!toolName) {
            this.json(req, res, 400, { error: "tool or name required" });
            return;
          }
          const result = await this.executeTool(
            toolName,
            body.arguments ?? body.args ?? {},
          );
          this.json(req, res, 200, { ok: true, result: redactSecrets(result) });
          return;
        }

        if (req.method === "POST" && url.pathname === this.opts.mcpPath) {
          const raw = await readBody(req, this.opts.maxBodyBytes);
          const parsed = parseJsonBody(raw) as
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
            this.json(req, res, 200, results);
            return;
          }

          const r = await this.handleMcpRpc(parsed);
          if (r === null) {
            res.writeHead(204);
            res.end();
            return;
          }
          this.json(req, res, 200, r);
          return;
        }

        this.json(req, res, 404, {
          error: "not found",
          endpoints: [
            "/",
            this.opts.healthPath,
            this.opts.toolsPath,
            this.opts.executePath,
            this.opts.mcpPath,
            "/approvals",
            "/connections",
          ],
        });
      } catch (e) {
        this.json(req, res, e instanceof HttpError ? e.status : 500, {
          error: e instanceof Error ? e.message : String(e),
        });
      }
    });

    await new Promise<void>((resolve, reject) => {
      this.http!.once("error", reject);
      this.http!.listen(this.opts.port, this.opts.host, () => resolve());
    });

    const boundPort = (this.http.address() as { port: number }).port;
    this.baseUrl =
      this.publicBaseUrl() ?? `http://${this.opts.host}:${boundPort}`;
    console.log(
      `[OmniMCP Gateway] ${this.baseUrl}  ui=${!!this.opts.staticDir} mcp=${this.opts.mcpPath} auth=${this.opts.requireAuth ? "required" : "OFF (explicit)"}`,
    );
    return this.baseUrl;
  }

  async stop(): Promise<void> {
    const servers = this.servers;
    this.servers = [];
    await Promise.allSettled(servers.map((s) => s.close()));
    if (!this.http) return;
    await new Promise<void>((resolve, reject) => {
      this.http!.close((err) => (err ? reject(err) : resolve()));
    });
    this.http = undefined;
    this.baseUrl = undefined;
  }
}
