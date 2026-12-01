<!--
  OmniMCP · README
  Visual identity: midnight / electric violet / cyan
-->

<div align="center">

  <img src="https://capsule-render.vercel.app/api?type=rect&height=220&color=0:090B1A,45:17143A,100:063B4A&text=OMNI%20MCP&fontColor=F4F7FF&fontSize=66&fontAlignY=43&desc=One%20gateway.%20Every%20tool.%20Your%20AI%20ecosystem.&descAlignY=66&descSize=17&animation=fadeIn" width="100%" alt="OmniMCP — One gateway. Every tool. Your AI ecosystem." />

  <br />

  <h3>⚡ The open-source, MCP-native integration hub for AI agents.</h3>

  <p>
    Connect MCP servers, discover tools progressively, and orchestrate integrations
    through one unified session layer.
  </p>

  <p>
    <a href="https://github.com/zema-tech/omni-mcp/stargazers"><img src="https://img.shields.io/github/stars/zema-tech/omni-mcp?style=for-the-badge&logo=github&color=7C3AED&label=STARS" alt="GitHub stars" /></a>
    <a href="https://github.com/zema-tech/omni-mcp/network/members"><img src="https://img.shields.io/github/forks/zema-tech/omni-mcp?style=for-the-badge&logo=git&color=0891B2&label=FORKS" alt="GitHub forks" /></a>
    <a href="https://github.com/zema-tech/omni-mcp/blob/main/LICENSE"><img src="https://img.shields.io/badge/LICENSE-MIT-22C55E?style=for-the-badge" alt="MIT license" /></a>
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

Instead of wiring every AI agent to every tool separately, OmniMCP gives your application one place to connect MCP servers, discover available tools, and execute them through isolated user sessions.

