/**
 * Built-in catalog of OmniMCP apps and how to launch their MCP servers.
 * Mirrors registry/apps.json for runtime resolution without requiring fs at runtime.
 */

import type { MCPServerConfig } from "./index.js";

export type AppStatus = "integrated" | "planned" | "available";

export interface AppDefinition {
  id: string;
  name: string;
  category: string;
  status: AppStatus;
  description: string;
  language?: string;
  /** Relative path under monorepo (for docs / local dev) */
  omniMcpServer?: string;
  /** How to attach this app as an MCP server */
  server?: MCPServerConfig;
  /** High-level tools exposed by this toolkit (for progressive loading) */
  tools?: ToolDescriptor[];
}

export interface ToolDescriptor {
  name: string;
  description: string;
  /** Owning app id */
  appId: string;
  inputSchema?: Record<string, unknown>;
}

/** Catalog used by OmniMCP.create({ apps: [...] }) */
export const APP_CATALOG: Record<string, AppDefinition> = {
  "e2b-sandbox": {
    id: "e2b-sandbox",
    name: "E2B Sandbox",
    category: "system",
    status: "integrated",
    language: "typescript",
    omniMcpServer: "servers/e2b-sandbox",
    description:
      "Secure cloud desktop + code interpreter sandboxes (computer-use, VNC, Kaggle tools)",
    server: {
      name: "e2b-sandbox",
      command: "node",
      args: ["servers/e2b-sandbox/dist/server.js"],
      transport: "stdio",
      env: {
        // E2B_API_KEY must be provided by the host process / session
      },
    },
    tools: [
      {
        name: "create_sandbox",
        appId: "e2b-sandbox",
        description: "Create a new E2B desktop sandbox instance",
      },
      {
        name: "execute_computer_action",
        appId: "e2b-sandbox",
        description: "Click, type, scroll, drag, or screenshot on a sandbox",
      },
      {
        name: "get_stream_url",
        appId: "e2b-sandbox",
        description: "Get the VNC stream URL for a sandbox",
      },
      {
        name: "get_screenshot",
        appId: "e2b-sandbox",
        description: "Take a screenshot of the sandbox desktop",
      },
      {
        name: "cleanup_sandbox",
        appId: "e2b-sandbox",
        description: "Destroy a sandbox instance",
      },
      {
        name: "list_sandboxes",
        appId: "e2b-sandbox",
        description: "List active sandbox instances",
      },
      {
        name: "create_code_sandbox",
        appId: "e2b-sandbox",
        description: "Create an E2B code interpreter sandbox",
      },
      {
        name: "run_code",
        appId: "e2b-sandbox",
        description: "Run Python/JS/bash in a code sandbox",
      },
    ],
  },

  termux: {
    id: "termux",
    name: "Termux (Android)",
    category: "system",
    status: "integrated",
    language: "go",
    omniMcpServer: "servers/termux",
    description:
      "Android/Termux device bridge: device info, UI automation, files, shell, location, SMS, media, tunnels",
    // Prefer remote HTTP/SSE when the device is on LAN or tunneled;
    // stdio only works when the agent runs on the same Termux host.
    server: {
      name: "termux",
      command: "termux-mcp",
      args: ["serve", "stdio"],
      transport: "stdio",
    },
    tools: [
      {
        name: "get_location",
        appId: "termux",
        description: "Device location via termux-location",
      },
      {
        name: "battery_status",
        appId: "termux",
        description: "Battery and charging state",
      },
      {
        name: "screenshot",
        appId: "termux",
        description: "Capture device screen",
      },
      {
        name: "ui_dump",
        appId: "termux",
        description: "Dump accessibility hierarchy",
      },
      {
        name: "tap",
        appId: "termux",
        description: "Tap at coordinates",
      },
      {
        name: "click_by_text",
        appId: "termux",
        description: "Find UI node by text and tap",
      },
      {
        name: "shell",
        appId: "termux",
        description: "Run a shell command (allowlist controlled)",
      },
      {
        name: "list_files",
        appId: "termux",
        description: "List files under a sandbox root",
      },
      {
        name: "read_file",
        appId: "termux",
        description: "Read a file from the device sandbox",
      },
    ],
  },

  filesystem: {
    id: "filesystem",
    name: "Filesystem",
    category: "system",
    status: "available",
    description: "Read and write local files",
    server: {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem"],
      transport: "stdio",
    },
  },

  github: {
    id: "github",
    name: "GitHub",
    category: "development",
    status: "available",
    description: "Repositories, issues, pull requests and more",
  },
};

export function resolveApps(appIds: string[]): {
  apps: AppDefinition[];
  servers: MCPServerConfig[];
  tools: ToolDescriptor[];
  unknown: string[];
} {
  const apps: AppDefinition[] = [];
  const servers: MCPServerConfig[] = [];
  const tools: ToolDescriptor[] = [];
  const unknown: string[] = [];

  for (const id of appIds) {
    const def = APP_CATALOG[id];
    if (!def) {
      unknown.push(id);
      continue;
    }
    apps.push(def);
    if (def.server) servers.push({ ...def.server });
    if (def.tools) tools.push(...def.tools);
  }

  return { apps, servers, tools, unknown };
}
