import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { AccountStore } from "../accounts.js";
import {
  isolateServerEnv,
  enforceApprovalPolicy,
  redactSecrets,
} from "../security.js";
import { needsApproval } from "../approvals.js";
import { ToolRouter } from "../router.js";

describe("approval policy", () => {
  it("always requires approval", () => {
    const g = needsApproval("always", "list_files");
    assert.equal(g.required, true);
  });

  it("risky flags shell", () => {
    assert.equal(needsApproval("risky", "shell").required, true);
    assert.equal(needsApproval("risky", "list_sandboxes").required, false);
  });

  it("session cannot loosen always to never", () => {
    assert.equal(enforceApprovalPolicy("always", "never"), "always");
    assert.equal(enforceApprovalPolicy("risky", "never"), "risky");
    assert.equal(enforceApprovalPolicy("never", "always"), "always");
  });
});

describe("credential isolation", () => {
  it("injects only matching provider secrets per server", () => {
    const accounts = new AccountStore({ filePath: false });
    accounts.link({
      userId: "u1",
      provider: "github",
      secrets: { GITHUB_TOKEN: "gh_secret" },
    });
    accounts.link({
      userId: "u1",
      provider: "e2b",
      secrets: { E2B_API_KEY: "e2b_secret" },
    });

    const servers = isolateServerEnv({
      userId: "u1",
      accounts,
      apps: [
        {
          id: "github",
          name: "GitHub",
          category: "development",
          status: "available",
          hosting: "local",
          description: "x",
          accountRequirements: [
            {
              name: "github",
              provider: "github",
              authMethod: "api_key",
              envKeys: ["GITHUB_TOKEN"],
            },
          ],
        },
        {
          id: "e2b-sandbox",
          name: "E2B",
          category: "system",
          status: "integrated",
          hosting: "local",
          description: "x",
          accountRequirements: [
            {
              name: "e2b",
              provider: "e2b",
              authMethod: "api_key",
              envKeys: ["E2B_API_KEY"],
            },
          ],
        },
      ],
      baseServers: [
        { name: "github", command: "npx", args: [] },
        { name: "e2b-sandbox", command: "node", args: [] },
      ],
    });

    const gh = servers.find((s) => s.name === "github")!;
    const e2b = servers.find((s) => s.name === "e2b-sandbox")!;
    assert.equal(gh.env?.GITHUB_TOKEN, "gh_secret");
    assert.equal(gh.env?.E2B_API_KEY, undefined);
    assert.equal(e2b.env?.E2B_API_KEY, "e2b_secret");
    assert.equal(e2b.env?.GITHUB_TOKEN, undefined);
  });

  it("scopes accounts by userId", () => {
    const accounts = new AccountStore({ filePath: false });
    accounts.link({
      userId: "alice",
      provider: "github",
      secrets: { GITHUB_TOKEN: "a" },
    });
    assert.equal(accounts.list("bob").length, 0);
    assert.equal(accounts.envForProvider("bob", "github").GITHUB_TOKEN, undefined);
  });
});

describe("redactSecrets", () => {
  it("redacts token keys", () => {
    const out = redactSecrets({ api_key: "x", ok: 1 });
    assert.equal((out as any).api_key, "[REDACTED]");
    assert.equal((out as any).ok, 1);
  });
});

describe("ToolRouter", () => {
  it("resolves namespaced tools", () => {
    const r = new ToolRouter();
    r.rebuild([
      { name: "search", serverName: "github" },
      { name: "search", serverName: "notion" },
    ]);
    assert.equal(r.resolve("github__search"), "github");
    assert.equal(r.resolve("notion__search"), "notion");
    assert.equal(r.resolve("search"), "github");
  });
});
