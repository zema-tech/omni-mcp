/**
 * Universal Connector — local/remote MCP registration with optional persistence.
 */

import type { MCPServerConfig } from "./types.js";
import {
  connectServer,
  type ConnectedServer,
  listLiveTools,
  type LiveTool,
} from "./transport.js";
import { defaultPath, readJsonFile, writeJsonFile } from "./persist.js";

export interface RegisteredConnector {
  id: string;
  config: MCPServerConfig;
  source: "local" | "remote" | "catalog";
  connected?: ConnectedServer;
  tools?: LiveTool[];
  lastError?: string;
  registeredAt: string;
}

export interface RegisterLocalInput {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
}

export interface RegisterRemoteInput {
  name: string;
  url: string;
  headers?: Record<string, string>;
  transport?: "sse" | "websocket";
}

interface StoredConnector {
  id: string;
  config: MCPServerConfig;
  source: RegisteredConnector["source"];
  registeredAt: string;
}

export class UniversalConnector {
  private registry = new Map<string, RegisteredConnector>();
  private filePath?: string;

  constructor(opts?: { filePath?: string | false }) {
    if (opts?.filePath === false) {
      this.filePath = undefined;
    } else {
      this.filePath =
        opts?.filePath ??
        process.env.OMNIMCP_CONNECTORS_PATH ??
        defaultPath("connectors.json");
      this.load();
    }
  }

  private load() {
    if (!this.filePath) return;
    const rows = readJsonFile<StoredConnector[]>(this.filePath, []);
    for (const r of rows) {
      this.registry.set(r.id, {
        id: r.id,
        config: r.config,
        source: r.source,
        registeredAt: r.registeredAt,
      });
    }
  }

  private persist() {
    if (!this.filePath) return;
    const rows: StoredConnector[] = [...this.registry.values()].map((c) => ({
      id: c.id,
      config: {
        name: c.config.name,
        command: c.config.command,
        args: c.config.args,
        url: c.config.url,
        transport: c.config.transport,
        // do not persist env secrets in plain connectors file
      },
      source: c.source,
      registeredAt: c.registeredAt,
    }));
    writeJsonFile(this.filePath, rows);
  }

  list(): RegisteredConnector[] {
    return [...this.registry.values()].map((c) => ({
      ...c,
      connected: c.connected
        ? ({ name: c.connected.name } as ConnectedServer)
        : undefined,
    }));
  }

  get(id: string): RegisteredConnector | undefined {
    return this.registry.get(id);
  }

  register(
    config: MCPServerConfig,
    source: RegisteredConnector["source"] = "local",
  ): RegisteredConnector {
    if (!config.name) throw new Error("Connector name is required");
    if (!config.command && !config.url) {
      throw new Error(`Connector "${config.name}" needs command or url`);
    }
    const entry: RegisteredConnector = {
      id: config.name,
      config: { ...config },
      source: config.url ? "remote" : source,
      registeredAt: new Date().toISOString(),
    };
    this.registry.set(config.name, entry);
    this.persist();
    return entry;
  }

  registerLocal(input: RegisterLocalInput): RegisteredConnector {
    return this.register(
      {
        name: input.name,
        command: input.command,
        args: input.args,
        env: input.env,
        transport: "stdio",
      },
      "local",
    );
  }

  registerRemote(input: RegisterRemoteInput): RegisteredConnector {
    return this.register(
      {
        name: input.name,
        url: input.url,
        headers: input.headers,
        transport: input.transport ?? "sse",
      },
      "remote",
    );
  }

  unregister(id: string): boolean {
    const c = this.registry.get(id);
    if (!c) return false;
    void c.connected?.close();
    this.registry.delete(id);
    this.persist();
    return true;
  }

  async connect(id: string): Promise<ConnectedServer> {
    const c = this.registry.get(id);
    if (!c) throw new Error(`Unknown connector "${id}"`);
    if (c.connected) return c.connected;
    try {
      const connected = await connectServer(c.config);
      c.connected = connected;
      c.lastError = undefined;
      c.tools = await listLiveTools([connected]);
      return connected;
    } catch (e) {
      c.lastError = e instanceof Error ? e.message : String(e);
      throw e;
    }
  }

  async connectAll(): Promise<{
    connected: ConnectedServer[];
    errors: { name: string; error: string }[];
  }> {
    const connected: ConnectedServer[] = [];
    const errors: { name: string; error: string }[] = [];
    for (const id of this.registry.keys()) {
      try {
        connected.push(await this.connect(id));
      } catch (e) {
        errors.push({
          name: id,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }
    return { connected, errors };
  }

  async disconnect(id: string): Promise<void> {
    const c = this.registry.get(id);
    if (!c?.connected) return;
    await c.connected.close();
    c.connected = undefined;
  }

  async disconnectAll(): Promise<void> {
    await Promise.allSettled(
      [...this.registry.keys()].map((id) => this.disconnect(id)),
    );
  }

  configs(): MCPServerConfig[] {
    return [...this.registry.values()].map((c) => ({ ...c.config }));
  }

  liveServers(): ConnectedServer[] {
    return [...this.registry.values()]
      .map((c) => c.connected)
      .filter((c): c is ConnectedServer => !!c);
  }
}

export const defaultConnector = new UniversalConnector();
