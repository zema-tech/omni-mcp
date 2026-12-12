/**
 * Built-in catalog of OmniMCP apps and how to launch their MCP servers.
 *
 * User flow (Composio-style):
 *   1. Pick an integration from APP_CATALOG / listApps()
 *   2. linkAccount({ provider, secrets })
 *   3. create(userId, { apps: ["github", "gmail", ...] })
 *   4. tools() / execute()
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
  /** npm package used when launching via npx (official / community MCP) */
  officialPackage?: string;
  server?: MCPServerConfig;
  tools?: ToolDescriptor[];
  accountRequirements?: AccountRequirement[];
  defaultApproval?: ApprovalPolicy;
}

export interface ToolDescriptor {
  name: string;
  description: string;
  appId: string;
  inputSchema?: Record<string, unknown>;
  approval?: ApprovalPolicy;
}

function tool(
  appId: string,
  name: string,
  description: string,
  approval: ApprovalPolicy = "risky",
): ToolDescriptor {
  return { name, description, appId, approval };
}

export const APP_CATALOG: Record<string, AppDefinition> = {
  // ─── Own servers ───────────────────────────────────────────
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
      tool("e2b-sandbox", "create_sandbox", "Create a new E2B desktop sandbox", "never"),
      tool("e2b-sandbox", "execute_computer_action", "Click, type, scroll, drag, screenshot", "risky"),
      tool("e2b-sandbox", "get_stream_url", "Get VNC stream URL", "never"),
      tool("e2b-sandbox", "get_screenshot", "Screenshot sandbox desktop", "never"),
      tool("e2b-sandbox", "cleanup_sandbox", "Destroy a sandbox", "always"),
      tool("e2b-sandbox", "list_sandboxes", "List active sandboxes", "never"),
      tool("e2b-sandbox", "create_code_sandbox", "Create code interpreter sandbox", "never"),
      tool("e2b-sandbox", "run_code", "Run Python/JS/bash in sandbox", "risky"),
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
      tool("termux", "get_location", "Device location", "always"),
      tool("termux", "battery_status", "Battery state", "never"),
      tool("termux", "screenshot", "Capture screen", "risky"),
      tool("termux", "ui_dump", "Accessibility hierarchy", "risky"),
      tool("termux", "tap", "Tap coordinates", "always"),
      tool("termux", "click_by_text", "Tap UI node by text", "always"),
      tool("termux", "shell", "Shell command", "always"),
      tool("termux", "list_files", "List sandbox files", "risky"),
      tool("termux", "read_file", "Read sandbox file", "risky"),
    ],
  },

  filesystem: {
    id: "filesystem",
    name: "Filesystem",
    category: "system",
    status: "available",
    description: "Read and write local files",
    officialPackage: "@modelcontextprotocol/server-filesystem",
    defaultApproval: "risky",
    server: {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem", process.cwd?.() ?? "."],
      transport: "stdio",
    },
    tools: [
      tool("filesystem", "read_file", "Read a file", "risky"),
      tool("filesystem", "write_file", "Write a file", "always"),
      tool("filesystem", "list_directory", "List directory", "never"),
      tool("filesystem", "search_files", "Search files by pattern", "never"),
    ],
  },

  // ─── SaaS integrations (select → credentials → tools) ──────

  github: {
    id: "github",
    name: "GitHub",
    category: "development",
    status: "available",
    description: "Repositories, issues, pull requests, code search, and more",
    officialPackage: "@modelcontextprotocol/server-github",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "github",
        provider: "github",
        authMethod: "api_key",
        envKeys: ["GITHUB_PERSONAL_ACCESS_TOKEN", "GITHUB_TOKEN"],
        description: "GitHub personal access token (repo, read:org scopes as needed)",
      },
    ],
    server: {
      name: "github",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github@2025.4.8"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("github", "create_or_update_file", "Create or update a file in a repo", "always"),
      tool("github", "search_repositories", "Search public/private repositories", "never"),
      tool("github", "create_repository", "Create a new repository", "always"),
      tool("github", "get_file_contents", "Get file or directory contents", "never"),
      tool("github", "push_files", "Push multiple files in one commit", "always"),
      tool("github", "create_issue", "Open an issue", "risky"),
      tool("github", "create_pull_request", "Open a pull request", "always"),
      tool("github", "list_commits", "List commits on a branch", "never"),
      tool("github", "search_code", "Search code across GitHub", "never"),
    ],
  },

  discord: {
    id: "discord",
    name: "Discord",
    category: "communication",
    status: "available",
    description: "Send messages, manage channels, list guilds (bot token)",
    officialPackage: "discord-mcp", // community; override via servers config if needed
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "discord",
        provider: "discord",
        authMethod: "api_key",
        envKeys: ["DISCORD_TOKEN", "DISCORD_BOT_TOKEN"],
        description: "Discord bot token from the Developer Portal",
      },
    ],
    server: {
      name: "discord",
      command: "npx",
      args: ["-y", "discord-mcp@2.4.0"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("discord", "send_message", "Send a message to a channel", "always"),
      tool("discord", "read_messages", "Read recent channel messages", "risky"),
      tool("discord", "list_channels", "List channels in a guild", "never"),
      tool("discord", "list_guilds", "List guilds the bot is in", "never"),
      tool("discord", "add_reaction", "Add a reaction to a message", "risky"),
    ],
  },

  gmail: {
    id: "gmail",
    name: "Gmail",
    category: "email",
    status: "available",
    description: "Read, send, search and manage Gmail messages",
    officialPackage: "@gongrzhe/server-gmail-autoauth-mcp",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "gmail",
        provider: "google",
        authMethod: "oauth",
        envKeys: [
          "GOOGLE_CLIENT_ID",
          "GOOGLE_CLIENT_SECRET",
          "GOOGLE_REFRESH_TOKEN",
        ],
        description: "Google OAuth client + refresh token with Gmail scopes",
      },
    ],
    server: {
      name: "gmail",
      command: "npx",
      args: ["-y", "@gongrzhe/server-gmail-autoauth-mcp"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("gmail", "send_email", "Send an email", "always"),
      tool("gmail", "read_email", "Read a message by id", "risky"),
      tool("gmail", "search_emails", "Search inbox with Gmail query", "never"),
      tool("gmail", "list_emails", "List recent emails", "never"),
      tool("gmail", "modify_email", "Archive, label, or mark read/unread", "risky"),
      tool("gmail", "delete_email", "Move message to trash", "always"),
    ],
  },

  notion: {
    id: "notion",
    name: "Notion",
    category: "productivity",
    status: "available",
    description: "Pages, databases, blocks and search",
    officialPackage: "@notionhq/notion-mcp-server",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "notion",
        provider: "notion",
        authMethod: "api_key",
        envKeys: ["NOTION_TOKEN", "NOTION_API_KEY"],
        description: "Notion internal integration token",
      },
    ],
    server: {
      name: "notion",
      command: "npx",
      args: ["-y", "@notionhq/notion-mcp-server"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("notion", "search", "Search pages and databases", "never"),
      tool("notion", "fetch", "Fetch a page or database by id", "never"),
      tool("notion", "create-pages", "Create pages", "always"),
      tool("notion", "update-page", "Update page properties or content", "risky"),
      tool("notion", "create-database", "Create a database", "always"),
      tool("notion", "query-database", "Query a database", "never"),
    ],
  },

  slack: {
    id: "slack",
    name: "Slack",
    category: "communication",
    status: "available",
    description: "Send messages, manage channels, search conversations",
    officialPackage: "@modelcontextprotocol/server-slack",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "slack",
        provider: "slack",
        authMethod: "api_key",
        envKeys: ["SLACK_BOT_TOKEN", "SLACK_TEAM_ID"],
        description: "Slack Bot User OAuth Token (xoxb-) and optional team id",
      },
    ],
    server: {
      name: "slack",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-slack"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("slack", "slack_post_message", "Post a message to a channel", "always"),
      tool("slack", "slack_reply_to_thread", "Reply in a thread", "risky"),
      tool("slack", "slack_list_channels", "List channels", "never"),
      tool("slack", "slack_get_channel_history", "Channel message history", "risky"),
      tool("slack", "slack_get_thread_replies", "Thread replies", "never"),
      tool("slack", "slack_add_reaction", "Add emoji reaction", "risky"),
      tool("slack", "slack_get_users", "List workspace users", "never"),
    ],
  },

  "google-drive": {
    id: "google-drive",
    name: "Google Drive",
    category: "storage",
    status: "available",
    description: "List, search, read and manage Google Drive files",
    officialPackage: "@modelcontextprotocol/server-gdrive",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "google-drive",
        provider: "google",
        authMethod: "oauth",
        envKeys: [
          "GOOGLE_CLIENT_ID",
          "GOOGLE_CLIENT_SECRET",
          "GOOGLE_REFRESH_TOKEN",
        ],
        description: "Google OAuth client + refresh token with Drive scopes",
      },
    ],
    server: {
      name: "google-drive",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-gdrive"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("google-drive", "search", "Search Drive files", "never"),
      tool("google-drive", "list_files", "List files in a folder", "never"),
      tool("google-drive", "get_file", "Get file metadata or content", "risky"),
      tool("google-drive", "create_file", "Create a file", "always"),
      tool("google-drive", "update_file", "Update file content or metadata", "always"),
      tool("google-drive", "delete_file", "Delete or trash a file", "always"),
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
    if (def.server) servers.push({ ...def.server, env: { ...def.server.env } });
    if (def.tools) tools.push(...def.tools);
  }

  return { apps, servers, tools, unknown };
}

export function policyForTool(
  toolDesc: ToolDescriptor | undefined,
  app: AppDefinition | undefined,
): ApprovalPolicy {
  return toolDesc?.approval ?? app?.defaultApproval ?? "risky";
}

/** Integrations the user can select and configure with credentials */
export function listIntegrations(): AppDefinition[] {
  return Object.values(APP_CATALOG).filter(
    (a) =>
      a.status === "available" ||
      a.status === "integrated" ||
      (a.accountRequirements?.length ?? 0) > 0,
  );
}

/** What credentials an integration needs before tools work */
export function integrationSetup(appId: string): {
  app: AppDefinition;
  requirements: AccountRequirement[];
  tools: ToolDescriptor[];
} | null {
  const app = APP_CATALOG[appId];
  if (!app) return null;
  return {
    app,
    requirements: app.accountRequirements ?? [],
    tools: app.tools ?? [],
  };
}
