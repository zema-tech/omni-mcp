/**
 * Session store — durable session metadata for reliable create / use / close.
 * In-memory by default; optional JSON file path for process restarts.
 */

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import type { MCPServerConfig } from "./types.js";

export interface SessionRecord {
  sessionId: string;
  userId: string;
  apps: string[];
  /** Snapshot of server configs used at create time */
  servers: MCPServerConfig[];
  /** toolName → serverName for stable routing */
  routes: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  meta?: Record<string, unknown>;
}

export class SessionStore {
  private byId = new Map<string, SessionRecord>();
  private filePath?: string;

  constructor(opts?: { filePath?: string }) {
    this.filePath = opts?.filePath;
    if (this.filePath && existsSync(this.filePath)) {
      try {
        const raw = JSON.parse(readFileSync(this.filePath, "utf8")) as SessionRecord[];
        for (const r of raw) {
          if (!r.closedAt) this.byId.set(r.sessionId, r);
        }
      } catch {
        /* ignore corrupt store */
      }
    }
  }

  private persist() {
    if (!this.filePath) return;
    mkdirSync(dirname(this.filePath), { recursive: true });
    writeFileSync(
      this.filePath,
      JSON.stringify([...this.byId.values()], null, 2),
      "utf8",
    );
  }

  save(record: SessionRecord): void {
    this.byId.set(record.sessionId, record);
    this.persist();
  }

  get(sessionId: string): SessionRecord | undefined {
    return this.byId.get(sessionId);
  }

  list(userId?: string): SessionRecord[] {
    return [...this.byId.values()].filter(
      (r) => !r.closedAt && (!userId || r.userId === userId),
    );
  }

  updateRoutes(sessionId: string, routes: Record<string, string>): void {
    const r = this.byId.get(sessionId);
    if (!r) return;
    r.routes = { ...r.routes, ...routes };
    r.updatedAt = new Date().toISOString();
    this.persist();
  }

  markClosed(sessionId: string): void {
    const r = this.byId.get(sessionId);
    if (!r) return;
    r.closedAt = new Date().toISOString();
    r.updatedAt = r.closedAt;
    this.persist();
  }

  delete(sessionId: string): boolean {
    const ok = this.byId.delete(sessionId);
    if (ok) this.persist();
    return ok;
  }
}

export const defaultSessionStore = new SessionStore();
