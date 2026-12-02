/**
 * Integration Hub — catalog discovery, search, and setup status.
 * Roadmap item 4.
 */

import {
  APP_CATALOG,
  listIntegrations,
  integrationSetup,
  type AppDefinition,
  type ToolDescriptor,
} from "./catalog.js";
import type { AccountStore } from "./accounts.js";

export interface HubApp extends AppDefinition {
  toolCount: number;
  requiresAuth: boolean;
  /** Whether the user has at least one linked account for required providers */
  linked?: boolean;
  missingProviders?: string[];
}

export interface HubSearchOptions {
  query?: string;
  category?: string;
  status?: AppDefinition["status"];
  userId?: string;
  accounts?: AccountStore;
}

export class IntegrationHub {
  list(opts: HubSearchOptions = {}): HubApp[] {
    let apps = listIntegrations();

    if (opts.category) {
      const c = opts.category.toLowerCase();
      apps = apps.filter((a) => a.category.toLowerCase() === c);
    }
    if (opts.status) {
      apps = apps.filter((a) => a.status === opts.status);
    }
    if (opts.query) {
      const q = opts.query.toLowerCase();
      apps = apps.filter(
        (a) =>
          a.id.includes(q) ||
          a.name.toLowerCase().includes(q) ||
          a.description.toLowerCase().includes(q) ||
          a.category.toLowerCase().includes(q) ||
          (a.tools ?? []).some(
            (t) =>
              t.name.includes(q) || t.description.toLowerCase().includes(q),
          ),
      );
    }

    return apps.map((a) => this.enrich(a, opts.userId, opts.accounts));
  }

  get(appId: string, userId?: string, accounts?: AccountStore): HubApp | null {
    const a = APP_CATALOG[appId];
    if (!a) return null;
    return this.enrich(a, userId, accounts);
  }

  categories(): string[] {
    return [...new Set(Object.values(APP_CATALOG).map((a) => a.category))].sort();
  }

  setup(appId: string) {
    return integrationSetup(appId);
  }

  tools(appId: string): ToolDescriptor[] {
    return APP_CATALOG[appId]?.tools ?? [];
  }

  private enrich(
    a: AppDefinition,
    userId?: string,
    accounts?: AccountStore,
  ): HubApp {
    const reqs = a.accountRequirements ?? [];
    const requiresAuth = reqs.length > 0;
    let linked = !requiresAuth;
    const missingProviders: string[] = [];

    if (requiresAuth && userId && accounts) {
      for (const r of reqs) {
        if (r.optional) continue;
        const has = accounts.list(userId, r.provider).length > 0;
        if (!has) {
          linked = false;
          missingProviders.push(r.provider);
        }
      }
      if (missingProviders.length === 0) linked = true;
    } else if (requiresAuth) {
      linked = false;
      missingProviders.push(...reqs.filter((r) => !r.optional).map((r) => r.provider));
    }

    return {
      ...a,
      toolCount: a.tools?.length ?? 0,
      requiresAuth,
      linked,
      missingProviders: missingProviders.length ? missingProviders : undefined,
    };
  }
}

export const defaultHub = new IntegrationHub();
