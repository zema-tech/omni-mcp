/** OAuth CSRF state + pending flows (persisted). */

import { randomBytes, createHash } from "node:crypto";
import { defaultPath, readJsonFile, writeJsonFile } from "./persist.js";

export interface OAuthPending {
  state: string;
  provider: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  codeVerifier?: string;
}

export class OAuthStateStore {
  private byState = new Map<string, OAuthPending>();
  private filePath?: string;

  constructor(opts?: { filePath?: string | false }) {
    if (opts?.filePath === false) {
      this.filePath = undefined;
    } else {
      this.filePath =
        opts?.filePath ??
        process.env.OMNIMCP_OAUTH_STATE_PATH ??
        defaultPath("oauth-state.json");
      this.load();
    }
  }

  private load() {
    if (!this.filePath) return;
    const rows = readJsonFile<OAuthPending[]>(this.filePath, []);
    const now = Date.now();
    for (const r of rows) {
      if (new Date(r.expiresAt).getTime() > now) this.byState.set(r.state, r);
    }
  }

  private persist() {
    if (!this.filePath) return;
    writeJsonFile(this.filePath, [...this.byState.values()]);
  }

  create(input: {
    provider: string;
    userId: string;
    ttlMs?: number;
    codeVerifier?: string;
  }): OAuthPending {
    const state = createHash("sha256")
      .update(randomBytes(32))
      .digest("hex")
      .slice(0, 32);
    const now = Date.now();
    const pending: OAuthPending = {
      state,
      provider: input.provider,
      userId: input.userId,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + (input.ttlMs ?? 600_000)).toISOString(),
      codeVerifier: input.codeVerifier,
    };
    this.byState.set(state, pending);
    this.persist();
    return pending;
  }

  /** Consume state (one-time) */
  take(state: string): OAuthPending | null {
    const p = this.byState.get(state);
    if (!p) return null;
    this.byState.delete(state);
    this.persist();
    if (new Date(p.expiresAt).getTime() < Date.now()) return null;
    return p;
  }

  peek(state: string): OAuthPending | null {
    const p = this.byState.get(state);
    if (!p) return null;
    if (new Date(p.expiresAt).getTime() < Date.now()) return null;
    return p;
  }
}
