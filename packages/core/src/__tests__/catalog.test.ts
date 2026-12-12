import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { APP_CATALOG, resolveApps } from "../catalog.js";
import { connectServer } from "../transport.js";

/**
 * Anti-divergence guard: catalog.ts, registry/apps.json and the UI copy in
 * ui/app.js must describe the same 86 servers. A local npx/uvx launch must
 * be version-pinned, a vendor-hosted remote must never look self-hosted,
 * and every entry needs an approval default.
 */

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

interface RegistryApp {
  id: string;
  status: string;
  hosting: string;
  package?: string;
  endpoint?: string;
  auth?: { env?: string[] };
}

const registry = JSON.parse(
  readFileSync(join(root, "registry", "apps.json"), "utf8"),
) as { apps: RegistryApp[] };
const uiSource = readFileSync(join(root, "ui", "app.js"), "utf8");

/** Pinned package spec from a launch command, e.g. "pkg@1.2.3". */
function pinnedSpec(appId: string): string | undefined {
  const server = APP_CATALOG[appId]?.server;
  if (!server || (server.command !== "npx" && server.command !== "uvx")) {
    return undefined;
  }
  const args = server.args ?? [];
  const from = args.indexOf("--from");
  if (from >= 0) return args[from + 1];
  return args.find((a) => !a.startsWith("-") && a.includes("@"));
}

describe("catalog", () => {
  it("has 86 entries: 27 local, 59 vendor-hosted remote", () => {
    const apps = Object.values(APP_CATALOG);
    assert.equal(apps.length, 86);
    assert.equal(apps.filter((a) => a.hosting === "local").length, 27);
    assert.equal(apps.filter((a) => a.hosting === "remote").length, 59);
  });

  it("registry/apps.json mirrors id, status, hosting, package, endpoint, auth env", () => {
    assert.equal(registry.apps.length, 86);
    for (const entry of registry.apps) {
      const app = APP_CATALOG[entry.id];
      assert.ok(app, `registry entry ${entry.id} missing from catalog.ts`);
      assert.equal(entry.status, app.status, `${entry.id} status`);
      assert.equal(entry.hosting, app.hosting, `${entry.id} hosting`);
      assert.equal(entry.endpoint, app.endpoint, `${entry.id} endpoint`);
      const spec = pinnedSpec(entry.id);
      if (spec) assert.equal(entry.package, spec, `${entry.id} pinned package`);
      const catalogEnv = (app.accountRequirements ?? [])
        .flatMap((r) => r.envKeys)
        .sort();
      assert.deepEqual(
        [...(entry.auth?.env ?? [])].sort(),
        catalogEnv,
        `${entry.id} auth env`,
      );
    }
    for (const id of Object.keys(APP_CATALOG)) {
      assert.ok(
        registry.apps.some((a) => a.id === id),
        `catalog entry ${id} missing from registry/apps.json`,
      );
    }
  });

  it("ui/app.js copy lists the same ids with the same status and hosting", () => {
    const uiEntries = [
      ...uiSource.matchAll(
        /\{ id: "([^"]+)", name: "[^"]+", category: "[^"]+", status: "([^"]+)", hosting: "([^"]+)"/g,
      ),
    ].map((m) => ({ id: m[1], status: m[2], hosting: m[3] }));
    assert.equal(uiEntries.length, 86);
    for (const entry of uiEntries) {
      const app = APP_CATALOG[entry.id];
      assert.ok(app, `ui entry ${entry.id} missing from catalog.ts`);
      assert.equal(entry.status, app.status, `${entry.id} ui status`);
      assert.equal(entry.hosting, app.hosting, `${entry.id} ui hosting`);
    }
  });

  it("every local npx/uvx launch is version-pinned, never @latest", () => {
    for (const app of Object.values(APP_CATALOG)) {
      const server = app.server;
      if (!server || (server.command !== "npx" && server.command !== "uvx")) {
        continue;
      }
      const spec = pinnedSpec(app.id);
      assert.ok(spec, `${app.id} launch is not pinned`);
      assert.match(spec, /@\d/, `${app.id} pin has no version: ${spec}`);
      assert.ok(!spec.includes("latest"), `${app.id} must not use @latest`);
    }
  });

  it("remotes are available OAuth entries; planned locals never launch", () => {
    for (const app of Object.values(APP_CATALOG)) {
      assert.ok(app.defaultApproval, `${app.id} needs defaultApproval`);
      if (app.hosting === "remote" && app.status === "available") {
        assert.ok(app.endpoint?.startsWith("https://"), `${app.id} endpoint`);
        assert.equal(app.server?.transport, "http", `${app.id} transport`);
      }
    }
    const planned = Object.values(APP_CATALOG)
      .filter((a) => a.status === "planned")
      .map((a) => a.id);
    assert.deepEqual(planned.sort(), ["google-security-operations", "spotify", "telegram", "youtube", "zendesk"]);
    const resolved = resolveApps(planned);
    assert.equal(resolved.apps.length, planned.length);
    assert.equal(resolved.servers.length, 0, "planned apps must not launch");
  });

  it("connectServer refuses Streamable HTTP without stored credentials", async () => {
    await assert.rejects(
      connectServer({
        name: "linear",
        url: "https://mcp.linear.app/mcp/readonly",
        transport: "http",
      }),
      /not connected yet|OAuth/,
    );
  });
});
