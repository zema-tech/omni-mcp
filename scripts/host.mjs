#!/usr/bin/env node
/**
 * OmniMCP host — avvia gateway + session monorepo in un comando.
 *
 *   pnpm host
 *   pnpm host -- --port 3920 --apps github,notion --connect
 *   OMNIMCP_GATEWAY_KEY=secret pnpm start
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const coreEntry = join(root, "packages/core/dist/index.js");

function parseArgs(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith("--")) {
      flags[key] = next;
      i++;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
      ...opts,
    });
    child.on("exit", (code) =>
      code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`)),
    );
    child.on("error", reject);
  });
}

async function ensureBuild() {
  if (existsSync(coreEntry) && process.env.OMNIMCP_SKIP_BUILD === "1") return;
  if (existsSync(coreEntry) && process.argv.includes("--no-build")) return;
  if (!existsSync(coreEntry)) {
    console.log("[host] building @omnimcp/core …");
    await run("pnpm", ["--filter", "@omnimcp/core", "run", "build"]);
  }
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  await ensureBuild();

  const { OmniMCP, McpGateway } = await import(
    `file://${coreEntry}`
  );

  const port = Number(
    flags.port ?? process.env.OMNIMCP_PORT ?? process.env.PORT ?? 3920,
  );
  const host = String(flags.host ?? process.env.OMNIMCP_HOST ?? "127.0.0.1");
  const apiKey =
    (typeof flags["api-key"] === "string" ? flags["api-key"] : undefined) ??
    process.env.OMNIMCP_GATEWAY_KEY ??
    "";
  const user = String(flags.user ?? process.env.OMNIMCP_USER ?? "local");
  const apps = String(
    flags.apps ?? process.env.OMNIMCP_APPS ?? "",
  )
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const connect =
    flags.connect === true ||
    process.env.OMNIMCP_CONNECT === "1" ||
    apps.length > 0;
  const requireAuth = flags["require-auth"] === true;

  console.log("");
  console.log("  ╔══════════════════════════════════════╗");
  console.log("  ║           OmniMCP host              ║");
  console.log("  ╚══════════════════════════════════════╝");
  console.log(`  user      ${user}`);
  console.log(`  apps      ${apps.length ? apps.join(", ") : "(connectors only)"}`);
  console.log(`  connect   ${connect}`);
  console.log(`  listen    ${host}:${port}`);
  console.log(`  auth      ${apiKey ? "api-key set" : requireAuth ? "REQUIRED" : "open (dev)"}`);
  console.log("");

  const omni = new OmniMCP({
    env: {
      ...(process.env.E2B_API_KEY
        ? { E2B_API_KEY: process.env.E2B_API_KEY }
        : {}),
    },
  });

  // Connectors already persisted under ~/.omnimcp are auto-included
  const session = await omni.create(user, {
    apps,
    connect,
    includeConnectors: true,
    gateway: false,
  });

  const live = await session.liveTools().catch(() => []);
  const connectedNames = session.servers.map((s) => s.name);

  // Attach live clients from the session's internal map via refresh path:
  // Gateway needs ConnectedServer[]; session doesn't expose them.
  // Re-connect through a dedicated gateway path using transport helpers.
  const { connectServers } = await import(
    `file://${join(root, "packages/core/dist/transport.js")}`
  );

  const { connected, errors } = await connectServers(
    session.servers.map((s) => ({
      ...s,
      env: {
        ...process.env,
        ...s.env,
      },
    })),
  );

  if (errors.length) {
    console.warn("[host] some servers failed:");
    for (const e of errors) console.warn(`  - ${e.name}: ${e.error}`);
  }

  const gw = new McpGateway({
    host,
    port,
    apiKey,
    requireAuth,
    sessionId: session.sessionId,
    userId: user,
  });
  gw.attach(connected);
  const url = await gw.start();

  console.log("  ──────────────────────────────────────");
  console.log(`  Gateway   ${url}`);
  console.log(`  MCP       ${url}/mcp`);
  console.log(`  Tools     ${url}/tools`);
  console.log(`  Health    ${url}/health`);
  console.log(`  Session   ${session.sessionId}`);
  console.log(
    `  Servers   ${connected.map((c) => c.name).join(", ") || "(none yet)"}`,
  );
  console.log(`  Live tools ${live.length || "(after connect)"}`);
  console.log("  ──────────────────────────────────────");
  console.log("  Ctrl+C to stop");
  console.log("");

  const shutdown = async () => {
    console.log("\n[host] shutting down…");
    await gw.stop().catch(() => {});
    await Promise.allSettled(connected.map((c) => c.close()));
    await session.close().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  await new Promise(() => {});
}

main().catch((e) => {
  console.error("[host] failed:", e);
  process.exit(1);
});
