# Roadmap items 1–3

## 1. Core stabilization

- `SessionStore` — metadata + tool routes; optional JSON file persistence
- `ToolRouter` — deterministic `tool → server` (supports `server__tool` namespaces)
- Parallel `connectServers`, filtered env, clearer errors on `execute`
- `session.refresh()` rebuilds live tools + routes
- `omni.use(sessionId)` reloads from store

## 2. MCP Gateway

Single HTTP endpoint in front of many MCP servers:

```ts
const session = await omni.create("u1", {
  apps: ["github"],
  gateway: { port: 3920, apiKey: "secret" },
});
// session.gatewayUrl → http://127.0.0.1:3920
```

| Method | Path | Role |
|--------|------|------|
| GET | `/health` | status |
| GET | `/tools` | aggregated tools + routes |
| POST | `/execute` | `{ "tool": "name", "arguments": {} }` |

Optional `Authorization: Bearer <apiKey>`.

## 3. Universal Connector

Register servers outside the catalog:

```ts
omni.registerLocal({
  name: "my-fs",
  command: "npx",
  args: ["-y", "@modelcontextprotocol/server-filesystem", "/tmp"],
});

omni.registerRemote({
  name: "termux-phone",
  url: "https://xxxx.trycloudflare.com/sse",
});

const session = await omni.create("u1", {
  apps: ["github"],
  includeConnectors: true, // default
});
```

Also: `registerServer(config)`, `listConnectors()`, `unregisterServer(name)`.
