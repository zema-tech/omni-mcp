/**
 * Security helpers — per-server credential isolation, approval enforcement.
 */

import type { MCPServerConfig } from "./types.js";
import type { AppDefinition } from "./catalog.js";
import type { AccountStore } from "./accounts.js";
import type { ApprovalPolicy } from "./approvals.js";
import { policyForTool, type ToolDescriptor } from "./catalog.js";

/**
 * Build server configs with secrets isolated per server.
 * Global session env is limited to non-secret keys (allowlist) or empty.
 */
export function isolateServerEnv(input: {
  userId: string;
  apps: AppDefinition[];
  baseServers: MCPServerConfig[];
  accounts: AccountStore;
  accountIds?: Record<string, string>;
  /** Explicit non-secret env (PATH, NODE_ENV, …) — never merge all account secrets here */
  safeEnv?: Record<string, string>;
}): MCPServerConfig[] {
  const providerSecrets = new Map<string, Record<string, string>>();

  for (const app of input.apps) {
    for (const req of app.accountRequirements ?? []) {
      if (providerSecrets.has(req.provider)) continue;
      try {
        const secrets = input.accounts.envForProvider(
          input.userId,
          req.provider,
          input.accountIds?.[req.provider],
        );
        providerSecrets.set(req.provider, secrets);
      } catch {
        providerSecrets.set(req.provider, {});
      }
    }
  }

  return input.baseServers.map((s) => {
    const app = input.apps.find((a) => a.id === s.name || a.server?.name === s.name);
    const serverEnv: Record<string, string> = {
      ...(input.safeEnv ?? {}),
      ...(s.env ?? {}),
    };

    // Inject ONLY this app's provider secrets
    for (const req of app?.accountRequirements ?? []) {
      const secrets = providerSecrets.get(req.provider) ?? {};
      for (const key of req.envKeys) {
        if (secrets[key] !== undefined) serverEnv[key] = secrets[key];
      }
      // also pass through any other keys from that provider account (same provider only)
      for (const [k, v] of Object.entries(secrets)) {
        if (serverEnv[k] === undefined) serverEnv[k] = v;
      }
    }

    return { ...s, env: serverEnv };
  });
}

/**
 * Effective approval policy: session override can only TIGHTEN, never loosen
 * a catalog `always` policy. `risky` tools cannot become `never` via session.
 */
export function enforceApprovalPolicy(
  catalogPolicy: ApprovalPolicy,
  sessionOverride?: ApprovalPolicy,
): ApprovalPolicy {
  if (!sessionOverride) return catalogPolicy;
  const rank = { never: 0, risky: 1, always: 2 } as const;
  return rank[sessionOverride] >= rank[catalogPolicy]
    ? sessionOverride
    : catalogPolicy;
}

export function effectiveToolPolicy(
  tool: ToolDescriptor | undefined,
  app: AppDefinition | undefined,
  sessionOverride?: ApprovalPolicy,
): ApprovalPolicy {
  return enforceApprovalPolicy(policyForTool(tool, app), sessionOverride);
}

/** Strip secret-looking keys from objects returned to agents */
// Match secret-bearing key names without eating lookalikes such as
// "authorizationUrl" (a public redirect URL the UI must receive).
const SECRET_KEY =
  /(token|secret|password|credential)$/i;
const SECRET_KEY_EXACT = /^(authorization|api[_-]?key|private[_-]?key)$/i;

export function redactSecrets<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) {
    return value.map((v) => redactSecrets(v)) as T;
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] =
        SECRET_KEY.test(k) || SECRET_KEY_EXACT.test(k)
          ? "[REDACTED]"
          : redactSecrets(v);
    }
    return out as T;
  }
  return value;
}
