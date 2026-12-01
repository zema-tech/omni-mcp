# Source of truth — e2b-sandbox

Full TypeScript sources come from the zip at the repo root:

- `e2b-sandbox-mcp-main.zip` (uploaded from https://github.com/zema-tech/e2b-sandbox-mcp)

## Extract into this folder

From the **omni-mcp root**:

```bash
bash scripts/extract-toolkits.sh
```

This unpacks the zip into `servers/e2b-sandbox/` (src/, package.json, examples/, …) while keeping OmniMCP meta files (`README.md`, `SOURCE.md`).

## Layout after extract

```text
servers/e2b-sandbox/
├── src/
│   ├── app.ts                 # Express + MCP tool wiring
│   ├── server.ts              # HTTP entry
│   ├── index.ts               # stdio MCP entry
│   ├── sandbox-manager.ts
│   ├── computer-use-tools.ts
│   ├── code-tools.ts
│   ├── kaggle-tools.ts
│   ├── llm-tools.ts
│   ├── natural-language-tools.ts
│   ├── streaming/
│   └── types/
├── package.json               # name: @omnimcp/server-e2b-sandbox
├── tsconfig.json
├── examples/
└── README.md
```

## Build

```bash
cd servers/e2b-sandbox
npm install
npm run build
E2B_API_KEY=e2b_xxx npm start
```
