<div align="center">

  <img src="docs/assets/hero.jpg" width="100%" alt="OmniMCP — One gateway. Every tool. Your AI ecosystem." />

  <h3>One gateway. Every tool. On your machine.</h3>

  <p>
    <em>A self-hosted, MCP-native integration hub: connect MCP servers once,
    discover their tools progressively, and let your agents call them through
    one session, one gateway, one control center.</em>
  </p>

  <p>
    <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-22C55E?style=for-the-badge" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/MCP-NATIVE-8B5CF6?style=for-the-badge" alt="MCP native" />
    <img src="https://img.shields.io/badge/SELF--HOSTED-0891B2?style=for-the-badge" alt="Self-hosted" />
    <img src="https://img.shields.io/badge/STATUS-EARLY%20DEVELOPMENT-F59E0B?style=for-the-badge" alt="Early development" />
  </p>

  <p>
    <a href="#-control-center">Control Center</a> ·
    <a href="#-catalog">Catalog</a> ·
    <a href="#-quick-start">Quick start</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="#-honest-limits">Limits</a> ·
    <a href="#-contributing">Contribute</a>
  </p>

</div>

---

## ✦ What is OmniMCP?

Integration platforms taught agents a useful trick: one catalog, one place to
link accounts, tools discovered on demand instead of hardcoded per app.
OmniMCP takes that idea and rebuilds it **MCP-first and open source**, running
on your machine or VPS — no hosted control plane, your credentials stay in
your runtime.

Instead of wiring every agent to every tool separately, your application opens
one OmniMCP session, selects the apps it may use, and gets:

- **Progressive discovery** — tool descriptors from the catalog, live tools
  from connected servers, search before loading everything into context.
- **Isolated sessions** — per-user app selection, accounts and approvals.
- **One execution path** — stdio for local servers, SSE for remote ones,
  routed through a consistent session API or the HTTP gateway.
- **Credential boundaries** — secrets are injected per server through the
  environment, never written into tool descriptions or the browser UI.

