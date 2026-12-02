<div align="center">

  <img src="docs/assets/hero.jpg" width="100%" alt="OmniMCP — One gateway. Every tool. Your AI ecosystem." />

  <h3>⚡ The open-source, MCP-native integration hub for AI agents.</h3>

  <p>
    <em>Connect MCP servers, discover tools progressively, and orchestrate integrations
    through one unified session layer.</em>
  </p>

  <p>
    <a href="https://github.com/zema-tech/omni-mcp/stargazers"><img src="https://img.shields.io/github/stars/zema-tech/omni-mcp?style=for-the-badge&logo=github&color=7C3AED&label=STARS" alt="GitHub stars" /></a>
    <a href="https://github.com/zema-tech/omni-mcp/network/members"><img src="https://img.shields.io/github/forks/zema-tech/omni-mcp?style=for-the-badge&logo=git&color=0891B2&label=FORKS" alt="GitHub forks" /></a>
    <a href="LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-22C55E?style=for-the-badge" alt="MIT license" /></a>
    <img src="https://img.shields.io/badge/MCP-NATIVE-8B5CF6?style=for-the-badge" alt="MCP native" />
    <img src="https://img.shields.io/badge/STATUS-EARLY%20DEVELOPMENT-F59E0B?style=for-the-badge" alt="Early development" />
  </p>

  <p>
    <a href="#-what-is-omnimcp">Explore</a> ·
    <a href="#-quick-start">Quick start</a> ·
    <a href="docs/ARCHITECTURE.md">Architecture</a> ·
    <a href="#-contributing">Contribute</a>
  </p>

</div>

---

## ✦ What is OmniMCP?

**OmniMCP is a unified hub for the Model Context Protocol (MCP).**

Instead of wiring every AI agent to every tool separately, OmniMCP gives your
application one place to connect MCP servers, discover available tools, and
execute them through isolated user sessions.

