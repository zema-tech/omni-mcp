# Integrations

OmniMCP exposes preconfigured **integrations**. Flow:

1. **Select** — `listIntegrations()` / `list_apps`
2. **Configure credentials** — `linkAccount({ provider, secrets })`
3. **Session** — `create(userId, { apps: [...] })`
4. **Tools** — `tools()` / `execute()`

Secrets stay in the account store and are injected only into the MCP server env.

## Available integrations

| id | Category | Auth | Package / server |
|----|----------|------|------------------|
| `github` | development | `GITHUB_PERSONAL_ACCESS_TOKEN` | `@modelcontextprotocol/server-github` |
| `discord` | communication | `DISCORD_TOKEN` | `discord-mcp` (npx) |
| `gmail` | email | Google OAuth | `@gongrzhe/server-gmail-autoauth-mcp` |
| `notion` | productivity | `NOTION_TOKEN` | `@notionhq/notion-mcp-server` |
| `slack` | communication | `SLACK_BOT_TOKEN` | `@modelcontextprotocol/server-slack` |
| `google-drive` | storage | Google OAuth | `@modelcontextprotocol/server-gdrive` |
| `e2b-sandbox` | system | `E2B_API_KEY` | `servers/e2b-sandbox` |
| `termux` | system | (device / URL) | `servers/termux` |
| `filesystem` | system | — | `@modelcontextprotocol/server-filesystem` |

## Example

```ts
import { OmniMCP } from "@omnimcp/core";

const omni = new OmniMCP();

// 1. See what is available
console.log(omni.listIntegrations().map((i) => i.id));

// 2. Inspect setup for one app
console.log(omni.integrationSetup("github"));
// → requirements (env keys) + catalog tools

// 3. Link credentials (once per user)
omni.linkAccount({
  userId: "alice",
  provider: "github",
  secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: process.env.GITHUB_TOKEN! },
});

omni.linkAccount({
  userId: "alice",
  provider: "slack",
  secrets: {
    SLACK_BOT_TOKEN: process.env.SLACK_BOT_TOKEN!,
    SLACK_TEAM_ID: process.env.SLACK_TEAM_ID!,
  },
});

// 4. Open a session with selected integrations
const session = await omni.create("alice", {
  apps: ["github", "slack", "notion"],
});

const tools = await session.tools();
await session.execute("search_repositories", { query: "mcp server" });
await session.close();
```

Google apps (`gmail`, `google-drive`) share provider `google` — one linked OAuth account can satisfy both if the refresh token has the right scopes.

## Meta-tools

| Tool | Effect |
|------|--------|
| `list_integrations` / `list_apps` | Catalog of selectable apps |
| `integration_setup` | `{ appId }` → requirements + tools |
| `list_accounts` | Linked accounts (no secret values) |
| `search_tools` | Filter tools by keyword |
