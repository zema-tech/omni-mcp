# Source of truth

This toolkit is integrated from:

**https://github.com/zema-tech/e2b-sandbox-mcp**

### Original layout (reference)

```
src/
  index.ts              # stdio MCP entry
  server.ts             # HTTP/Express entry
  app.ts                # main Express + tool wiring
  sandbox-manager.ts
  computer-use-tools.ts
  code-tools.ts
  kaggle-tools.ts
  llm-tools.ts
  natural-language-tools.ts
  streaming/
  types/
```

To sync the latest code into this folder:

```bash
# from omni-mcp root
git clone --depth 1 https://github.com/zema-tech/e2b-sandbox-mcp.git /tmp/e2b-sandbox-mcp
rsync -av --exclude node_modules --exclude dist --exclude .git /tmp/e2b-sandbox-mcp/ servers/e2b-sandbox/
```

Or treat the original repo as submodule:

```bash
git submodule add https://github.com/zema-tech/e2b-sandbox-mcp.git servers/e2b-sandbox
```
