# Security model

## Credential isolation

- Accounts are **scoped by `userId`** — user A never resolves user B secrets.
- On `create()`, each MCP server receives **only its provider’s secrets** via `isolateServerEnv` (no global merge of all linked tokens into every process).
- Session snapshots on disk **omit `env`**.
- Connector persistence **omits env**.
- Gateway responses run through `redactSecrets`.

## Approvals

- Catalog policy `always` cannot be weakened to `never` by session override (`enforceApprovalPolicy`).
- Gateway `tools/call` respects approval queue when configured; without a queue, risky/always tools **fail closed**.

## Gateway

- Set `apiKey` / `OMNIMCP_GATEWAY_KEY` or `requireAuth: true`.
- Optional `allowedTools` allowlist.
- MCP JSON-RPC at `POST /mcp` (`initialize`, `tools/list`, `tools/call`).

## Vault

- `OMNIMCP_VAULT_KEY` enables AES-256-GCM at rest under `~/.omnimcp/vault.json`.
- Data dir: `OMNIMCP_DATA_DIR` (default `~/.omnimcp`).

## OAuth

- `beginOAuth(provider, userId)` stores CSRF **state** bound to user.
- `completeOAuth({ state, code })` one-time consumes state.
- `refreshAccessToken` / `revokeAccount` supported (Google revoke URL in preset).
