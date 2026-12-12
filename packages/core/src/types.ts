/** Shared types to avoid circular imports between modules. */

import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";

export interface MCPServerConfig {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  /**
   * "http" = Streamable HTTP (hosted remote servers). Connecting requires
   * credentials: an OAuth provider with stored tokens, or an explicit
   * Authorization header. Without either, connectServer refuses instead of
   * probing the vendor endpoint unauthenticated.
   */
  transport?: "stdio" | "sse" | "websocket" | "http";
  /** Optional headers for remote servers. Never log these. */
  headers?: Record<string, string>;
  /** Explicitly public remote server (docs only): connect without auth. */
  noAuth?: boolean;
  /** OAuth provider (discovery, DCR, PKCE, refresh) for remote servers. */
  authProvider?: OAuthClientProvider;
  /** Connect timeout in ms (default 15s). */
  timeoutMs?: number;
}
