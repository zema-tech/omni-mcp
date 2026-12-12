/** Shared types to avoid circular imports between modules. */

export interface MCPServerConfig {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  /**
   * "http" = Streamable HTTP, declared in the catalog for hosted remote
   * servers but not executable yet: connectServer refuses it explicitly
   * instead of silently speaking SSE to it.
   */
  transport?: "stdio" | "sse" | "websocket" | "http";
  /** Optional headers for remote SSE */
  headers?: Record<string, string>;
}
