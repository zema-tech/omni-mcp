# Termux MCP Toolkit (OmniMCP)

> Integrated from [zema-tech/termux-mcp](https://github.com/zema-tech/termux-mcp)

Go-based MCP server that turns an **Android device running Termux** into a tool endpoint for AI agents.

### Capabilities

- Device & system (battery, sensors, location, Wi-Fi, brightness…)
- Communication (SMS, contacts, call log, notifications)
- Media (camera, audio, TTS, STT)
- Files (sandboxed list/read/write/search/move/delete)
- UI automation (screenshot, hierarchy dump, tap, swipe, long-press, click-by-text)
- Shell & background tasks (allowlist + audit)
- Transports: stdio, Streamable HTTP, Cloudflare quick tunnel + OAuth/token auth

## Status in OmniMCP

| Field | Value |
|-------|-------|
| App ID | `termux` |
| Category | system / mobile |
| Status | **integrated** (source toolkit) |
| Language | Go 1.25+ |
| Upstream | https://github.com/zema-tech/termux-mcp |

## Quick use (on device)

```bash
# Inside Termux
export TERMUX_MCP_REPO="https://github.com/zema-tech/termux-mcp.git"
curl -fsSL https://github.com/zema-tech/termux-mcp/raw/main/scripts/install.sh | bash

termux-mcp doctor
termux-mcp serve stdio
# or
termux-mcp serve http
```

## OmniMCP session example

```ts
const session = await omni.create("user_1", {
  apps: ["termux"],
  // or remote URL of a running termux-mcp instance
  servers: [{
    name: "termux",
    url: "https://xxxx.trycloudflare.com/mcp",
    transport: "sse",
  }],
});
```

## Security

Sensitive / dangerous modules are gated. Shell is controlled by allow/deny patterns.
See upstream docs: `docs/SECURITY.md`, `docs/CONFIGURATION.md`, `docs/REMOTE_ACCESS.md`.

Full implementation is maintained in the upstream repo; this folder is the OmniMCP toolkit entry + collage point.