The project takes inspiration from integration platforms such as [Composio](https://github.com/ComposioHQ/composio), with an **MCP-first, open-source approach**.

> **One integration layer. Multiple servers. A cleaner toolchain for AI agents.**

## ◈ The idea

<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=soft&color=gradient&customColorList=6,8,12&height=100&section=header&text=From%20fragmented%20tools%20to%20one%20unified%20hub&fontSize=22&fontColor=FFFFFF" width="100%" alt="From fragmented tools to one unified hub" />
</div>

An agent should not need a different integration strategy for every service. OmniMCP is designed to sit between your agent and the MCP servers it needs.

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

## ⚙️ Core capabilities

<table>
  <tr>
    <td width="50%">
      <h3>◉ Session-based access</h3>
      Create a session for a user and select the apps and servers available to it.
    </td>
    <td width="50%">
      <h3>⌕ Progressive discovery</h3>
      Load tool descriptors from the catalog and retrieve live tools from connected MCP servers.
    </td>
  </tr>
  <tr>
    <td>
      <h3>⇄ Multiple transports</h3>
      Connect local servers over stdio or remote servers through the supported SSE transport.
    </td>
    <td>
      <h3>⌘ Unified execution</h3>
      Search tools and execute them through a consistent session API.
    </td>
  </tr>
  <tr>
    <td>
      <h3>▣ Server isolation</h3>
      Each toolkit can run as its own MCP server process.
    </td>
    <td>
      <h3>⌑ Credential boundaries</h3>
      Server credentials are passed through environment configuration, not tool descriptions.
    </td>
  </tr>
</table>

## 🧩 Integrated toolkits

The following custom servers are currently integrated into this monorepo:

| Toolkit | What it brings | Implementation | Status |
|:--|:--|:--:|:--:|
| **E2B Sandbox** | Cloud desktop, computer-use and code-interpreter sandbox tools | TypeScript | 🟢 Integrated |
| **Termux** | Android device bridge, shell, files and UI automation | Go | 🟢 Integrated |

<p align="center">
  <a href="https://github.com/zema-tech/e2b-sandbox-mcp"><img src="https://img.shields.io/badge/E2B-Sandbox-7C3AED?style=for-the-badge&logo= linux&logoColor=white" alt="E2B Sandbox" /></a>
  <a href="https://github.com/zema-tech/termux-mcp"><img src="https://img.shields.io/badge/Termux-Android-16A34A?style=for-the-badge&logo=android&logoColor=white" alt="Termux Android" /></a>
</p>

### Catalog availability

OmniMCP's catalog also includes entries for external MCP servers and future integrations. **Available** does not mean a custom OmniMCP server is bundled, and **planned** integrations are not ready to use yet.

| App | Catalog status |
|:--|:--|
| Filesystem, GitHub | Available via catalog |
| Slack, Gmail, Notion, Discord | Planned |
| Linear, Stripe, Telegram, Shopify | Planned |

See the source of truth: [registry/apps.json](registry/apps.json).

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

The example creates a session, lists available tools, searches for sandbox tools, and closes the session. The actual sandbox execution example is commented out until you choose to invoke it.

## 💻 Use the Core API

The core package currently lives in this monorepo at `packages/core`. It is not presented here as a published npm package.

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

You can add an external server to a session. For a remote Termux instance, configure its reachable MCP endpoint:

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

Remote URL connections currently use the MCP SDK's SSE client transport. Make sure the endpoint is reachable and compatible with that transport.

## 🏗️ Architecture

OmniMCP is organized as a TypeScript monorepo with custom MCP servers alongside the core session and transport layer.

```text
omni-mcp/
├── packages/
│   ├── core/                 # Sessions, catalog, MCP transport and routing
│   ├── providers/            # Provider adapter workspace
│   └── cli/                  # CLI workspace
├── servers/
│   ├── e2b-sandbox/          # TypeScript MCP server
│   ├── termux/               # Go MCP server for Android
│   ├── gmail/                # Planned
│   ├── slack/                # Planned
│   └── notion/               # Planned
├── registry/
│   └── apps.json             # App and toolkit catalog
├── docs/
│   └── ARCHITECTURE.md
└── examples/
    └── session-e2b.ts
```

**Runtime lifecycle**

1. `OmniMCP.create(userId, options)` resolves the requested apps.
2. The core connects to configured MCP servers.
3. `session.tools()` returns live tools when available, with catalog fallback.
4. `session.searchTools(query)` filters the available tool descriptors.
5. `session.execute(name, args)` routes a call to a connected server.
6. `session.close()` closes connected clients and transports.

Read the deeper technical overview in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## 🗺️ Roadmap

The roadmap reflects the current repository direction. Items below are planned work, not claims of shipped functionality.

| Area | Direction | Status |
|:--|:--|:--:|
| Core | Session lifecycle, catalog and MCP routing | 🟢 In progress |
| Tool discovery | Catalog descriptors and live `tools/list` | 🟢 Implemented |
| Custom toolkits | E2B Sandbox and Termux | 🟢 Integrated |
| Authentication | Reusable account linking and OAuth flows | ◷ Planned |
| Approvals | Policies and confirmation for sensitive actions | ◷ Planned |
| Hosted gateway | Persistent sessions and hosted MCP endpoints | ◷ Planned |
| SDKs & adapters | Python SDK and agent-framework adapters | ◷ Planned |
| Ecosystem | Community registry and additional toolkits | ◷ Planned |

## 🔐 Security principles

Integrations should be powerful without turning the agent context into a secret store.

- **Keep credentials server-side.** Pass secrets through environment variables or the appropriate server-side credential mechanism.
- **Use least privilege.** Give each server only the credentials and permissions it needs.
- **Treat tool calls as actions.** Review the permissions of shell, device-control, filesystem and remote execution tools before exposing them to an agent.
- **Protect remote endpoints.** Use authenticated, encrypted connections and avoid exposing development endpoints publicly.
- **Do not commit secrets.** Keep API keys in local environment configuration and rotate any credential that is accidentally exposed.

Security features such as a built-in approval and policy engine remain planned work.

## 🤝 Contributing

OmniMCP is built to grow through community integrations and improvements.

Good places to contribute:

- Build and maintain an MCP server for an app.
- Improve session lifecycle, routing and transport reliability.
- Add tests, examples and documentation.
- Help design authentication, permissions and approval workflows.

Before opening a pull request:

1. Check the existing [architecture notes](docs/ARCHITECTURE.md).
2. Follow the repository's [contribution guide](CONTRIBUTING.md).
3. Keep changes focused and include reproduction steps or tests where applicable.

Found an issue or have an integration idea? [Open an issue](https://github.com/zema-tech/omni-mcp/issues).

## 📚 Documentation & links

| Resource | Link |
|:--|:--|
| Architecture | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| App registry | [registry/apps.json](registry/apps.json) |
| Custom servers | [servers/README.md](servers/README.md) |
| E2B Sandbox MCP | [zema-tech/e2b-sandbox-mcp](https://github.com/zema-tech/e2b-sandbox-mcp) |
| Termux MCP | [zema-tech/termux-mcp](https://github.com/zema-tech/termux-mcp) |
| MCP specification | [modelcontextprotocol.io](https://modelcontextprotocol.io/) |

## 📄 License

OmniMCP is released under the [MIT License](LICENSE).

---

<div align="center">

  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:090B1A,50:312E81,100:0891B2&height=120&section=footer" width="100%" alt="" />

  <h3>Build once. Connect everywhere.</h3>
  <p><b>OmniMCP</b> · Open infrastructure for the MCP ecosystem.</p>
  <sub>Built in the open by <a href="https://github.com/zema-tech">zema-tech</a> and contributors.</sub>

  <br /><br />
  <a href="https://github.com/zema-tech/omni-mcp">⭐ Star the project</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/zema-tech/omni-mcp/issues">💡 Share an idea</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/zema-tech/omni-mcp/fork">🍴 Fork and build</a>

</div>
