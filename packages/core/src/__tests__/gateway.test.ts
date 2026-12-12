import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { McpGateway } from "../gateway.js";

describe("gateway with static UI", () => {
  it("serves /tools as JSON, not the SPA shell", async () => {
    const ui = mkdtempSync(join(tmpdir(), "omnimcp-ui-"));
    writeFileSync(join(ui, "index.html"), "<html>control center</html>");
    const gw = new McpGateway({ port: 0, staticDir: ui, apiKey: "test-key" });
    const base = await gw.start();
    try {
      const noAuth = await fetch(`${base}/tools`);
      assert.equal(noAuth.status, 401);
      const tools = await fetch(`${base}/tools`, {
        headers: { Authorization: "Bearer test-key" },
      });
      assert.match(tools.headers.get("content-type") ?? "", /application\/json/);
      assert.deepEqual((await tools.json()).tools, []);

      const approvals = await fetch(`${base}/approvals`, {
        headers: { Authorization: "Bearer test-key" },
      });
      assert.match(
        approvals.headers.get("content-type") ?? "",
        /application\/json/,
      );
      assert.deepEqual((await approvals.json()).approvals, []);

      const shell = await fetch(`${base}/`);
      assert.match(await shell.text(), /control center/);
    } finally {
      await gw.stop();
    }
  });
});
