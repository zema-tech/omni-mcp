import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { AccountStore } from "../accounts.js";
import { SecretVault } from "../auth.js";
import { buildSubprocessEnv } from "../transport.js";
import { McpGateway } from "../gateway.js";
import { ApprovalQueue } from "../approvals.js";
import type { ConnectedServer } from "../transport.js";

function tempDir(): string {
  return mkdtempSync(join(tmpdir(), "omnimcp-secure-"));
}

describe("encrypted credential storage", () => {
  it("never writes plaintext secrets to accounts.json", () => {
    const dir = tempDir();
    const file = join(dir, "accounts.json");
    const store = new AccountStore({ filePath: file });
    store.link({
      userId: "u1",
      provider: "github",
      secrets: { GITHUB_TOKEN: "fake-secret-value-123" },
    });
    const onDisk = readFileSync(file, "utf8");
    assert.equal(onDisk.includes("fake-secret-value-123"), false);
    assert.equal(JSON.parse(onDisk).version, 2);
    // Round-trip through a fresh store (local key file).
    const reopened = new AccountStore({ filePath: file });
    assert.equal(
      reopened.envForProvider("u1", "github").GITHUB_TOKEN,
      "fake-secret-value-123",
    );
    assert.equal(existsSync(join(dir, "vault.key")), true);
  });

  it("migrates a legacy plaintext accounts.json in place", () => {
    const dir = tempDir();
    const file = join(dir, "accounts.json");
    writeFileSync(
      file,
      JSON.stringify([
        {
          id: "acc_old",
          userId: "u1",
          provider: "discord",
          authMethod: "api_key",
          secrets: { DISCORD_TOKEN: "legacy-plain-secret" },
          createdAt: "2026-01-01T00:00:00Z",
          updatedAt: "2026-01-01T00:00:00Z",
        },
      ]),
    );
    const store = new AccountStore({ filePath: file });
    assert.equal(
      store.envForProvider("u1", "discord").DISCORD_TOKEN,
      "legacy-plain-secret",
    );
    const onDisk = readFileSync(file, "utf8");
    assert.equal(onDisk.includes("legacy-plain-secret"), false);
    assert.equal(JSON.parse(onDisk).version, 2);
  });

  it("fails closed with the wrong vault key instead of overwriting", () => {
    const dir = tempDir();
    const file = join(dir, "accounts.json");
    const store = new AccountStore({ filePath: file, vaultKey: "key-one" });
    store.link({
      userId: "u1",
      provider: "github",
      secrets: { GITHUB_TOKEN: "fake" },
    });
    assert.throws(
      () => new AccountStore({ filePath: file, vaultKey: "key-two" }),
      /Cannot decrypt accounts/,
    );
  });

  it("vault encrypts always and migrates legacy plaintext entries", () => {
    const dir = tempDir();
    const file = join(dir, "vault.json");
    writeFileSync(
      file,
      JSON.stringify({ acc1: JSON.stringify({ TOKEN: "plain-vault-secret" }) }),
    );
    const vault = new SecretVault({ filePath: file });
    assert.equal(vault.enabled, true);
    assert.equal(readFileSync(file, "utf8").includes("plain-vault-secret"), false);
    assert.equal(vault.getSecrets("acc1")?.TOKEN, "plain-vault-secret");
    vault.setSecrets("acc2", { TOKEN: "another-fake" });
    assert.equal(readFileSync(file, "utf8").includes("another-fake"), false);
  });
});

describe("subprocess env isolation", () => {
  it("passes only declared env plus the non-secret allowlist", () => {
    const env = buildSubprocessEnv(
      { GITHUB_TOKEN: "declared" },
      {
        PATH: "/usr/bin",
        HOME: "/home/test",
        OMNIMCP_VAULT_KEY: "must-not-leak",
        E2B_API_KEY: "must-not-leak",
        GITHUB_TOKEN: "host-value",
      } as NodeJS.ProcessEnv,
    );
    assert.equal(env.PATH, "/usr/bin");
    assert.equal(env.HOME, "/home/test");
    assert.equal(env.GITHUB_TOKEN, "declared");
    assert.equal(env.OMNIMCP_VAULT_KEY, undefined);
    assert.equal(env.E2B_API_KEY, undefined);
  });
});

