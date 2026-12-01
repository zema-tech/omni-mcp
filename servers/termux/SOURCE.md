# Source of truth

This toolkit is integrated from:

**https://github.com/zema-tech/termux-mcp**

### Original layout (reference)

```
cmd/termux-mcp/          # CLI entry
internal/
  config/ audit/ auth/ oauth/
  exec/ registry/ server/ tasks/ tunnel/ version/
  tools/
    device/ communication/ media/ files/
    ui/ shell/ tasks/ utility/ clipboard/ kit/
scripts/install.sh
config.example.yaml
docs/
```

### Sync options

**Submodule (recommended for Go project):**

```bash
git submodule add https://github.com/zema-tech/termux-mcp.git servers/termux/src
```

**Or rsync:**

```bash
git clone --depth 1 https://github.com/zema-tech/termux-mcp.git /tmp/termux-mcp
rsync -av --exclude .git /tmp/termux-mcp/ servers/termux/src/
```

OmniMCP treats this as a remote/local MCP server that can be attached to a session (stdio or HTTP/SSE URL).
