/**
 * Tool router — deterministic mapping from tool name → MCP server.
 * Supports plain names and namespaced `server__tool` to avoid collisions.
 */

import type { LiveTool } from "./transport.js";

export interface RouteEntry {
  toolName: string;
  serverName: string;
  /** Fully qualified name exposed to agents when namespacing is on */
  qualifiedName: string;
}

export class ToolRouter {
  /** qualified or plain → server */
  private map = new Map<string, string>();
  private entries: RouteEntry[] = [];

  clear(): void {
    this.map.clear();
    this.entries = [];
  }

  /**
   * Build routes from live tools.
   * If the same tool name appears on two servers, both get namespaced keys;
   * the bare name points to the first server (stable order).
   */
  rebuild(tools: LiveTool[]): RouteEntry[] {
    this.clear();
    const byName = new Map<string, LiveTool[]>();
    for (const t of tools) {
      const list = byName.get(t.name) ?? [];
      list.push(t);
      byName.set(t.name, list);
    }

    for (const [name, list] of byName) {
      for (let i = 0; i < list.length; i++) {
        const t = list[i];
        const qualified = `${t.serverName}__${t.name}`;
        const entry: RouteEntry = {
          toolName: t.name,
          serverName: t.serverName,
          qualifiedName: qualified,
        };
        this.entries.push(entry);
        this.map.set(qualified, t.serverName);
        // bare name → first server only
        if (i === 0) this.map.set(name, t.serverName);
      }
    }
    return [...this.entries];
  }

  resolve(toolName: string): string | undefined {
    // explicit server__tool
    if (toolName.includes("__")) {
      const server = this.map.get(toolName);
      if (server) return server;
      const prefix = toolName.split("__")[0];
      return prefix;
    }
    return this.map.get(toolName);
  }

  toRecord(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [k, v] of this.map) out[k] = v;
    return out;
  }

  loadRecord(routes: Record<string, string>): void {
    this.map.clear();
    for (const [k, v] of Object.entries(routes)) this.map.set(k, v);
  }

  list(): RouteEntry[] {
    return [...this.entries];
  }
}