function fakeDiscordServer(calls: string[]): ConnectedServer {
  return {
    name: "discord",
    client: {
      listTools: async () => ({
        tools: [{ name: "send_message", description: "Send", inputSchema: {} }],
      }),
      callTool: async ({ name }: { name: string }) => {
        calls.push(name);
        return { ok: true };
      },
    } as never,
    close: async () => {},
  };
}

describe("gateway fail-closed", () => {
  it("requires auth by default, generates a key, restricts CORS, limits body", async () => {
    const gw = new McpGateway({ port: 0, maxBodyBytes: 64 });
    gw.attach([]);
    const base = await gw.start();
    try {
      assert.equal(gw.apiKeyGenerated, true);
      assert.ok(gw.apiKey.length >= 32);

      const noAuth = await fetch(`${base}/health`);
      assert.equal(noAuth.status, 401);

      const wrong = await fetch(`${base}/health`, {
        headers: { Authorization: "Bearer wrong-key" },
      });
      assert.equal(wrong.status, 401);

      const ok = await fetch(`${base}/health`, {
        headers: { Authorization: `Bearer ${gw.apiKey}` },
      });
      assert.equal(ok.status, 200);
      assert.equal((await ok.json()).authRequired, true);

      const evil = await fetch(`${base}/tools`, {
        headers: {
          Authorization: `Bearer ${gw.apiKey}`,
          Origin: "https://evil.example",
        },
      });
      assert.equal(evil.headers.get("access-control-allow-origin"), null);

      const local = await fetch(`${base}/tools`, {
        headers: {
          Authorization: `Bearer ${gw.apiKey}`,
          Origin: base,
        },
      });
      assert.equal(local.headers.get("access-control-allow-origin"), base);

      const big = await fetch(`${base}/execute`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${gw.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ tool: "x", arguments: { pad: "y".repeat(200) } }),
      });
      assert.equal(big.status, 413);
    } finally {
      await gw.stop();
    }
  });

  it("rate limits API requests", async () => {
    const gw = new McpGateway({
      port: 0,
      apiKey: "test-key",
      rateLimitPerMinute: 2,
    });
    gw.attach([]);
    const base = await gw.start();
    try {
      const headers = { Authorization: "Bearer test-key" };
      assert.equal((await fetch(`${base}/health`, { headers })).status, 200);
      assert.equal((await fetch(`${base}/health`, { headers })).status, 200);
      assert.equal((await fetch(`${base}/health`, { headers })).status, 429);
    } finally {
      await gw.stop();
    }
  });

  it("catalog always-policy cannot bypass approval without a queue", async () => {
    const calls: string[] = [];
    const gw = new McpGateway({ port: 0, apiKey: "test-key", userId: "u1" });
    gw.attach([fakeDiscordServer(calls)]);
    const base = await gw.start();
    try {
      const res = await fetch(`${base}/execute`, {
        method: "POST",
        headers: {
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tool: "discord__send_message",
          arguments: { content: "hi" },
        }),
      });
      assert.equal(res.status, 500);
      assert.match((await res.json()).error, /Approval required/);
      assert.deepEqual(calls, []);
    } finally {
      await gw.stop();
    }
  });

  it("always-policy executes only after an approval decision", async () => {
    const calls: string[] = [];
    const approvals = new ApprovalQueue();
    const gw = new McpGateway({
      port: 0,
      apiKey: "test-key",
      userId: "u1",
      approvals,
    });
    gw.attach([fakeDiscordServer(calls)]);
    const base = await gw.start();
    try {
      const pending = fetch(`${base}/execute`, {
        method: "POST",
        headers: {
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tool: "discord__send_message",
          arguments: { content: "hi" },
        }),
      });
      // Wait for the approval request to appear, then approve via HTTP.
      let approvalId = "";
      for (let i = 0; i < 50 && !approvalId; i++) {
        const list = await fetch(`${base}/approvals`, {
          headers: { Authorization: "Bearer test-key" },
        });
        const body = await list.json();
        approvalId = body.approvals[0]?.id ?? "";
        if (!approvalId) await new Promise((r) => setTimeout(r, 20));
      }
      assert.ok(approvalId, "approval request should be pending");
      assert.deepEqual(calls, []);
      const decide = await fetch(`${base}/approvals/${approvalId}/decide`, {
        method: "POST",
        headers: {
          Authorization: "Bearer test-key",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ approved: true }),
      });
      assert.equal(decide.status, 200);
      const res = await pending;
      assert.equal(res.status, 200);
      assert.deepEqual(calls, ["send_message"]);
    } finally {
      await gw.stop();
    }
  });
});
