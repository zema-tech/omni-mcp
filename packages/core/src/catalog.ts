/**
 * Built-in catalog of OmniMCP apps and how to launch their MCP servers.
 */

import type { MCPServerConfig } from "./index.js";
import type { AccountRequirement } from "./accounts.js";
import type { ApprovalPolicy } from "./approvals.js";

export type AppStatus = "integrated" | "planned" | "available";

export interface AppDefinition {
  id: string;
  name: string;
  category: string;
  status: AppStatus;
  description: string;
  language?: string;
  omniMcpServer?: string;
  server?: MCPServerConfig;
  tools?: ToolDescriptor[];
  /** Credentials this app needs (Executor-style account slots) */
  accountRequirements?: AccountRequirement[];
  /** Default approval policy for tools without an explicit one */
  defaultApproval?: ApprovalPolicy;
}

export interface ToolDescriptor {
  name: string;
  description: string;
  appId: string;
  inputSchema?: Record<string, unknown>;
  /** Override app defaultApproval for this tool */
  approval?: ApprovalPolicy;
}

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
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "e2b",
        provider: "e2b",
        authMethod: "api_key",
        envKeys: ["E2B_API_KEY"],
        description: "E2B API key from https://e2b.dev",
      },
    ],
    server: {
      name: "e2b-sandbox",
      command: "node",
      args: ["servers/e2b-sandbox/dist/server.js"],
      transport: "stdio",
      env: {},
    },
    tools: [
      {
        name: "create_sandbox",
        appId: "e2b-sandbox",
        description: "Create a new E2B desktop sandbox instance",
        approval: "never",
      },
      {
        name: "execute_computer_action",
        appId: "e2b-sandbox",
        description: "Click, type, scroll, drag, or screenshot on a sandbox",
        approval: "risky",
      },
      {
        name: "get_stream_url",
        appId: "e2b-sandbox",
        description: "Get the VNC stream URL for a sandbox",
        approval: "never",
      },
      {
        name: "get_screenshot",
        appId: "e2b-sandbox",
        description: "Take a screenshot of the sandbox desktop",
        approval: "never",
      },
      {
        name: "cleanup_sandbox",
        appId: "e2b-sandbox",
        description: "Destroy a sandbox instance",
        approval: "always",
      },
      {
        name: "list_sandboxes",
        appId: "e2b-sandbox",
        description: "List active sandbox instances",
        approval: "never",
      },
      {
        name: "create_code_sandbox",
        appId: "e2b-sandbox",
        description: "Create an E2B code interpreter sandbox",
        approval: "never",
      },
      {
        name: "run_code",
        appId: "e2b-sandbox",
        description: "Run Python/JS/bash in a code sandbox",
        approval: "risky",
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
    defaultApproval: "risky",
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
        approval: "always",
      },
      {
        name: "battery_status",
        appId: "termux",
        description: "Battery and charging state",
        approval: "never",
      },
      {
        name: "screenshot",
        appId: "termux",
        description: "Capture device screen",
        approval: "risky",
      },
      {
        name: "ui_dump",
        appId: "termux",
        description: "Dump accessibility hierarchy",
        approval: "risky",
      },
      {
        name: "tap",
        appId: "termux",
        description: "Tap at coordinates",
        approval: "always",
      },
      {
        name: "click_by_text",
        appId: "termux",
        description: "Find UI node by text and tap",
        approval: "always",
      },
      {
        name: "shell",
        appId: "termux",
        description: "Run a shell command (allowlist controlled)",
        approval: "always",
      },
      {
        name: "list_files",
        appId: "termux",
        description: "List files under a sandbox root",
        approval: "risky",
      },
      {
        name: "read_file",
        appId: "termux",
        description: "Read a file from the device sandbox",
        approval: "risky",
      },
    ],
  },

  filesystem: {
    id: "filesystem",
    name: "Filesystem",
    category: "system",
    status: "available",
    description: "Read and write local files",
    defaultApproval: "risky",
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
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "github",
        provider: "github",
        authMethod: "api_key",
        envKeys: ["GITHUB_TOKEN", "GH_TOKEN"],
        description: "GitHub personal access token",
      },
    ],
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

export function policyForTool(
  tool: ToolDescriptor | undefined,
  app: AppDefinition | undefined,
): ApprovalPolicy {
  return tool?.approval ?? app?.defaultApproval ?? "risky";
}
