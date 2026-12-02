/** Shared types to avoid circular imports between modules. */

export interface MCPServerConfig {
  name: string;
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  url?: string;
  transport?: "stdio" | "sse" | "websocket";
  /** Optional headers for remote SSE */
  headers?: Record<string, string>;
}
