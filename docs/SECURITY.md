# Security model

## Credential isolation

- Accounts are **scoped by `userId`** — user A never resolves user B secrets.
- On `create()`, each MCP server receives **only its provider’s secrets** via `isolateServerEnv` (no global merge of all linked tokens into every process).
- Session snapshots on disk **omit `env`**.
- Connector persistence **omits env**.
- Gateway responses run through `redactSecrets`.

## Approvals

- Catalog policy `always` cannot be weakened to `never` by session override (`enforceApprovalPolicy`).
- Gateway applies catalog policy per tool (`always` gates even with a harmless name) and can only tighten it; without an approval queue or userId, gated tools **fail closed**. Pending approvals: `GET /approvals`, decide via `POST /approvals/:id/decide`.

## Gateway

- Auth is required by default: set `apiKey` / `OMNIMCP_GATEWAY_KEY`, or a random key is generated (read it from `gateway.apiKey` in the embedding process). `requireAuth: false` is an explicit opt-out. CORS reflects only the local UI origin; bodies are capped at 1 MiB; API requests are rate-limited per IP; key comparison is timing-safe.
- Optional `allowedTools` allowlist.
- MCP JSON-RPC at `POST /mcp` (`initialize`, `tools/list`, `tools/call`).

## Vault

- Account secrets are always AES-256-GCM encrypted in `~/.omnimcp/accounts.json` (single source, no plaintext, no duplicate vault copy). Key: `OMNIMCP_VAULT_KEY` when set, else a generated local `vault.key` (0600) — that protects single files, not a reader of the whole data dir. Legacy plaintext files migrate in place on load; wrong key fails closed. Stdio subprocesses get only their declared env plus a non-secret allowlist, never the host environment.
- Data dir: `OMNIMCP_DATA_DIR` (default `~/.omnimcp`).

## OAuth

- `beginOAuth(provider, userId)` stores CSRF **state** bound to user.
- `completeOAuth({ state, code })` one-time consumes state.
- `refreshAccessToken` / `revokeAccount` supported (Google revoke URL in preset).
