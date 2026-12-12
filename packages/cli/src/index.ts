#!/usr/bin/env node
/**
 * OmniMCP CLI — manage integrations, accounts, sessions, tools from the terminal.
 */

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  OmniMCP,
  IntegrationHub,
  AuthManager,
  SecretVault,
  AccountStore,
  SessionStore,
  McpGateway,
  ApprovalQueue,
} from "@omnimcp/core";

function usage() {
  console.log(`OmniMCP CLI

Usage:
  omnimcp host [--port 3920] [--apps github,notion] [--connect] [--no-auth]
  omnimcp apps [--category <c>] [--query <q>]
  omnimcp setup <appId>
  omnimcp link <provider> --user <id> --secret-env KEY [--secret-env KEY]
  omnimcp link <provider> --user <id> --secret-stdin KEY   (value read from stdin)
  omnimcp accounts --user <id> [--provider <p>]
  omnimcp unlink <accountId> --user <id>
  omnimcp tools <appId>
  omnimcp session create --user <id> --apps a,b [--connect] [--gateway]
  omnimcp connectors list
  omnimcp connectors add-local --name <n> --command <cmd> [--args a,b]
  omnimcp connectors add-remote --name <n> --url <url>
  omnimcp gateway --port <n> [--user <id>] [--no-auth]
  (gateway key: OMNIMCP_GATEWAY_KEY env, or generated and printed once;
   secrets are never accepted in argv)
  omnimcp help

Quick host (from repo root):
  pnpm host
  pnpm host -- --port 3920 --apps github --connect
`);
}

function parseArgs(argv: string[]) {
  const flags: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      positional.push(a);
    }
  }
  return { flags, positional };
}

/**
 * Secrets come from the caller's environment or stdin — never from argv,
 * where they would leak through process lists and shell history.
 *   --secret-env GITHUB_TOKEN     value = $GITHUB_TOKEN
 *   --secret-stdin GITHUB_TOKEN   value = stdin (single secret)
 */
async function collectSecrets(
  flags: Record<string, string | boolean>,
): Promise<Record<string, string>> {
  const raw = process.argv.slice(2);
  if (raw.includes("--secret")) {
    throw new Error(
      "--secret KEY=VALUE is not supported (secrets in argv leak). Use --secret-env KEY or --secret-stdin KEY.",
    );
  }
  const secrets: Record<string, string> = {};
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === "--secret-env" && raw[i + 1]) {
      const key = raw[i + 1];
      const value = process.env[key];
      if (!value) throw new Error(`Environment variable ${key} is not set`);
      secrets[key] = value;
      i++;
    }
  }
  if (typeof flags["secret-stdin"] === "string") {
    const key = flags["secret-stdin"];
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) chunks.push(chunk as Buffer);
    const value = Buffer.concat(chunks).toString("utf8").trim();
    if (!value) throw new Error("No secret received on stdin");
    secrets[key] = value;
  }
  return secrets;
}

