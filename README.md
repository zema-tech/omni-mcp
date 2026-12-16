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
| **Integration Hub** | The catalog with search, category filters and CONNECTED / INTEGRATED / AVAILABLE / PLANNED states |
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
When hosted behind a public URL, set `OMNIMCP_PUBLIC_URL` to that origin so
OAuth providers redirect back to `<public-url>/oauth/callback` instead of
loopback (Render's `RENDER_EXTERNAL_URL` is picked up automatically).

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

Source of truth: [registry/apps.json](registry/apps.json), kept in sync with
`packages/core/src/catalog.ts` and the Control Center copy by a test.
**Integrated** means a server lives in this monorepo. **Available** means a
catalog entry you can connect from the Control Center: local entries point at
a pinned external MCP package (you provide the credentials), remote entries
are vendor-hosted Streamable HTTP servers connected with OAuth (not
self-hosted). Available entries have not been run live against real accounts
yet — the connect flow is proven with local mocks. **Planned** means
catalogued but not executable today: Telegram/Spotify wait for a bundled
source install, YouTube waits for toolset filtering, Zendesk and Google Security
Operations for per-account/per-region endpoint support. Docker, Kubernetes, Playwright and Telegram are opt-in:
socket/cluster/browser-profile/personal-session access is powerful, so
enable them explicitly with least-privilege identities.

| App | Category | Status | Hosting | How it connects | Credentials (env) |
|:--|:--|:--|:--|:--|:--|
| **E2B Sandbox** | system | 🟢 Integrated | local | `servers/e2b-sandbox` (TypeScript) | `E2B_API_KEY` |
| **Termux (Android)** | system | 🟢 Integrated | local | `servers/termux` (Go) | — |
| Filesystem | system | Available | local | `@modelcontextprotocol/server-filesystem@2.4.3` | — |
| GitHub | development | Available | local | `@modelcontextprotocol/server-github@2025.4.8` | `GITHUB_PERSONAL_ACCESS_TOKEN` |
| Discord | communication | Available | local | `discord-mcp@2.4.0` | `DISCORD_TOKEN` |
| Gmail (Community) | email | Available | local | `@gongrzhe/server-gmail-autoauth-mcp@1.1.11` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` |
| Notion | productivity | Available | local | `@notionhq/notion-mcp-server@2.6.2` | `NOTION_TOKEN` |
| Slack | communication | Available | local | `@modelcontextprotocol/server-slack@2025.4.25` | `SLACK_BOT_TOKEN`, `SLACK_TEAM_ID` |
| Google Drive (Community) | storage | Available | local | `@modelcontextprotocol/server-gdrive@2025.1.14` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` |
| Fetch | web | Available | local | `mcp-server-fetch@2026.12.11` (uvx) | — |
| Memory | ai | Available | local | `@modelcontextprotocol/server-memory@2.2.3` | — |
| Brave Search | search | Available | local | `@brave/brave-search-mcp-server@2.2.0` | `BRAVE_API_KEY` |
| PostgreSQL | database | Available | local | `@toolbox-sdk/server@1.20.0` (prebuilt postgres) | `POSTGRES_DATABASE`, `POSTGRES_USER`, `POSTGRES_PASSWORD` |
| SQLite | database | Available | local | `@toolbox-sdk/server@1.20.0` (prebuilt sqlite) | `SQLITE_DATABASE` |
| Redis | database | Available | local | `redis-mcp-server@0.5.1` (uvx) | `REDIS_HOST`, `REDIS_PWD`, … |
| Playwright | browser | Available, opt-in | local | `@playwright/mcp@0.0.87` (isolated profile) | — |
| Docker | infrastructure | Available, opt-in | local | `mcp-server-docker@0.3.0` (uvx, root-equivalent socket) | — |
| Kubernetes | infrastructure | Available, opt-in | local | `kubernetes-mcp-server@0.2.0` (read-only RBAC) | `KUBECONFIG` |
| Sentry | development | Available | local | `sentry mcp` (Sentry CLI) | `SENTRY_AUTH_TOKEN` or CLI login |
| Telegram | communication | Planned, opt-in | local | community source install, read-only default | `TELEGRAM_API_ID`, `TELEGRAM_API_HASH`, `TELEGRAM_SESSION_STRING` |
| Spotify | media | Planned | local | community source install, Premium | `SPOTIFY_CLIENT_ID`, `SPOTIFY_CLIENT_SECRET` |
| Linear | productivity | Available | remote (vendor) | `https://mcp.linear.app/mcp/readonly` | OAuth (read) |
| Google Calendar | productivity | Available | remote (vendor) | `https://calendarmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Airtable | productivity | Available | remote (vendor) | `https://mcp.airtable.com/mcp` | OAuth/PAT (`:read` scopes) |
| Supabase | database | Available | remote (vendor) | `https://mcp.supabase.com/mcp?read_only=true` | OAuth (project-scoped) |
| Vercel | development | Available | remote (vendor) | `https://mcp.vercel.com` | OAuth (no read-only mode) |
| Cloudflare | infrastructure | Available | remote (vendor) | `https://mcp.cloudflare.com/mcp` | OAuth (read-only preset) |
| GitLab | development | Available | remote (per instance) | `https://<instance>/api/v4/mcp` | OAuth scope `mcp` |
| Jira | productivity | Available | remote (vendor) | `https://mcp.atlassian.com/v2/mcp` | OAuth |
| Todoist | productivity | Available | local | `@todoist/mcp@24.2.3` | `TODOIST_API_KEY` |
| Shopify Dev | development | Available | local | `@shopify/dev-mcp@1.19.7` | — |
| Resend | email | Available | local | `resend-mcp@2.36.2` | `RESEND_API_KEY` |
| Reddit | social | Available | local | `reddit-mcp-server@2.0.3` | — (keyless reads) |
| YouTube | media | Planned | local | community package, toolset filtering pending | own Google OAuth |
| MongoDB | database | Available | local | `mongodb-mcp-server@3.5.0` | `MDB_MCP_CONNECTION_STRING` |
| Trello | productivity | Available | remote (vendor) | `https://mcp.trello.com/v1` | OAuth |
| Asana | productivity | Available | remote (vendor) | `https://mcp.asana.com/v2/mcp` | OAuth (own MCP app) |
| ClickUp | productivity | Available | remote (vendor) | `https://mcp.clickup.com/mcp` | OAuth |
| Canva | design | Available | remote (vendor) | `https://api.canva.com/connect/v1/mcp` | OAuth (own Canva app) |
| HubSpot | crm | Available | remote (vendor) | `https://mcp.hubspot.com` | OAuth (own connector) |
| Stripe | payments | Available | remote (vendor) | `https://mcp.stripe.com` | OAuth (sandbox first) |
| Salesforce | crm | Available | remote (vendor) | `https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads` | OAuth (Enterprise+) |
| Zendesk | support | Planned | remote (vendor) | `https://<account>.zendesk.com/mcp` | OAuth (EAP) |
| Intercom | support | Available | remote (vendor) | `https://mcp.intercom.com/mcp` | OAuth |
| Mailchimp | email | Available | remote (vendor) | `https://mcp.mailchimp.com/mcp` | OAuth (Read only) |
| Twilio Docs | development | Available | remote (vendor) | `https://mcp.twilio.com/docs` | — (no auth) |
| WhatsApp Business | communication | Available | remote (vendor) | `https://mcp.facebook.com/whatsapp_business_tools` | OAuth (Business) |
| Google Sheets | productivity | Available | remote (vendor) | `https://sheetsmcp.googleapis.com/mcp/v1` | OAuth (own Google project) |
| Miro | design | Available | remote (vendor) | `https://mcp.miro.com` | OAuth |
| Gmail (Official) | email | Available | remote (vendor) | `https://gmailmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google Drive (Official) | storage | Available | remote (vendor) | `https://drivemcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google Docs (Official) | productivity | Available | remote (vendor) | `https://docsmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google Slides (Official) | productivity | Available | remote (vendor) | `https://slidesmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google Chat (Official) | communication | Available | remote (vendor) | `https://chatmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google Tasks (Official) | productivity | Available | remote (vendor) | `https://tasksmcp.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| Google People / Contacts (Official) | productivity | Available | remote (vendor) | `https://people.googleapis.com/mcp/v1` | OAuth (own Google Cloud project) |
| BigQuery (Official) | database | Available | remote (vendor) | `https://bigquery.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Storage (Official) | storage | Available | remote (vendor) | `https://storage.googleapis.com/storage/mcp` | OAuth (own Google Cloud project) |
| Cloud Run (Official) | infrastructure | Available | remote (vendor) | `https://run.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Compute Engine (Official) | infrastructure | Available | remote (vendor) | `https://compute.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Firestore (Official) | database | Available | remote (vendor) | `https://firestore.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud SQL (Official) | database | Available | remote (vendor) | `https://sqladmin.googleapis.com/mcp/readonly` | OAuth (own Google Cloud project) |
| GKE (Official) | infrastructure | Available | remote (vendor) | `https://container.googleapis.com/mcp/read-only` | OAuth (own Google Cloud project) |
| Cloud Logging (Official) | observability | Available | remote (vendor) | `https://logging.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Monitoring (Official) | observability | Available | remote (vendor) | `https://monitoring.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| IAM (Official) | security | Available | remote (vendor) | `https://iam.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Pub/Sub (Official) | messaging | Available | remote (vendor) | `https://pubsub.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Google Maps (Official) | location | Available | remote (vendor) | `https://mapstools.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| AlloyDB (Official) | database | Available | remote (vendor) | `https://alloydb.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Spanner (Official) | database | Available | remote (vendor) | `https://spanner.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Bigtable Admin (Official) | database | Available | remote (vendor) | `https://bigtableadmin.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Trace (Official) | observability | Available | remote (vendor) | `https://cloudtrace.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Error Reporting (Official) | observability | Available | remote (vendor) | `https://clouderrorreporting.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Resource Manager (Official) | infrastructure | Available | remote (vendor) | `https://cloudresourcemanager.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Filestore (Official) | storage | Available | remote (vendor) | `https://file.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| API Keys (Official) | security | Available | remote (vendor) | `https://apikeys.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Quotas (Official) | infrastructure | Available | remote (vendor) | `https://cloudquotas.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Knowledge Catalog / Dataplex (Official) | data | Available | remote (vendor) | `https://dataplex.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Dataform (Official) | data | Available | remote (vendor) | `https://dataform.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Developer Knowledge (Official) | documentation | Available | remote (vendor) | `https://developerknowledge.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Security Operations / Chronicle (Official) | security | Planned | remote (vendor) | `https://chronicle.<region>.rep.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Agent Registry (Official) | ai | Available | remote (vendor) | `https://agentregistry.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Billing (Official) | finance | Available | remote (vendor) | `https://cloudbilling.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Backup and DR (Official) | infrastructure | Available | remote (vendor) | `https://backupdr.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Cloud Asset Inventory (Official) | infrastructure | Available | remote (vendor) | `https://cloudasset.googleapis.com/mcp` | OAuth (own Google Cloud project) |
| Apigee API Hub (Official) | api | Available | remote (vendor) | `https://apihub.googleapis.com/mcp` | OAuth (own Google Cloud project) |


Any other compatible MCP server can be registered through the Universal
Connector (local stdio command or remote SSE URL) even if it is not in this
catalog — see the CLI below.

### Connecting from the catalog

Click a server in the Control Center catalog. Remote servers start an OAuth
login in your browser (check which account you are authorizing — use a
secondary account for trials; read-only scopes are requested where the
catalog declares them). Local servers ask for their declared API-key fields.
Credentials are stored encrypted (AES-256-GCM) in the account store and are
never returned to the browser. Right after linking, OmniMCP probes the
connection with `initialize` + `tools/list` only — it never calls a tool —
and reports the tool count. Disconnecting deletes the stored secrets.
Opt-in servers (Docker, Kubernetes, Playwright, Telegram) require an
explicit confirmation before the probe starts their process.

Gateway endpoints (all behind the gateway key, except the OAuth callback,
which is protected by a one-time, short-lived `state`):

```text
GET    /connections                      list catalog + link state (no secrets)
GET    /connections/:appId               one entry
POST   /connections/:appId/api-key       {secrets, confirmOptIn} -> save + probe
POST   /connections/:appId/oauth/start   {clientId?, clientSecret?} -> authorizationUrl
GET    /oauth/callback?code&state        provider redirect, then probe
POST   /connections/:appId/test          {confirmOptIn} -> read-only probe
POST   /connections/:appId/disconnect    delete stored secrets
```

OAuth uses discovery (protected-resource + authorization-server metadata),
PKCE S256, one-time state, dynamic client registration when the provider
supports it, and refresh tokens when issued. Providers without dynamic
registration need your own OAuth client: Google Calendar requires your own
Google Cloud project (register the loopback redirect URI the gateway uses),
and Vercel requires a published Client ID Metadata Document
(`OMNIMCP_OAUTH_CLIENT_METADATA_URL`). Pending OAuth flows live in gateway
memory: restarting the gateway mid-login means starting the flow again.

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

Remote URL connections use the MCP SDK's **SSE client transport** for
connector-registered servers. Catalog remote entries use **Streamable HTTP**
with OAuth (see "Connecting from the catalog"); a Streamable HTTP connection
without stored OAuth tokens or an explicit Authorization header is refused.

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

Connector registration and session management live here and in the SDK.
Account linking also works from the Control Center catalog (above); the CLI
remains the scriptable path.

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
│   │                    # accounts, vault, approvals, connections, stdio/SSE/Streamable HTTP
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
- **"Available" ≠ bundled, "Planned" ≠ working.** Of the 86 catalog
  entries, only E2B Sandbox and Termux ship servers in this repo. The other
  local entries point at pinned external packages (not yet run live by us),
  Telegram and Spotify are source installs, YouTube/Zendesk are planned
  with stated blockers, and the 59 vendor-hosted remote
  entries connect over Streamable HTTP + OAuth — proven against local mocks,
  not yet against real provider accounts. Tool names, scopes and consent
  screens are whatever each provider actually serves.
- **Some OAuth providers need your own client.** Dynamic registration is
  used when offered; Google Calendar needs your own Google Cloud project and
  Vercel needs a published Client ID Metadata Document. Providers that
  reject the loopback redirect will fail with a clear error, not silently.
- **Connector administration is CLI/SDK.** Catalog account linking has a
  browser API (`/connections`); arbitrary connector registration does not.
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

- [x] Streamable HTTP transport + OAuth catalog connect flow (mock-proven)
- [ ] Live connection trials with secondary accounts, one server at a time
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
