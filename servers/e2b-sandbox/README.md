# E2B Sandbox Toolkit (OmniMCP)

> Integrated from [zema-tech/e2b-sandbox-mcp](https://github.com/zema-tech/e2b-sandbox-mcp)

MCP server that gives AI agents **secure cloud sandboxes** via E2B:

- Desktop Ubuntu sandboxes + computer-use (click, type, drag, scroll, screenshots, VNC)
- Code interpreter (Python/JS)
- Kaggle tools (datasets, kernels, competitions)
- Natural-language computer actions

## Status in OmniMCP

| Field | Value |
|-------|-------|
| App ID | `e2b-sandbox` |
| Category | system / developer tools |
| Status | **integrated** (source toolkit) |
| Language | TypeScript |
| Upstream | https://github.com/zema-tech/e2b-sandbox-mcp |

## Quick use (standalone)

```bash
cd servers/e2b-sandbox
npm install
npm run build
E2B_API_KEY=e2b_xxx node dist/server.js
# or stdio: node dist/index.js --e2b-api-key e2b_xxx
```

## Tools (main)

- `create_sandbox` / `cleanup_sandbox` / `list_sandboxes`
- `execute_computer_action` (click, type, keypress, drag, scroll, screenshot)
- `get_stream_url` / `get_screenshot`
- Code execution tools
- Kaggle API tools (when credentials present)

## Env

```env
E2B_API_KEY=required
OPENAI_API_KEY=optional
ANTHROPIC_API_KEY=optional
KAGGLE_API_TOKEN=optional
PORT=10000
```

## OmniMCP session example

```ts
const session = await omni.create("user_1", {
  apps: ["e2b-sandbox"],
});
```

Full implementation lives in this folder (synced from the original repo).
Further collage/refactor will wire it into the core gateway as a first-class toolkit.