async function main() {
  const argv = process.argv.slice(2);
  if (!argv.length || argv[0] === "help" || argv[0] === "-h" || argv[0] === "--help") {
    usage();
    return;
  }

  const cmd = argv[0];
  const { flags, positional } = parseArgs(argv.slice(1));

  // Delegate full monorepo host to scripts/host.mjs when available
  if (cmd === "host") {
    const here = dirname(fileURLToPath(import.meta.url));
    // dist/ -> packages/cli -> packages -> root
    const root = join(here, "../../..");
    const hostScript = join(root, "scripts/host.mjs");
    const child = spawn(process.execPath, [hostScript, ...argv.slice(1)], {
      stdio: "inherit",
      cwd: root,
      env: process.env,
    });
    await new Promise<void>((resolve, reject) => {
      child.on("exit", (code) =>
        code === 0 ? resolve() : reject(new Error(`host exited ${code}`)),
      );
      child.on("error", reject);
    });
    return;
  }

  const accounts = new AccountStore();
  const vault = new SecretVault({
    filePath: process.env.OMNIMCP_VAULT_PATH,
  });
  const auth = new AuthManager({ accounts, vault });
  const hub = new IntegrationHub();
  const omni = new OmniMCP({
    accounts,
    sessions: new SessionStore({
      filePath: process.env.OMNIMCP_SESSIONS_PATH,
    }),
  });

  switch (cmd) {
    case "apps": {
      const list = hub.list({
        query: typeof flags.query === "string" ? flags.query : undefined,
        category: typeof flags.category === "string" ? flags.category : undefined,
        userId: typeof flags.user === "string" ? flags.user : undefined,
        accounts,
      });
      for (const a of list) {
        const authMark = a.requiresAuth
          ? a.linked
            ? "linked"
            : `need:${(a.missingProviders ?? []).join(",")}`
          : "no-auth";
        console.log(
          `${a.id.padEnd(16)} ${a.category.padEnd(14)} ${String(a.toolCount).padStart(3)} tools  [${a.status}]  ${authMark}`,
        );
        console.log(`  ${a.description}`);
      }
      break;
    }

    case "setup": {
      const appId = positional[0];
      if (!appId) {
        console.error("setup requires <appId>");
        process.exit(1);
      }
      const s = hub.setup(appId);
      if (!s) {
        console.error(`Unknown app ${appId}`);
        process.exit(1);
      }
      console.log(JSON.stringify(s, null, 2));
      break;
    }

    case "tools": {
      const appId = positional[0];
      if (!appId) {
        console.error("tools requires <appId>");
        process.exit(1);
      }
      for (const t of hub.tools(appId)) {
        console.log(`${t.name.padEnd(28)} ${t.approval ?? "-"}  ${t.description}`);
      }
      break;
    }

    case "link": {
      const provider = positional[0];
      const user = flags.user;
      if (!provider || typeof user !== "string") {
        console.error(
          "link <provider> --user <id> --secret-env KEY | --secret-stdin KEY",
        );
        process.exit(1);
      }
      const secrets = await collectSecrets(flags);
      if (!Object.keys(secrets).length) {
        console.error(
          "Provide at least one --secret-env KEY or --secret-stdin KEY",
        );
        process.exit(1);
      }
      const info = auth.linkApiKey({
        userId: user,
        provider,
        secrets,
        label: typeof flags.label === "string" ? flags.label : undefined,
      });
      console.log("Linked", info.id, info.secretKeys.join(", "));
      break;
    }

    case "accounts": {
      const user = flags.user;
      if (typeof user !== "string") {
        console.error("--user required");
        process.exit(1);
      }
      const list = auth.listAccounts(
        user,
        typeof flags.provider === "string" ? flags.provider : undefined,
      );
      console.log(JSON.stringify(list, null, 2));
      break;
    }

    case "unlink": {
      const accountId = positional[0];
      const user = flags.user;
      if (!accountId || typeof user !== "string") {
        console.error("unlink <accountId> --user <id>");
        process.exit(1);
      }
      console.log(auth.unlink(user, accountId) ? "removed" : "not found");
      break;
    }

    case "session": {
      const sub = positional[0];
      if (sub === "create") {
        const user = flags.user;
        const apps =
          typeof flags.apps === "string"
            ? flags.apps.split(",").map((s) => s.trim())
            : [];
        if (typeof user !== "string" || !apps.length) {
          console.error("session create --user <id> --apps a,b");
          process.exit(1);
        }
        const session = await omni.create(user, {
          apps,
          connect: flags.connect === true,
          gateway: flags.gateway === true,
          includeConnectors: true,
        });
        console.log(
          JSON.stringify(
            {
              sessionId: session.sessionId,
              apps: session.apps,
              servers: session.servers.map((s) => s.name),
              connectionErrors: session.connectionErrors,
              gatewayUrl: session.gatewayUrl,
              tools: (await session.tools()).map((t) => t.name),
            },
            null,
            2,
          ),
        );
        if (!flags.keep) await session.close();
      } else {
        console.error("session create ...");
        process.exit(1);
      }
      break;
    }

    case "connectors": {
      const sub = positional[0] ?? "list";
      if (sub === "list") {
        console.log(JSON.stringify(omni.listConnectors(), null, 2));
      } else if (sub === "add-local") {
        const name = flags.name;
        const command = flags.command;
        if (typeof name !== "string" || typeof command !== "string") {
          console.error("--name and --command required");
          process.exit(1);
        }
        const args =
          typeof flags.args === "string"
            ? flags.args.split(",").map((s) => s.trim())
            : [];
        console.log(omni.registerLocal({ name, command, args }));
      } else if (sub === "add-remote") {
        const name = flags.name;
        const url = flags.url;
        if (typeof name !== "string" || typeof url !== "string") {
          console.error("--name and --url required");
          process.exit(1);
        }
        console.log(omni.registerRemote({ name, url }));
      } else {
        console.error("connectors list | add-local | add-remote");
        process.exit(1);
      }
      break;
    }

    case "gateway": {
      if (flags["api-key"] !== undefined) {
        console.error(
          "--api-key in argv is not supported. Set OMNIMCP_GATEWAY_KEY or let the gateway generate a key.",
        );
        process.exit(1);
      }
      const port =
        typeof flags.port === "string" ? Number(flags.port) : 3920;
      const gw = new McpGateway({
        port,
        requireAuth: flags["no-auth"] !== true,
        approvals: new ApprovalQueue(),
        userId: typeof flags.user === "string" ? flags.user : "local",
      });
      gw.attach([]);
      const url = await gw.start();
      console.log(`Gateway ${url} (Ctrl+C to stop)`);
      if (gw.apiKeyGenerated) {
        console.log(`API key (generated, shown once): ${gw.apiKey}`);
      }
      await new Promise(() => {});
      break;
    }

    default:
      console.error(`Unknown command: ${cmd}`);
      usage();
      process.exit(1);
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
