# Roadmap items 4–7

## 4. Integration Hub

```ts
import { OmniMCP, IntegrationHub } from "@omnimcp/core";

const omni = new OmniMCP();
omni.searchHub({ query: "mail", category: "email", userId: "alice" });
omni.getHub().setup("gmail");
omni.getHub().categories();
```

CLI: `omnimcp apps`, `omnimcp setup <app>`, `omnimcp tools <app>`

## 5. Authentication

- `AuthManager.linkApiKey` / `linkOAuthTokens`
- `SecretVault` AES-256-GCM when `OMNIMCP_VAULT_KEY` is set
- Optional path: `OMNIMCP_VAULT_PATH`
- OAuth presets: `google`, `github`, `slack`

```ts
omni.linkApiKey({
  userId: "alice",
  provider: "github",
  secrets: { GITHUB_PERSONAL_ACCESS_TOKEN: "ghp_..." },
});

const auth = omni.getAuth();
auth.configureOAuthFromPreset("google", CLIENT_ID, CLIENT_SECRET);
const { url, state } = auth.buildAuthorizeUrl("google");
// after redirect:
const tokens = await auth.exchangeCode("google", code);
auth.linkOAuthTokens({ userId: "alice", provider: "google", tokens });
```

## 6. Agent Adapters

| Package | Format |
|---------|--------|
| `@omnimcp/openai-agents` | OpenAI Agents / function tools + `execute` |
| `@omnimcp/anthropic` | Claude `tools` + `handleToolUse` |
| `@omnimcp/generic` | Chat Completions `tools` + parse tool_calls |

```ts
import { OpenAIAgentsProvider } from "@omnimcp/openai-agents";

const session = await omni.create("u", { apps: ["github"], connect: false });
const tools = await session.tools();
const provider = new OpenAIAgentsProvider();
const agentTools = provider.adaptSession(tools, (n, a) => session.execute(n, a));
```

## 7. CLI

```bash
pnpm build:cli
# or: node packages/cli/dist/index.js

omnimcp apps --category communication
omnimcp setup github
omnimcp link github --user alice --secret GITHUB_PERSONAL_ACCESS_TOKEN=ghp_xxx
omnimcp accounts --user alice
omnimcp session create --user alice --apps github,notion
omnimcp connectors add-remote --name termux --url https://...
omnimcp gateway --port 3920
```