> Early development, honestly: the core, gateway, CLI and Control Center work
> today; parts of the catalog are entries pointing at external servers, not
> bundled integrations. The [catalog table](#-catalog) says which is which.

<div align="center">
  <img src="docs/assets/idea.jpg" width="90%" alt="From fragmented tools to one unified hub" />
</div>

---

## ◈ Control Center

OmniMCP ships its own dashboard — the **Control Center** — served by the same
process as the gateway. No separate frontend to deploy.

```bash
pnpm install
pnpm host
# open http://127.0.0.1:3920
```

`pnpm host` builds `@omnimcp/core`, starts a session and serves the UI plus
gateway on `127.0.0.1:3920` by default. It starts with no app servers
connected; add catalog apps or registered connectors explicitly:

```bash
pnpm host -- --port 3920 --apps e2b-sandbox --connect
OMNIMCP_GATEWAY_KEY="your-own-key" pnpm host   # or let the host generate one
```

API routes always require a key: set `OMNIMCP_GATEWAY_KEY`, or the host
generates a random key and prints it once in the terminal — paste it into
the Control Center top bar. `--no-auth` disables auth for explicit local
experiments only. Keys are never accepted in argv.

What you get in the console:

| View | What it does |
|:--|:--|
| **Overview** | Gateway status, connected servers, live tool count, auth state, and a session-only recent-activity log |
| **Integration Hub** | The catalog with search, category filters and CONNECTED / INTEGRATED / AVAILABLE states |
| **MCP Servers** | Live connections plus local (stdio) and remote (SSE) connector command generators |
| **Tool Explorer** | Live tools, input schemas, and execution through `POST /execute` |
| **Gateway** | Base URL, endpoint list and the live `/health` payload |
| **Credentials** | How account linking works — via CLI/SDK, secrets never enter the browser |
| **Security & Policies** | Auth state, approval policies, and what this console can and cannot reach |

### Gateway endpoints

| Method | Path | Purpose |
|:--|:--|:--|
| `GET` | `/health` | Runtime status, connected servers, tool count, auth state |
| `GET` | `/tools` | Live tools discovered from connected servers |
| `POST` | `/execute` | Invoke a discovered tool (`{ "tool": "...", "arguments": {} }`) |
| `POST` | `/mcp` | MCP JSON-RPC: `initialize`, `tools/list`, `tools/call` |
| `GET` | `/approvals` | Pending approval requests for the gateway user |
| `POST` | `/approvals/:id/decide` | Decide one (`{ "approved": true|false }`) |

All API routes (including `/health`) require the gateway key as a Bearer
token or `X-Api-Key` header; the Control Center top bar has a field for it.
CORS only reflects the local UI origin, request bodies are capped at 1 MiB,
and API requests are rate-limited per client IP. Catalog approval policy is
enforced by the gateway: a tool marked `always` never executes without an
approval decision, and without an approval queue it fails closed. Host
flags: `--port`, `--host`, `--apps a,b`, `--connect`, `--user`, `--no-auth`,
`--no-ui` (environment equivalents: `OMNIMCP_PORT`, `OMNIMCP_HOST`,
`OMNIMCP_APPS`, `OMNIMCP_CONNECT`, `OMNIMCP_USER`, `OMNIMCP_GATEWAY_KEY`).

### Credential storage

Account secrets are stored only in `~/.omnimcp/accounts.json`, always
encrypted with AES-256-GCM — never in plaintext, and never duplicated into a
second vault copy. The key comes from `OMNIMCP_VAULT_KEY` (64-hex, base64
32-byte, or a passphrase) when set; otherwise a random local key file
(`~/.omnimcp/vault.key`, mode `0600`) is generated. The local key file keeps
secrets out of plaintext files and single-file backups, but it does not
protect against someone who can read the whole `~/.omnimcp` directory — set
`OMNIMCP_VAULT_KEY` for a key that never touches disk. A legacy plaintext
`accounts.json` is migrated to the encrypted format in place on first load;
with the wrong key the store refuses to load or overwrite anything. MCP
subprocesses receive only the env declared for their server (plus a small
non-secret allowlist like `PATH`/`HOME`), never the host environment.

---

## 🧩 Catalog

Source of truth: [registry/apps.json](registry/apps.json). **Integrated**
means a server lives in this monorepo. **Available** means a catalog entry
exists — usually pointing at an official external MCP server — but no
OmniMCP server is bundled for it, and you still provide the credentials.

| App | Category | Status | How it connects | Credentials (env) |
|:--|:--|:--|:--|:--|
| **E2B Sandbox** | system | 🟢 Integrated | `servers/e2b-sandbox` (TypeScript) | `E2B_API_KEY` |
| **Termux (Android)** | system | 🟢 Integrated | `servers/termux` (Go) | — |
| GitHub | development | Available | `@modelcontextprotocol/server-github` | `GITHUB_PERSONAL_ACCESS_TOKEN` |
| Discord | communication | Available | Catalog entry, no bundled server | `DISCORD_TOKEN` |
| Gmail | email | Available | Catalog entry, no bundled server | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` |
| Notion | productivity | Available | `@notionhq/notion-mcp-server` | `NOTION_TOKEN` |
| Slack | communication | Available | `@modelcontextprotocol/server-slack` | `SLACK_BOT_TOKEN`, `SLACK_TEAM_ID` |
| Google Drive | storage | Available | `@modelcontextprotocol/server-gdrive` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` |
| Filesystem | system | Available | `@modelcontextprotocol/server-filesystem` | — |

Any other compatible MCP server can be registered through the Universal
Connector (local stdio command or remote SSE URL) even if it is not in this
catalog — see the CLI below.

---

## 🚀 Quick start

### Requirements

- Node.js **18+** (the E2B server package declares 20+)
- [pnpm](https://pnpm.io/) 9
- Go toolchain only if you build or run the Termux server
- An E2B API key only if you actually create sandboxes

### 1. Install and build

```bash
git clone https://github.com/zema-tech/omni-mcp.git
cd omni-mcp
pnpm install
pnpm build        # core, CLI, providers, E2B server
pnpm test         # core security/session tests
```

### 2. Run the Control Center

```bash
pnpm host
# http://127.0.0.1:3920
```

### 3. Or run the session example

```bash
export E2B_API_KEY="your-e2b-api-key"   # only needed to create sandboxes
pnpm --filter @omnimcp/core exec tsx ../../examples/session-e2b.ts
```

This uses the `tsx` already in the workspace — no extra download. The example
creates a session, lists catalog tools and searches them. Check
`connectionErrors` in the output: catalog tools are listed even when the
server process fails to connect (the E2B server refuses to start without
`MCP_API_TOKEN`, or `ALLOW_INSECURE=true` for local development only).

More examples in [examples/](examples/): accounts and approvals, gateway +
connector, integrations.

---

## 💻 Use the Core API

Examples import the core from source inside this monorepo:

```ts
import { OmniMCP } from "./packages/core/src/index.js";

const omni = new OmniMCP({
  env: { E2B_API_KEY: process.env.E2B_API_KEY ?? "" },
});

const session = await omni.create("user_123", {
  apps: ["e2b-sandbox"],
});

// Discover tools exposed by connected servers
const tools = await session.tools();
console.log(tools.map((tool) => tool.name));

// Search without loading every tool into your agent context
const matches = await session.searchTools("sandbox");
console.log(matches);

// Execute when the server and credentials are configured
// const result = await session.execute("create_sandbox", {
//   resolution: [1280, 720],
// });

await session.close();
```

### Connect an external MCP server

```ts
const session = await omni.create("user_123", {
  apps: ["e2b-sandbox"],
  servers: [
    { name: "termux", url: "https://your-device-endpoint.example/mcp" },
  ],
  env: { E2B_API_KEY: process.env.E2B_API_KEY ?? "" },
});
```

Remote URL connections use the MCP SDK's **SSE client transport** today.
Streamable HTTP is on the roadmap, not in the code yet — make sure the
endpoint you point at speaks SSE.

### CLI

After `pnpm build`, the CLI binary is `packages/cli/dist/index.js`
(`omnimcp` when installed/linked):

```bash
node packages/cli/dist/index.js help
node packages/cli/dist/index.js apps --category development
node packages/cli/dist/index.js setup github
node packages/cli/dist/index.js connectors add-local --name fs --command npx --args "-y,@modelcontextprotocol/server-filesystem,/tmp"
GITHUB_PERSONAL_ACCESS_TOKEN=... node packages/cli/dist/index.js link github --user local --secret-env GITHUB_PERSONAL_ACCESS_TOKEN
# or: printf %s "$TOKEN" | node packages/cli/dist/index.js link github --user local --secret-stdin GITHUB_PERSONAL_ACCESS_TOKEN
```

Account linking, connector registration and session management live here and
in the SDK. The Control Center generates these commands; it does not pretend
to run them from the browser.

---

## 🏗️ Architecture

```mermaid
flowchart TB
    A["AI Agent / Application"] --> O["OmniMCP Core"]
    UI["Control Center (ui/)"] --> G["HTTP Gateway"]
    G --> O
    O --> S["User Session"]
    S --> D["Tool discovery"]
    S --> R["Tool router"]
    R --> E["E2B Sandbox MCP"]
    R --> T["Termux MCP"]
    R --> X["External MCP servers"]
    C["App Catalog"] --> S
    V["Accounts / Vault / Approvals"] -.-> S
```

```text
omni-mcp/
├── packages/
│   ├── core/            # Sessions, catalog, hub, gateway, connector,
│   │                    # accounts, vault, approvals, stdio/SSE transport
│   ├── cli/             # omnimcp CLI: apps, link, session, connectors, host
│   └── providers/       # Tool adapters: openai-agents, anthropic, generic
├── servers/
│   ├── e2b-sandbox/     # TypeScript MCP server (desktop + code interpreter)
│   └── termux/          # Go MCP server for Android
├── ui/                  # Control Center (static, served by the gateway)
├── registry/            # App catalog (apps.json) — source of truth
├── scripts/host.mjs     # pnpm host: build core, session, gateway + UI
├── examples/            # Runnable session/account/gateway examples
└── docs/                # Architecture, security, integrations, roadmaps
```

Deeper reading: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
[docs/SECURITY.md](docs/SECURITY.md),
[docs/ACCOUNTS_AND_APPROVALS.md](docs/ACCOUNTS_AND_APPROVALS.md),
[docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).

---

## ⚠️ Honest limits

- **Early development.** APIs and catalog entries can change; pin what you
  depend on.
- **"Available" ≠ bundled.** Seven of the nine catalog entries point at
  external servers or are catalog-only. Only E2B Sandbox and Termux ship
  servers in this repo.
- **SSE, not Streamable HTTP** for remote MCP connections today.
- **Administration is CLI/SDK.** Connector registration, account linking and
  credential management have no browser API yet — by design, secrets do not
  pass through the frontend.
- **No approval queue in the UI yet.** Approval policies are enforced by the
  gateway and pending approvals are exposed via `GET /approvals` +
  `POST /approvals/:id/decide`, but the Control Center has no panel for them.
- **Recent activity is session-only.** The Overview log lives in browser
  memory and disappears on reload; there is no persisted audit trail yet.
- **Keep the gateway local.** Auth is on by default, but before exposing it
  beyond localhost add your own network controls and TLS. The E2B server
  additionally refuses to start without `MCP_API_TOKEN` unless you explicitly
  set `ALLOW_INSECURE=true` for local development.

---

## 🗺️ Roadmap

- [ ] Streamable HTTP transport alongside SSE
- [ ] Bundled servers for available catalog entries (Discord, Gmail first)
- [ ] Approval queue and connector administration in the Control Center
- [ ] Persisted observability: execution audit beyond the session log
- [ ] Multi-tenant hardening of vault and session isolation

---

## 🤝 Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) before
opening a pull request, and keep catalog changes in
[registry/apps.json](registry/apps.json) in sync with the table above.

---

<div align="center">
  <sub>Built by <a href="https://github.com/zema-tech">zema-tech</a> · MIT License · One gateway. Every tool. On your machine.</sub>
</div>