The project takes inspiration from integration platforms such as
[Composio](https://github.com/ComposioHQ/composio), with an **MCP-first,
open-source approach**.

> **One integration layer. Multiple servers. A cleaner toolchain for AI agents.**

<div align="center">
  <img src="docs/assets/idea.jpg" width="90%" alt="From fragmented tools to one unified hub" />
</div>

---

## ◈ The idea

An agent should not need a different integration strategy for every service.
OmniMCP is designed to sit between your agent and the MCP servers it needs.

<div align="center">
  <img src="docs/assets/arch.jpg" width="90%" alt="OmniMCP architecture: agent to core to servers" />
</div>

```mermaid
flowchart TB
    A["AI Agent / Application"] --> O["OmniMCP Core"]
    O --> S["User Session"]
    S --> D["Tool discovery"]
    S --> R["Tool router"]
    R --> E["E2B Sandbox MCP"]
    R --> T["Termux MCP"]
    R --> X["External MCP servers"]
    C["App Catalog"] --> S
    G["Credentials / Environment"] -.-> R
```

---

## ⚙️ Core capabilities

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>◉ Session-based access</h3>
      Create a session for a user and select the apps and servers available to it.
    </td>
    <td width="50%" valign="top">
      <h3>⌕ Progressive discovery</h3>
      Load tool descriptors from the catalog and retrieve live tools from connected MCP servers.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>⇄ Multiple transports</h3>
      Connect local servers over stdio or remote servers through the supported SSE transport.
    </td>
    <td valign="top">
      <h3>⌘ Unified execution</h3>
      Search tools and execute them through a consistent session API.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>▣ Server isolation</h3>
      Each toolkit can run as its own MCP server process.
    </td>
    <td valign="top">
      <h3>⌑ Credential boundaries</h3>
      Server credentials are passed through environment configuration, not tool descriptions.
    </td>
  </tr>
</table>

---

## 🧩 Integrated toolkits

The following custom servers are currently integrated into this monorepo:

| Toolkit | What it brings | Implementation | Status |
|:--|:--|:--:|:--:|
| **E2B Sandbox** | Cloud desktop, computer-use and code-interpreter sandbox tools | TypeScript | 🟢 Integrated |
| **Termux** | Android device bridge, shell, files and UI automation | Go | 🟢 Integrated |

<p align="center">
  <a href="https://github.com/zema-tech/e2b-sandbox-mcp"><img src="https://img.shields.io/badge/E2B-Sandbox-7C3AED?style=for-the-badge&logo=linux&logoColor=white" alt="E2B Sandbox" /></a>
  <a href="https://github.com/zema-tech/termux-mcp"><img src="https://img.shields.io/badge/Termux-Android-16A34A?style=for-the-badge&logo=android&logoColor=white" alt="Termux Android" /></a>
</p>

### Catalog availability

OmniMCP's catalog also includes entries for external MCP servers and future
integrations. **Available** does not mean a custom OmniMCP server is bundled,
and **planned** integrations are not ready to use yet.

| App | Catalog status |
|:--|:--|
| Filesystem, GitHub | Available via catalog |
| Slack, Gmail, Notion, Discord | Planned |
| Linear, Stripe, Telegram, Shopify | Planned |

See the source of truth: [registry/apps.json](registry/apps.json).

---

## 🚀 Quick start

### Requirements

- Node.js **18+** for the core package
- [pnpm](https://pnpm.io/) 9+
- Go toolchain only if you are building or running the Termux server
- An E2B API key for the E2B toolkit

### 1. Clone the repository

```bash
git clone https://github.com/zema-tech/omni-mcp.git
cd omni-mcp
pnpm install
```

### 2. Build the core and E2B server

```bash
pnpm build
```

### 3. Configure the E2B credential

Keep secrets out of source control. Provide your key through the environment:

```bash
export E2B_API_KEY="your-e2b-api-key"
```

### 4. Run the session example

```bash
npx tsx examples/session-e2b.ts
```

The example creates a session, lists available tools, searches for sandbox
tools, and closes the session. The actual sandbox execution example is
commented out until you choose to invoke it.

---

## 💻 Use the Core API

The core package currently lives in this monorepo at `packages/core`. It is not
presented here as a published npm package.

```ts
import { OmniMCP } from "./packages/core/src/index.js";

const omni = new OmniMCP({
  env: {
    E2B_API_KEY: process.env.E2B_API_KEY ?? "",
  },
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

// Execute a tool when the server and credentials are configured
// const result = await session.execute("create_sandbox", {
//   resolution: [1280, 720],
// });

await session.close();
```

### Connect an external MCP server

You can add an external server to a session. For a remote Termux instance,
configure its reachable MCP endpoint:

```ts
const session = await omni.create("user_123", {
  apps: ["e2b-sandbox"],
  servers: [
    {
      name: "termux",
      url: "https://your-device-endpoint.example/mcp",
    },
  ],
  env: {
    E2B_API_KEY: process.env.E2B_API_KEY ?? "",
  },
});
```

Remote URL connections currently use the MCP SDK's SSE client transport. Make
sure the endpoint is reachable and compatible with that transport.

---

## 🏗️ Architecture

OmniMCP is organized as a TypeScript monorepo with custom MCP servers alongside
the core session and transport layer.

```text
omni-mcp/
├── packages/
│   ├── core/                 # Sessions, catalog, MCP transport and routing
│   ├── providers/            # Provider adapter workspace
│   └── cli/                  # CLI workspace
├── servers/
│   ├── e2b-sandbox/          # TypeScript MCP server
│   └── termux/               # Go MCP server for Android
├── registry/                 # App catalog (apps.json)
├── examples/                 # Runnable session examples
└── docs/                     # Architecture and project docs
```

---

## 🗺️ Roadmap

- [ ] Streamable HTTP transport alongside SSE
- [ ] Catalog integrations: Slack, Gmail, Notion, Discord
- [ ] Credential vault with multi-tenant session isolation
- [ ] CLI for local server orchestration
- [ ] Observability: tracing and audit for tool execution

---

## 🤝 Contributing

Contributions are welcome! Please read
[CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request.

---

<div align="center">

  <img src="https://img.shields.io/badge/OMNI%20MCP-One%20gateway.%20Every%20tool.-7C3AED?style=for-the-badge" alt="OmniMCP" /><br/>
  <sub>Built with ⚡ by <a href="https://github.com/zema-tech">zema-tech</a> · MIT License</sub>

</div>
