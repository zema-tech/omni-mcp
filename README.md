<!-- OmniMCP · README v0.5 -->

<div align="center">

  <img src="https://capsule-render.vercel.app/api?type=waving&height=280&color=0:050814,30:1a0b3a,60:0e3d5c,100:062a3a&text=OMNI%20MCP&fontColor=E8F1FF&fontSize=72&fontAlignY=38&desc=Secure%20MCP%20gateway%20%C2%B7%20Isolated%20credentials%20%C2%B7%20One%20session%20layer&descAlignY=62&descSize=16&animation=fadeIn" width="100%" alt="OmniMCP" />

  <br/>

  <p>
    <img src="https://img.shields.io/badge/version-0.5.0-7C3AED?style=for-the-badge" alt="0.5.0" />
    <img src="https://img.shields.io/badge/MCP-JSON--RPC%20gateway-0891B2?style=for-the-badge" alt="MCP gateway" />
    <img src="https://img.shields.io/badge/security-isolated%20secrets-22C55E?style=for-the-badge" alt="security" />
    <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-111827?style=for-the-badge" alt="MIT" /></a>
  </p>

  <h3>Open-source, MCP-native integration hub for AI agents</h3>
  <p><b>One gateway. Isolated credentials. Approvals you cannot bypass.</b></p>

  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="docs/SECURITY.md">Security</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="docs/INTEGRATIONS.md">Integrations</a>
  </p>

</div>

---

## What is OmniMCP?

**OmniMCP** sits between your agent and many MCP servers: sessions, catalog integrations, account linking, approvals, and an optional HTTP **MCP JSON-RPC gateway**.

Inspired by platforms like Composio — built **MCP-first** and open source.

```mermaid
flowchart LR
  Agent --> OmniMCP
  OmniMCP --> Session
  Session --> Router
  Router --> GitHub
  Router --> E2B
  Router --> Termux
  Auth[(Accounts + Vault)] -.-> Session
  GW[MCP Gateway /mcp] --> Router
```

## Highlights (v0.5)

| Area | Capability |
|------|------------|
| **Security** | Per-server secret injection · user-scoped accounts · approval policies that cannot be loosened · redacted gateway responses |
| **Persistence** | `~/.omnimcp` — accounts, vault, connectors, sessions, OAuth state |
| **Gateway** | `POST /mcp` JSON-RPC (`initialize`, `tools/list`, `tools/call`) + `/tools` `/execute` · API key |
| **OAuth** | CSRF state · code exchange · refresh · revoke |
| **Hub + CLI** | Search integrations · `omnimcp link` / `session` / `gateway` |
| **Adapters** | OpenAI Agents · Anthropic · generic function-calling |

## Quick start

```bash
git clone https://github.com/zema-tech/omni-mcp.git
cd omni-mcp
pnpm install
pnpm build
pnpm test
```

```ts
import { OmniMCP } from "@omnimcp/core";

const omni = new OmniMCP();

omni.linkApiKey({
  userId: "alice",
  provider: "github",
  secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: process.env.GITHUB_TOKEN! },
});

const session = await omni.create("alice", {
  apps: ["github"],
  gateway: { port: 3920, apiKey: process.env.OMNIMCP_GATEWAY_KEY },
});

console.log(session.gatewayUrl); // http://127.0.0.1:3920
// MCP endpoint: POST http://127.0.0.1:3920/mcp
await session.close();
```

### CLI (persistent data dir)

```bash
pnpm build:cli
export OMNIMCP_DATA_DIR=~/.omnimcp   # default
export OMNIMCP_VAULT_KEY=your-long-secret

omnimcp apps
omnimcp link github --user alice --secret GITHUB_PERSONAL_ACCESS_TOKEN=ghp_xxx
omnimcp session create --user alice --apps github --gateway
omnimcp gateway --port 3920 --api-key "$OMNIMCP_GATEWAY_KEY"
```

## Integrated toolkits

| Toolkit | Role | Status |
|---------|------|--------|
| **E2B Sandbox** | Desktop + code interpreter MCP | Integrated |
| **Termux** | Android device bridge (Go) | Integrated |
| **GitHub, Slack, Gmail, Notion, Drive, Discord** | Catalog + official/community MCP packages | Available |

See [registry/apps.json](registry/apps.json).

## Security principles

- Credentials **never** appear in tool descriptors or agent-facing account lists (names only).
- Each MCP subprocess gets **only its provider’s** env keys.
- Session override of approvals can **tighten** policy, not weaken `always` → `never`.
- Gateway without approval queue **fails closed** on risky tools.

Details: **[docs/SECURITY.md](docs/SECURITY.md)**

## Documentation

| Doc | Link |
|-----|------|
| Architecture | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Security | [docs/SECURITY.md](docs/SECURITY.md) |
| Integrations | [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) |
| Accounts & approvals | [docs/ACCOUNTS_AND_APPROVALS.md](docs/ACCOUNTS_AND_APPROVALS.md) |
| Roadmap 1–3 / 4–7 | [docs/ROADMAP_1_3.md](docs/ROADMAP_1_3.md) · [docs/ROADMAP_4_7.md](docs/ROADMAP_4_7.md) |

## License

[MIT](LICENSE)

---

<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:050814,50:312E81,100:0e7490&height=140&section=footer&text=Build%20once.%20Connect%20everywhere.&fontSize=20&fontColor=E0E7FF&fontAlignY=55" width="100%" alt="" />
  <p><b>OmniMCP</b> · by <a href="https://github.com/zema-tech">zema-tech</a></p>
</div>
