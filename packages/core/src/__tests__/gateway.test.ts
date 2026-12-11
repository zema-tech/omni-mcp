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
    const gw = new McpGateway({ port: 39321, staticDir: ui });
    const base = await gw.start();
    try {
      const tools = await fetch(`${base}/tools`);
      assert.match(tools.headers.get("content-type") ?? "", /application\/json/);
      assert.deepEqual((await tools.json()).tools, []);

      const shell = await fetch(`${base}/`);
      assert.match(await shell.text(), /control center/);
    } finally {
      await gw.stop();
    }
  });
});
