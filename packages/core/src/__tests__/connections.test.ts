import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountStore } from "../accounts.js";
import { ConnectionService } from "../connections.js";
import { McpGateway } from "../gateway.js";
import type { AppDefinition } from "../catalog.js";

/**
 * Catalog connect flow against local mocks only: a mock OAuth authorization
 * server + Streamable HTTP MCP endpoint, and a stdio fixture. No vendor
 * server is contacted and no real credential exists in these tests.
 */

const ACCESS_1 = "mock-access-token-one";
const ACCESS_2 = "mock-access-token-two";
const API_SECRET = "mock-api-secret-value";

interface MockState {
  base: string;
  server: Server;
  usedCodes: Set<string>;
  mcpMethods: string[];
  sawSessionHeader: boolean;
  tokenGrants: string[];
}

async function startMock(): Promise<MockState> {
  const state: MockState = {
    base: "",
    server: undefined as unknown as Server,
    usedCodes: new Set(),
    mcpMethods: [],
    sawSessionHeader: false,
    tokenGrants: [],
  };
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const json = (status: number, body: unknown, headers = {}) => {
      res.writeHead(status, { "Content-Type": "application/json", ...headers });
      res.end(JSON.stringify(body));
    };
    const body = await new Promise<string>((resolve) => {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    });

    if (url.pathname === "/.well-known/oauth-protected-resource/mcp") {
      return json(200, {
        resource: `${state.base}/mcp`,
        authorization_servers: [state.base],
        scopes_supported: ["read"],
      });
    }
    if (url.pathname === "/.well-known/oauth-authorization-server") {
      return json(200, {
        issuer: state.base,
        authorization_endpoint: `${state.base}/authorize`,
        token_endpoint: `${state.base}/token`,
        registration_endpoint: `${state.base}/register`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"],
      });
    }
    if (url.pathname === "/register" && req.method === "POST") {
      const meta = JSON.parse(body || "{}");
      return json(201, {
        client_id: "mock-client",
        redirect_uris: meta.redirect_uris,
        token_endpoint_auth_method: "none",
      });
    }
    if (url.pathname === "/token" && req.method === "POST") {
      const params = new URLSearchParams(body);
      const grant = params.get("grant_type") ?? "";
      state.tokenGrants.push(grant);
      if (grant === "authorization_code") {
        const code = params.get("code") ?? "";
        if (code !== "good-code" || state.usedCodes.has(code)) {
          return json(400, { error: "invalid_grant" });
        }
        if (!params.get("code_verifier")) {
          return json(400, { error: "invalid_request" });
        }
        state.usedCodes.add(code);
        return json(200, {
          access_token: ACCESS_1,
          refresh_token: "mock-refresh-one",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "read",
        });
      }
      if (grant === "refresh_token") {
        if (params.get("refresh_token") !== "mock-refresh-one") {
          return json(400, { error: "invalid_grant" });
        }
        return json(200, {
          access_token: ACCESS_2,
          refresh_token: "mock-refresh-two",
          token_type: "Bearer",
          expires_in: 3600,
          scope: "read",
        });
      }
      return json(400, { error: "unsupported_grant_type" });
    }
    if (url.pathname === "/mcp" && req.method === "POST") {
      const authz = req.headers.authorization ?? "";
      if (authz !== `Bearer ${ACCESS_1}` && authz !== `Bearer ${ACCESS_2}`) {
        res.writeHead(401, {
          "WWW-Authenticate": `Bearer resource_metadata="${state.base}/.well-known/oauth-protected-resource/mcp"`,
        });
        return res.end();
      }
      if (req.headers["mcp-session-id"] === "mock-session") {
        state.sawSessionHeader = true;
      }
      const msg = JSON.parse(body || "{}");
      state.mcpMethods.push(msg.method);
      if (msg.method === "initialize") {
        return json(
          200,
          {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              protocolVersion: msg.params?.protocolVersion ?? "2025-03-26",
              capabilities: { tools: {} },
              serverInfo: { name: "mock-remote", version: "1.0.0" },
            },
          },
          { "Mcp-Session-Id": "mock-session" },
        );
      }
      if (msg.method === "notifications/initialized") {
        res.writeHead(202);
        return res.end();
      }
      if (msg.method === "tools/list") {
        // Answer as an SSE stream to prove the transport parses it.
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        return res.end(
          `event: message\ndata: ${JSON.stringify({
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              tools: [
                {
                  name: "mock_read",
                  description: "Read-only mock tool",
                  inputSchema: { type: "object", properties: {} },
                },
              ],
            },
          })}\n\n`,
        );
      }
      return json(200, {
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32601, message: "method not found" },
      });
    }
    if (url.pathname === "/mcp" && req.method === "DELETE") {
      res.writeHead(200);
      return res.end();
    }
    if (url.pathname === "/mcp" && req.method === "GET") {
      res.writeHead(405);
      return res.end();
    }
    return json(404, { error: "not found" });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", resolve),
  );
  const port = (server.address() as { port: number }).port;
  state.base = `http://127.0.0.1:${port}`;
  state.server = server;
  return state;
}

