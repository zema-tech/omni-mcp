# OmniMCP architecture

Open-source **MCP-native** alternative to Composio.

## Stack (v0.4)

| Layer | Module |
|-------|--------|
| 1 Core | sessions, accounts, approvals, ToolRouter, SessionStore |
| 2 Gateway | `McpGateway` HTTP `/tools` `/execute` |
| 3 Connector | `UniversalConnector` local stdio + remote SSE |
| 4 Hub | `IntegrationHub` catalog search + setup status |
| 5 Auth | `AuthManager` + `SecretVault` (AES-GCM) + OAuth presets |
| 6 Adapters | `@omnimcp/openai-agents`, `anthropic`, `generic` |
| 7 CLI | `omnimcp` binary |

## Layout

```text
packages/core/src/
  index.ts catalog.ts accounts.ts approvals.ts
  transport.ts router.ts session-store.ts
  connector.ts gateway.ts hub.ts auth.ts
packages/cli/
packages/providers/{openai-agents,anthropic,generic}/
servers/{e2b-sandbox,termux}/
registry/apps.json
```

## Runtime

```text
CLI / SDK / Agent adapter
        │
        ▼
   OmniMCP.create
        │
   Hub + Auth + Accounts
        │
   resolve apps + connectors
        │
   connectServers (stdio/SSE)
        │
   ToolRouter + optional McpGateway
        │
   session.tools / execute / approve
```
