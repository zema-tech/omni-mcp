# Source of truth — termux

Full Go sources come from the zip at the repo root:

- `termux-mcp-main.zip` (uploaded from https://github.com/zema-tech/termux-mcp)

## Extract into this folder

From the **omni-mcp root**:

```bash
bash scripts/extract-toolkits.sh
```

This unpacks the zip into `servers/termux/` (cmd/, internal/, scripts/, docs/, …) while keeping OmniMCP meta files.

## Layout after extract

```text
servers/termux/
├── cmd/termux-mcp/
├── internal/
│   ├── tools/   (device, ui, files, shell, media, …)
│   ├── server/ auth/ config/ audit/ tasks/ tunnel/
│   └── …
├── scripts/install.sh
├── config.example.yaml
├── go.mod
├── docs/
└── README.md
```

## Build (on Termux / Android)

```bash
cd servers/termux
go mod download
GOOS=android go build -o termux-mcp ./cmd/termux-mcp
./termux-mcp serve stdio
```

See upstream README for installer, security tiers and remote tunnel setup.
