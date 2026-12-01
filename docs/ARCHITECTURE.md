# OmniMCP architecture

Open-source **MCP-native** alternative to Composio, with ideas from
[Composio](https://github.com/ComposioHQ/composio) and
[Executor](https://github.com/UsefulSoftwareCo/executor).

## Design goals

| Idea | Source | OmniMCP today |
|------|--------|----------------|
| Session per user, `create` → `tools` → `execute` | Composio | ✅ `@omnimcp/core` |
| Toolkit / app catalog | Composio | ✅ `catalog.ts` + `registry/apps.json` |
| Progressive tool loading | Composio | ✅ catalog descriptors → live `tools/list` |
| Meta-tools (`search_tools`, `list_apps`) | Executor (`skills` + `execute`) | ✅ session methods + `execute` aliases |
| Credentials never in agent context | Executor | ✅ only via `env` / process env on stdio servers |
| Apps as isolated processes | Executor | ✅ each toolkit is its own MCP server |
| Approvals before risky tools | Executor | ⏳ planned |
| Hosted MCP URL per session | Composio / Executor | ⏳ placeholder URL |
| Account linking (OAuth / API key once) | both | ⏳ planned |

## Current layout

```text
omni-mcp/
├── packages/core/          # sessions + transport + catalog
│   └── src/
│       ├── index.ts        # OmniMCP, Session
│       ├── catalog.ts      # app → server config + tool descriptors
│       └── transport.ts    # stdio + SSE MCP clients
├── servers/
│   ├── e2b-sandbox/        # TypeScript MCP (E2B desktop + code)
│   └── termux/             # Go MCP (Android device)
├── registry/apps.json
└── packages/providers/     # framework adapters (stub)
```

## Runtime flow

```text
Agent / SDK
    │
    ▼
OmniMCP.create(userId, { apps: ["e2b-sandbox", "termux"] })
    │
    ├─ resolveApps() from catalog
    ├─ connectServers()  → StdioClientTransport | SSEClientTransport
    └─ Session
           ├─ tools()      → live tools/list (or catalog fallback)
           ├─ searchTools()
           ├─ execute()    → client.callTool
           └─ close()      → kill subprocesses / close SSE
```

### E2B

- stdio or HTTP server under `servers/e2b-sandbox`
- requires `E2B_API_KEY` in session `env`

### Termux

- preferred: remote `url` (LAN or Cloudflare tunnel) so the agent runs on a PC
- stdio only if the agent process is on the same Android/Termux host

```ts
await omni.create("u1", {
  apps: ["e2b-sandbox"],
  servers: [
    { name: "termux", url: "https://xxxx.trycloudflare.com/mcp" },
  ],
  env: { E2B_API_KEY: process.env.E2B_API_KEY! },
});
```

## Future (Executor / Composio-shaped)

1. **Accounts** — store API keys / OAuth once; inject into server env at connect time
2. **Approvals** — policy per tool (`always` / `never` / `risky`); pause execute until user confirms
3. **Code mode** — single `execute` that runs short TS against multiple apps (Executor)
4. **Session store** — persist `sessionId` across processes
5. **Hosted gateway** — real `session.mcp.url` multiplex
6. **Providers** — OpenAI Agents / Anthropic / Vercel AI adapters in `packages/providers`

## Non-goals

- Replacing official MCP servers when they exist (we prefer them via catalog `status: available`)
- Shipping credentials to the LLM context window
