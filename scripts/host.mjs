#!/usr/bin/env node
/**
 * OmniMCP host — gateway + UI + session monorepo.
 *
 *   pnpm host
 *   open http://127.0.0.1:3920
 */

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const coreEntry = join(root, "packages/core/dist/index.js");
const uiDir = join(root, "ui");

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

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: root,
      stdio: "inherit",
      shell: process.platform === "win32",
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
  console.log("[host] building @omnimcp/core …");
  await run("pnpm", ["--filter", "@omnimcp/core", "run", "build"]);
}

async function main() {
  const flags = parseArgs(process.argv.slice(2));
  await ensureBuild();

  const { OmniMCP, McpGateway, ApprovalQueue } = await import(
    `file://${coreEntry}`
  );
  const { connectServers } = await import(
    `file://${join(root, "packages/core/dist/transport.js")}`
  );

  const port = Number(
    flags.port ?? process.env.OMNIMCP_PORT ?? process.env.PORT ?? 3920,
  );
  const host = String(flags.host ?? process.env.OMNIMCP_HOST ?? "127.0.0.1");
  if (flags["api-key"] !== undefined) {
    throw new Error(
      "--api-key in argv is not supported (secrets leak via process lists). Set OMNIMCP_GATEWAY_KEY or let the host generate a key.",
    );
  }
  // Empty = gateway generates a random key; host prints it once below.
  const apiKey = process.env.OMNIMCP_GATEWAY_KEY ?? "";
  const user = String(flags.user ?? process.env.OMNIMCP_USER ?? "local");
  const apps = String(flags.apps ?? process.env.OMNIMCP_APPS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const connect =
    flags.connect === true ||
    process.env.OMNIMCP_CONNECT === "1" ||
    apps.length > 0;
  // Auth is required by default; --no-auth is the explicit local opt-out.
  const requireAuth = flags["no-auth"] !== true;
  const noUi = flags["no-ui"] === true;

  console.log("");
  console.log("  ╔══════════════════════════════════════╗");
  console.log("  ║         OmniMCP host + UI           ║");
  console.log("  ╚══════════════════════════════════════╝");
  console.log(`  user      ${user}`);
  console.log(`  apps      ${apps.length ? apps.join(", ") : "(connectors only)"}`);
  console.log(`  connect   ${connect}`);
  console.log(`  listen    ${host}:${port}`);
  console.log(`  UI        ${noUi ? "off" : uiDir}`);
  console.log("");

  const omni = new OmniMCP();

  const session = await omni.create(user, {
    apps,
    connect,
    includeConnectors: true,
    gateway: false,
  });

  // Per-server env only (already isolated by the session). E2B_API_KEY from
  // the host environment goes to the e2b server alone, never to all servers.
  const { connected, errors } = await connectServers(
    session.servers.map((s) => ({
      ...s,
      env: {
        ...s.env,
        ...(s.name === "e2b-sandbox" && process.env.E2B_API_KEY
          ? { E2B_API_KEY: process.env.E2B_API_KEY }
          : {}),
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
    apiKey: apiKey || undefined,
    requireAuth,
    approvals: new ApprovalQueue(),
    connections: omni.connectionService(),
    sessionId: session.sessionId,
    userId: user,
    staticDir: noUi ? undefined : uiDir,
  });
  gw.attach(connected);
  const url = await gw.start();

  console.log("  ──────────────────────────────────────");
  console.log(`  UI        ${url}/`);
  console.log(`  Gateway   ${url}`);
  console.log(`  MCP       ${url}/mcp`);
  console.log(`  Tools     ${url}/tools`);
  console.log(`  Health    ${url}/health`);
  console.log(`  Session   ${session.sessionId}`);
  if (!requireAuth) {
    console.log("  Auth      OFF (--no-auth): API routes are open locally");
  } else if (gw.apiKeyGenerated) {
    console.log(`  API key   ${gw.apiKey}  (generated; paste it in the UI top bar)`);
  } else {
    console.log("  API key   from OMNIMCP_GATEWAY_KEY (paste it in the UI top bar)");
  }
  console.log(
    `  Servers   ${connected.map((c) => c.name).join(", ") || "(none yet)"}`,
  );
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
