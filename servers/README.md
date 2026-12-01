# OmniMCP Custom Servers

This folder contains **high-quality MCP servers / toolkits** used by the OmniMCP hub (open-source Composio-style alternative).

Servers can be used:
- Standalone (any MCP client)
- Through the OmniMCP gateway (recommended)

## Integrated (live toolkits)

| App ID | Name | Language | Status | Upstream |
|--------|------|----------|--------|----------|
| `e2b-sandbox` | E2B Sandbox | TypeScript | **integrated** | [e2b-sandbox-mcp](https://github.com/zema-tech/e2b-sandbox-mcp) |
| `termux` | Termux (Android) | Go | **integrated** | [termux-mcp](https://github.com/zema-tech/termux-mcp) |

## Planned / In Progress

| App | Status | Priority | Notes |
|-----|--------|----------|-------|
| Slack | Planned | High | Messages, channels, users |
| Gmail | Planned | High | Read, send, search, labels |
| Notion | Planned | High | Pages, databases, blocks |
| Discord | Planned | High | Messages, servers, channels |
| Linear | Planned | Medium | Issues, projects, comments |
| Stripe | Planned | Medium | Customers, payments, invoices |
| Telegram | Planned | Medium | Bots, messages |
| Shopify | Planned | Medium | Products, orders |
| HubSpot | Planned | Low | Contacts, deals |
| X / Twitter | Planned | Medium | Posts, DMs (API limits) |

## How to add a new server

1. Create a folder: `servers/<app-id>/`
2. Add `README.md` + `SOURCE.md` (upstream link) + implementation or submodule
3. Prefer TypeScript, Python or Go
4. Register the app in `registry/apps.json`
5. Update this table

We follow the official MCP specification: https://modelcontextprotocol.io
