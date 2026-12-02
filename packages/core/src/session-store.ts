/** Session store — durable metadata under ~/.omnimcp by default. */

import type { MCPServerConfig } from "./types.js";
import { defaultPath, readJsonFile, writeJsonFile } from "./persist.js";

export interface SessionRecord {
  sessionId: string;
  userId: string;
  apps: string[];
  servers: MCPServerConfig[];
  routes: Record<string, string>;
  createdAt: string;
  updatedAt: string;
  closedAt?: string;
  meta?: Record<string, unknown>;
}

export class SessionStore {
  private byId = new Map<string, SessionRecord>();
  private filePath?: string;

  constructor(opts?: { filePath?: string | false }) {
    if (opts?.filePath === false) {
      this.filePath = undefined;
    } else {
      this.filePath =
        typeof opts?.filePath === "string"
          ? opts.filePath
          : process.env.OMNIMCP_SESSIONS_PATH ?? defaultPath("sessions.json");
      const rows = readJsonFile<SessionRecord[]>(this.filePath, []);
      for (const r of rows) {
        if (!r.closedAt) this.byId.set(r.sessionId, r);
      }
    }
  }

  private persist() {
    if (!this.filePath) return;
    writeJsonFile(this.filePath, [...this.byId.values()]);
  }

  save(record: SessionRecord): void {
    // never persist env secrets in session snapshot
    const servers = record.servers.map(({ env: _e, ...rest }) => rest);
    this.byId.set(record.sessionId, { ...record, servers });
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