function fixtureCatalog(base: string, stdioScript: string): Record<string, AppDefinition> {
  return {
    "mock-remote": {
      id: "mock-remote",
      name: "Mock Remote",
      category: "test",
      status: "available",
      hosting: "remote",
      description: "Mock hosted OAuth server",
      endpoint: `${base}/mcp`,
      oauthScopes: ["read"],
      defaultApproval: "risky",
      accountRequirements: [
        {
          name: "mock-remote",
          provider: "mock-remote",
          authMethod: "oauth",
          envKeys: [],
          description: "OAuth read scope",
        },
      ],
      server: { name: "mock-remote", url: `${base}/mcp`, transport: "http" },
      tools: [],
    },
    "mock-local": {
      id: "mock-local",
      name: "Mock Local",
      category: "test",
      status: "available",
      hosting: "local",
      description: "Mock stdio server",
      defaultApproval: "risky",
      accountRequirements: [
        {
          name: "mock-local",
          provider: "mock-local",
          authMethod: "api_key",
          envKeys: ["MOCK_API_KEY"],
          description: "Mock API key",
        },
      ],
      server: {
        name: "mock-local",
        command: process.execPath,
        args: [stdioScript],
        transport: "stdio",
      },
      tools: [],
    },
  };
}

describe("catalog connections (mock OAuth + MCP HTTP + stdio fixture)", () => {
  let mock: MockState;
  let dir: string;
  let accountsFile: string;
  let accounts: AccountStore;
  let service: ConnectionService;
  let methodsFile: string;

  before(async () => {
    mock = await startMock();
    dir = mkdtempSync(join(tmpdir(), "omnimcp-connect-"));
    accountsFile = join(dir, "accounts.json");
    methodsFile = join(dir, "methods.log");
    const stdioScript = join(dir, "fixture.mjs");
    writeFileSync(
      stdioScript,
      `
import { appendFileSync } from "node:fs";
let buf = "";
process.stdin.on("data", (c) => {
  buf += c;
  let i;
  while ((i = buf.indexOf("\\n")) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    if (!line.trim()) continue;
    const msg = JSON.parse(line);
    appendFileSync(${JSON.stringify(methodsFile)}, msg.method + "\\n");
    if (msg.method === "initialize") {
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {
        protocolVersion: msg.params?.protocolVersion ?? "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "mock-local", version: "1.0.0" },
      }}) + "\\n");
    } else if (msg.method === "tools/list") {
      const envOk = process.env.MOCK_API_KEY === ${JSON.stringify(API_SECRET)};
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: msg.id, result: {
        tools: [{ name: envOk ? "fixture_tool" : "missing_env",
          description: "fixture", inputSchema: { type: "object", properties: {} } }],
      }}) + "\\n");
    }
  }
});
`,
    );
    accounts = new AccountStore({ filePath: accountsFile, vaultKey: "test-key" });
    service = new ConnectionService({
      accounts,
      catalog: fixtureCatalog(mock.base, stdioScript),
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => mock.server.close(() => resolve()));
  });

  it("links an API key encrypted, rejects undeclared env, probes tools/list only", async () => {
    assert.throws(
      () =>
        service.linkApiKey({
          userId: "local",
          appId: "mock-local",
          secrets: { MOCK_API_KEY: API_SECRET, EVIL: "x" },
        }),
      /not declared/,
    );
    const info = service.linkApiKey({
      userId: "local",
      appId: "mock-local",
      secrets: { MOCK_API_KEY: API_SECRET },
    });
    assert.equal(info.linked, true);
    assert.ok(!JSON.stringify(info).includes(API_SECRET));
    assert.ok(!readFileSync(accountsFile, "utf8").includes(API_SECRET));

    const { test } = await service.testConnection({
      userId: "local",
      appId: "mock-local",
    });
    assert.equal(test.ok, true, test.error);
    assert.deepEqual(test.tools, ["fixture_tool"]);
    const methods = readFileSync(methodsFile, "utf8").trim().split("\n");
    assert.ok(methods.includes("initialize"));
    assert.ok(methods.includes("tools/list"));
    assert.ok(!methods.includes("tools/call"), "probe must never call a tool");
  });

  it("runs OAuth discovery+DCR+PKCE, one-time state, encrypted tokens, HTTP probe", async () => {
    const redirectUri = "http://127.0.0.1:3920/oauth/callback";
    const started = await service.startOAuth({
      userId: "local",
      appId: "mock-remote",
      redirectUri,
    });
    assert.ok(started.authorizationUrl);
    const url = new URL(started.authorizationUrl!);
    assert.equal(url.pathname, "/authorize");
    assert.equal(url.searchParams.get("code_challenge_method"), "S256");
    assert.ok(url.searchParams.get("code_challenge"));
    assert.equal(url.searchParams.get("scope"), "read");
    assert.ok(url.searchParams.get("nonce"));
    const state = url.searchParams.get("state")!;

    await assert.rejects(
      service.finishOAuth({ code: "good-code", state: "wrong-state" }),
      /state is invalid or expired/,
    );

    const done = await service.finishOAuth({ code: "good-code", state });
    assert.equal(done.appId, "mock-remote");
    const info = service.info("local", "mock-remote");
    assert.equal(info.linked, true);
    assert.ok(info.expiresAt);
    const onDisk = readFileSync(accountsFile, "utf8");
    assert.ok(!onDisk.includes(ACCESS_1), "access token must be encrypted");
    assert.ok(!onDisk.includes("mock-refresh-one"));

    // State is one-time even after success.
    await assert.rejects(
      service.finishOAuth({ code: "good-code", state }),
      /state is invalid or expired/,
    );

    const { test } = await service.testConnection({
      userId: "local",
      appId: "mock-remote",
    });
    assert.equal(test.ok, true, test.error);
    assert.deepEqual(test.tools, ["mock_read"]);
    assert.ok(mock.sawSessionHeader, "session id header must be echoed");
    assert.ok(!mock.mcpMethods.includes("tools/call"));
  });

  it("rejects provider errors and reused codes, refreshes stored tokens", async () => {
    const redirectUri = "http://127.0.0.1:3920/oauth/callback";
    const s1 = await service.startOAuth({
      userId: "local",
      appId: "mock-remote",
      redirectUri,
    });
    // Stored refresh token is used first: authorized without redirect.
    assert.equal(s1.authorized, true);
    assert.ok(mock.tokenGrants.includes("refresh_token"));

    const fresh = new ConnectionService({
      accounts: new AccountStore({
        filePath: join(dir, "accounts2.json"),
        vaultKey: "test-key",
      }),
      catalog: fixtureCatalog(mock.base, join(dir, "fixture.mjs")),
    });
    const s2 = await fresh.startOAuth({
      userId: "local",
      appId: "mock-remote",
      redirectUri,
    });
    const state2 = new URL(s2.authorizationUrl!).searchParams.get("state")!;
    await assert.rejects(
      fresh.finishOAuth({
        state: state2,
        error: "access_denied",
        errorDescription: "user said no",
      }),
      /access_denied/,
    );
    const s3 = await fresh.startOAuth({
      userId: "local",
      appId: "mock-remote",
      redirectUri,
    });
    const state3 = new URL(s3.authorizationUrl!).searchParams.get("state")!;
    // good-code was already consumed in the previous test.
    await assert.rejects(
      fresh.finishOAuth({ code: "good-code", state: state3 }),
      /code exchange failed/,
    );
  });

  it("gateway exposes connections behind auth and callback by state only", async () => {
    const gwAccounts = new AccountStore({
      filePath: join(dir, "accounts3.json"),
      vaultKey: "test-key",
    });
    const gwService = new ConnectionService({
      accounts: gwAccounts,
      catalog: fixtureCatalog(mock.base, join(dir, "fixture.mjs")),
    });
    const ui = mkdtempSync(join(tmpdir(), "omnimcp-ui-"));
    writeFileSync(join(ui, "index.html"), "<html>control center</html>");
    const gw = new McpGateway({
      port: 0,
      staticDir: ui,
      apiKey: "test-key",
      userId: "local",
      connections: gwService,
    });
    const base = await gw.start();
    const auth = { Authorization: "Bearer " + "test" + "-key" };
    try {
      assert.equal((await fetch(`${base}/connections`)).status, 401);
      const list = await fetch(`${base}/connections`, { headers: auth });
      assert.equal(list.status, 200);
      assert.equal((await list.json()).connections.length, 2);

      const bad = await fetch(`${base}/connections/mock-local/api-key`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ secrets: { NOPE: "x" } }),
      });
      assert.equal(bad.status, 400);

      const linked = await fetch(`${base}/connections/mock-local/api-key`, {
        method: "POST",
        headers: { ...auth, "Content-Type": "application/json" },
        body: JSON.stringify({ secrets: { MOCK_API_KEY: API_SECRET } }),
      });
      const linkedBody = await linked.json();
      assert.equal(linked.status, 200);
      assert.equal(linkedBody.test.ok, true);
      assert.ok(!JSON.stringify(linkedBody).includes(API_SECRET));

      // Fresh mock code for the gateway flow. Hosted deploys must send the
      // browser back to the public URL, not loopback.
      mock.usedCodes.delete("good-code");
      process.env.OMNIMCP_PUBLIC_URL = "https://omni.example/";
      const started = await fetch(
        `${base}/connections/mock-remote/oauth/start`,
        {
          method: "POST",
          headers: { ...auth, "Content-Type": "application/json" },
          body: "{}",
        },
      );
      const startedBody = await started.json();
      assert.equal(started.status, 200, JSON.stringify(startedBody));
      const authorizationUrl = new URL(startedBody.authorizationUrl);
      assert.equal(
        authorizationUrl.searchParams.get("redirect_uri"),
        "https://omni.example/oauth/callback",
      );
      const state = authorizationUrl.searchParams.get("state");

      const wrong = await fetch(
        `${base}/oauth/callback?code=good-code&state=wrong`,
      );
      assert.equal(wrong.status, 400);

      const callback = await fetch(
        `${base}/oauth/callback?code=good-code&state=${state}`,
      );
      const html = await callback.text();
      assert.equal(callback.status, 200, html);
      assert.ok(html.includes("Collegato"));
      assert.ok(!html.includes(ACCESS_1));

      const tools = await fetch(`${base}/tools`, { headers: auth });
      const toolNames = (await tools.json()).tools.map(
        (t: { qualifiedName: string }) => t.qualifiedName,
      );
      assert.ok(toolNames.includes("mock-remote__mock_read"));
      assert.ok(toolNames.includes("mock-local__fixture_tool"));

      const disconnected = await fetch(
        `${base}/connections/mock-remote/disconnect`,
        { method: "POST", headers: auth },
      );
      assert.equal(disconnected.status, 200);
      assert.equal((await disconnected.json()).connection.linked, false);
      assert.ok(
        !existsSync(join(dir, "accounts3.json")) ||
          !readFileSync(join(dir, "accounts3.json"), "utf8").includes(
            ACCESS_1,
          ),
      );
    } finally {
      delete process.env.OMNIMCP_PUBLIC_URL;
      await gw.stop();
    }
  });
});
