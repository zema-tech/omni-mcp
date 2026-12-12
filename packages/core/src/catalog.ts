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

/**
 * Where the MCP server runs. "remote" entries are hosted by the vendor and
 * reached over Streamable HTTP + OAuth from the catalog connect flow.
 * They are never described as self-hosted, and none is claimed live-proven
 * until connected with a real (secondary) account.
 */
export type AppHosting = "local" | "remote";

export interface AppDefinition {
  id: string;
  name: string;
  category: string;
  status: AppStatus;
  hosting: AppHosting;
  description: string;
  language?: string;
  omniMcpServer?: string;
  /** npm/PyPI package used when launching via npx/uvx (official / community MCP) */
  officialPackage?: string;
  /** Hosted MCP endpoint for remote entries */
  endpoint?: string;
  /** Minimal OAuth scopes requested at consent (read-only where offered) */
  oauthScopes?: string[];
  /**
   * "own" = vendor needs your own OAuth client (no dynamic registration);
   * "cimd" = vendor needs a Client ID Metadata Document URL.
   */
  oauthClient?: "own" | "cimd";
  /** Upstream project URL for source-installed or community servers */
  upstream?: string;
  /** Dangerous or personal-session server: enable explicitly, never by default */
  optIn?: boolean;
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
    hosting: "local",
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
    hosting: "local",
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
    hosting: "local",
    description: "Read and write local files",
    officialPackage: "@modelcontextprotocol/server-filesystem",
    defaultApproval: "risky",
    server: {
      name: "filesystem",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-filesystem@2.4.3", process.cwd?.() ?? "."],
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
    hosting: "local",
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
    hosting: "local",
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
    hosting: "local",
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
      args: ["-y", "@gongrzhe/server-gmail-autoauth-mcp@1.1.11"],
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
    hosting: "local",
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
      args: ["-y", "@notionhq/notion-mcp-server@2.6.2"],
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
    hosting: "local",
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
      args: ["-y", "@modelcontextprotocol/server-slack@2025.4.25"],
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
    hosting: "local",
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
      args: ["-y", "@modelcontextprotocol/server-gdrive@2025.1.14"],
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
  // ─── Local servers added 2026-12-12 (verified, not yet run live) ──
  // Versions pinned from npm/PyPI metadata; see registry/apps.json.

  fetch: {
    id: "fetch",
    name: "Fetch",
    category: "web",
    status: "available",
    hosting: "local",
    description:
      "Fetch a URL as markdown (reference MCP server). Private IPs stay blocked; fetched content is untrusted.",
    officialPackage: "mcp-server-fetch",
    defaultApproval: "risky",
    server: {
      name: "fetch",
      command: "uvx",
      args: ["mcp-server-fetch@2026.12.11", "--no-readability-js"],
      transport: "stdio",
      env: {},
    },
    tools: [tool("fetch", "fetch", "Fetch a URL and return its content", "risky")],
  },

  memory: {
    id: "memory",
    name: "Memory",
    category: "ai",
    status: "available",
    hosting: "local",
    description:
      "Local knowledge-graph memory (reference MCP server). Stored as plaintext JSONL: never put secrets in it.",
    officialPackage: "@modelcontextprotocol/server-memory",
    defaultApproval: "risky",
    server: {
      name: "memory",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-memory@2.2.3"],
      transport: "stdio",
      env: {
        MEMORY_FILE_PATH: `${process.cwd()}/.omnimcp-memory.jsonl`,
        MEMORY_MAX_ENTITIES: "10000",
        MEMORY_MAX_RELATIONS: "10000",
        MEMORY_MAX_FILE_BYTES: "10485760",
      },
    },
    tools: [
      tool("memory", "read_graph", "Read the whole knowledge graph", "risky"),
      tool("memory", "search_nodes", "Search nodes by query", "risky"),
      tool("memory", "open_nodes", "Open specific nodes", "risky"),
      tool("memory", "create_entities", "Create entities", "risky"),
      tool("memory", "create_relations", "Create relations", "risky"),
      tool("memory", "add_observations", "Add observations to entities", "risky"),
      tool("memory", "delete_entities", "Delete entities", "always"),
      tool("memory", "delete_observations", "Delete observations", "always"),
      tool("memory", "delete_relations", "Delete relations", "always"),
    ],
  },

  "brave-search": {
    id: "brave-search",
    name: "Brave Search",
    category: "search",
    status: "available",
    hosting: "local",
    description:
      "Web, news, image and local search via the official Brave MCP server (metered API key).",
    officialPackage: "@brave/brave-search-mcp-server",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "brave-search",
        provider: "brave",
        authMethod: "api_key",
        envKeys: ["BRAVE_API_KEY"],
        description: "Brave Search API key (usage is metered)",
      },
    ],
    server: {
      name: "brave-search",
      command: "npx",
      args: ["-y", "@brave/brave-search-mcp-server@2.2.0", "--transport", "stdio"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("brave-search", "brave_web_search", "Search the web", "never"),
      tool("brave-search", "brave_news_search", "Search news", "never"),
      tool("brave-search", "brave_image_search", "Search images", "never"),
      tool("brave-search", "brave_video_search", "Search videos", "never"),
      tool("brave-search", "brave_local_search", "Search local places", "risky"),
      tool("brave-search", "brave_place_search", "Search places", "risky"),
      tool("brave-search", "brave_llm_context", "LLM context from search results", "risky"),
      tool("brave-search", "brave_answers", "Grounded answers (plan permitting)", "risky"),
    ],
  },

  postgresql: {
    id: "postgresql",
    name: "PostgreSQL",
    category: "database",
    status: "available",
    hosting: "local",
    description:
      "PostgreSQL via Google MCP Toolbox (prebuilt). Use a least-privilege DB role: SELECT-only for read access.",
    officialPackage: "@toolbox-sdk/server",
    upstream: "https://github.com/googleapis/mcp-toolbox",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "postgresql",
        provider: "postgresql",
        authMethod: "custom",
        envKeys: ["POSTGRES_DATABASE", "POSTGRES_USER", "POSTGRES_PASSWORD"],
        description: "Database, user and password for a least-privilege PostgreSQL role",
      },
    ],
    server: {
      name: "postgresql",
      command: "npx",
      args: ["-y", "@toolbox-sdk/server@1.20.0", "--prebuilt=postgres", "--stdio"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("postgresql", "execute_sql", "Execute arbitrary SQL", "always"),
      tool("postgresql", "list_tables", "List tables", "risky"),
      tool("postgresql", "list_roles", "List roles", "risky"),
      tool("postgresql", "list_active_queries", "List active queries", "risky"),
      tool("postgresql", "get_query_plan", "Explain a query plan", "risky"),
      tool("postgresql", "database_overview", "Database overview", "risky"),
    ],
  },

  sqlite: {
    id: "sqlite",
    name: "SQLite",
    category: "database",
    status: "available",
    hosting: "local",
    description:
      "SQLite file via Google MCP Toolbox (prebuilt). No read-only mode: point it at a copy for read access.",
    officialPackage: "@toolbox-sdk/server",
    upstream: "https://github.com/googleapis/mcp-toolbox",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "sqlite",
        provider: "sqlite",
        authMethod: "custom",
        envKeys: ["SQLITE_DATABASE"],
        description: "Path to the SQLite database file",
      },
    ],
    server: {
      name: "sqlite",
      command: "npx",
      args: ["-y", "@toolbox-sdk/server@1.20.0", "--prebuilt=sqlite", "--stdio"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("sqlite", "list_tables", "List tables", "risky"),
      tool("sqlite", "execute_sql", "Execute arbitrary SQL", "always"),
    ],
  },

  redis: {
    id: "redis",
    name: "Redis",
    category: "database",
    status: "available",
    hosting: "local",
    description:
      "Official Redis MCP server. Use an ACL-restricted Redis user; full tool list comes from tools/list at runtime.",
    officialPackage: "redis-mcp-server",
    upstream: "https://github.com/redis/mcp-redis",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "redis",
        provider: "redis",
        authMethod: "custom",
        envKeys: [
          "REDIS_HOST",
          "REDIS_PORT",
          "REDIS_DB",
          "REDIS_USERNAME",
          "REDIS_PWD",
          "REDIS_SSL",
        ],
        description: "Redis connection settings for an ACL-restricted user",
      },
    ],
    server: {
      name: "redis",
      command: "uvx",
      args: ["--from", "redis-mcp-server@0.5.1", "redis-mcp-server"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("redis", "dbsize", "Number of keys", "never"),
      tool("redis", "type", "Type of a key", "never"),
      tool("redis", "get", "Read a string value", "risky"),
      tool("redis", "hgetall", "Read a hash", "risky"),
      tool("redis", "scan_keys", "Scan keys by pattern", "risky"),
      tool("redis", "set", "Write a string value", "risky"),
      tool("redis", "hset", "Write hash fields", "risky"),
      tool("redis", "delete", "Delete keys", "always"),
      tool("redis", "rename", "Rename a key", "always"),
      tool("redis", "expire", "Set key expiry", "always"),
    ],
  },

  playwright: {
    id: "playwright",
    name: "Playwright",
    category: "browser",
    status: "available",
    hosting: "local",
    optIn: true,
    description:
      "Microsoft Playwright MCP, isolated browser profile. Opt-in: a logged-in profile or code-eval tools act as you.",
    officialPackage: "@playwright/mcp",
    upstream: "https://github.com/microsoft/playwright-mcp",
    defaultApproval: "always",
    server: {
      name: "playwright",
      command: "npx",
      args: ["-y", "@playwright/mcp@0.0.87", "--isolated"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("playwright", "browser_snapshot", "Accessibility snapshot of the page", "risky"),
      tool("playwright", "browser_file_upload", "Upload files through the page", "always"),
      tool("playwright", "browser_evaluate", "Evaluate JavaScript in the page", "always"),
      tool("playwright", "browser_run_code_unsafe", "Run arbitrary Playwright code", "always"),
    ],
  },

  telegram: {
    id: "telegram",
    name: "Telegram",
    category: "communication",
    status: "planned",
    hosting: "local",
    optIn: true,
    description:
      "Community Telegram MCP (MTProto personal session). Opt-in only, read-only tools by default, secondary account: session string equals account access and unofficial clients risk bans. Source install, not bundled yet.",
    upstream: "https://github.com/chigwell/telegram-mcp",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "telegram",
        provider: "telegram",
        authMethod: "custom",
        envKeys: [
          "TELEGRAM_API_ID",
          "TELEGRAM_API_HASH",
          "TELEGRAM_SESSION_STRING",
          "TELEGRAM_EXPOSED_TOOLS",
        ],
        description:
          "MTProto credentials for a secondary account; TELEGRAM_EXPOSED_TOOLS=read-only",
      },
    ],
    tools: [
      tool("telegram", "get_chats", "List chats", "risky"),
      tool("telegram", "get_messages", "Read messages", "risky"),
      tool("telegram", "search_messages", "Search messages", "risky"),
      tool("telegram", "list_contacts", "List contacts", "risky"),
      tool("telegram", "export_chat_history", "Export chat history", "risky"),
      tool("telegram", "download_media", "Download media", "risky"),
      tool("telegram", "send_message", "Send a message as you", "always"),
      tool("telegram", "send_file", "Send a file as you", "always"),
      tool("telegram", "forward_message", "Forward a message", "always"),
      tool("telegram", "edit_message", "Edit a sent message", "always"),
      tool("telegram", "delete_message", "Delete a message", "always"),
      tool("telegram", "ban_user", "Ban a user", "always"),
      tool("telegram", "promote_admin", "Promote an admin", "always"),
      tool("telegram", "join_chat_by_link", "Join a chat by invite link", "always"),
      tool("telegram", "update_profile", "Update your profile", "always"),
      tool("telegram", "set_privacy_settings", "Change privacy settings", "always"),
    ],
  },

  spotify: {
    id: "spotify",
    name: "Spotify",
    category: "media",
    status: "planned",
    hosting: "local",
    description:
      "Community Spotify MCP from source. Needs Premium, your own Spotify developer app and Node Current; not bundled yet.",
    upstream: "https://github.com/marcelmarais/spotify-mcp-server",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "spotify",
        provider: "spotify",
        authMethod: "oauth",
        envKeys: ["SPOTIFY_CLIENT_ID", "SPOTIFY_CLIENT_SECRET"],
        description: "Your own Spotify developer app credentials (Premium account)",
      },
    ],
    tools: [
      tool("spotify", "searchSpotify", "Search the catalog", "never"),
      tool("spotify", "getAlbums", "Get albums", "never"),
      tool("spotify", "getAlbumTracks", "Get album tracks", "never"),
    ],
  },

  docker: {
    id: "docker",
    name: "Docker",
    category: "infrastructure",
    status: "available",
    hosting: "local",
    optIn: true,
    description:
      "Community Docker MCP. Opt-in only: access to the Docker socket is root-equivalent on the host.",
    officialPackage: "mcp-server-docker",
    upstream: "https://github.com/ckreiling/mcp-server-docker",
    defaultApproval: "always",
    server: {
      name: "docker",
      command: "uvx",
      args: ["mcp-server-docker@0.3.0"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("docker", "fetch_container_logs", "Read container logs", "risky"),
      tool("docker", "create_container", "Create a container", "risky"),
      tool("docker", "create_network", "Create a network", "risky"),
      tool("docker", "create_volume", "Create a volume", "risky"),
      tool("docker", "pull_image", "Pull an image", "risky"),
      tool("docker", "start_container", "Start a container", "risky"),
      tool("docker", "stop_container", "Stop a container", "risky"),
      tool("docker", "run_container", "Run a container", "always"),
      tool("docker", "recreate_container", "Recreate a container", "always"),
      tool("docker", "build_image", "Build an image", "always"),
      tool("docker", "push_image", "Push an image", "always"),
    ],
  },

  kubernetes: {
    id: "kubernetes",
    name: "Kubernetes",
    category: "infrastructure",
    status: "available",
    hosting: "local",
    optIn: true,
    description:
      "Kubernetes MCP (containers/Red Hat). Opt-in: use a read-only ServiceAccount with minimal RBAC, never an admin kubeconfig.",
    officialPackage: "kubernetes-mcp-server",
    upstream: "https://github.com/containers/kubernetes-mcp-server",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "kubernetes",
        provider: "kubernetes",
        authMethod: "custom",
        envKeys: ["KUBECONFIG"],
        optional: true,
        description: "Kubeconfig for a read-only, minimal-RBAC identity",
      },
    ],
    server: {
      name: "kubernetes",
      command: "npx",
      args: ["-y", "kubernetes-mcp-server@0.2.0"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("kubernetes", "resources_get", "Get a resource (Secret/ConfigMap is sensitive)", "risky"),
      tool("kubernetes", "pods_log", "Read pod logs", "risky"),
      tool("kubernetes", "nodes_log", "Read node logs", "risky"),
      tool("kubernetes", "configuration_view", "View client configuration", "risky"),
      tool("kubernetes", "resources_scale", "Scale a workload", "risky"),
      tool("kubernetes", "pods_exec", "Execute a command in a pod", "always"),
      tool("kubernetes", "pods_run", "Run a pod", "always"),
      tool("kubernetes", "resources_create_or_update", "Create or update resources", "always"),
      tool("kubernetes", "resources_delete", "Delete resources", "always"),
      tool("kubernetes", "pods_delete", "Delete a pod", "always"),
      tool("kubernetes", "helm_install", "Install a Helm chart", "always"),
      tool("kubernetes", "helm_uninstall", "Uninstall a Helm release", "always"),
    ],
  },

  sentry: {
    id: "sentry",
    name: "Sentry",
    category: "development",
    status: "available",
    hosting: "local",
    description:
      "Official Sentry MCP via the Sentry CLI (sentry mcp). Requires the CLI installed and logged in, or a scoped token. FSL-licensed upstream.",
    officialPackage: "@sentry/mcp-server",
    upstream: "https://github.com/getsentry/sentry-mcp",
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "sentry",
        provider: "sentry",
        authMethod: "api_key",
        envKeys: ["SENTRY_AUTH_TOKEN"],
        optional: true,
        description: "Scoped Sentry token, or use Sentry CLI login instead",
      },
    ],
    server: {
      name: "sentry",
      command: "sentry",
      args: ["mcp"],
      transport: "stdio",
      env: {},
    },
    tools: [
      tool("sentry", "search_docs", "Search Sentry docs", "never"),
      tool("sentry", "search_issues", "Search issues", "risky"),
      tool("sentry", "search_errors", "Search errors", "risky"),
      tool("sentry", "search_logs", "Search logs", "risky"),
      tool("sentry", "search_traces", "Search traces", "risky"),
      tool("sentry", "get_issue_details", "Issue details", "risky"),
      tool("sentry", "analyze_issue_with_seer", "AI root-cause analysis (uses credits)", "risky"),
      tool("sentry", "update_issue", "Update an issue", "always"),
      tool("sentry", "create_project", "Create a project", "always"),
      tool("sentry", "create_dsn", "Create a DSN", "always"),
    ],
  },

  // ─── Hosted remote servers (Streamable HTTP + OAuth from the catalog) ──
  // Catalogued honestly as vendor-hosted, never self-hosted. Tool names
  // only where verified; the rest come from tools/list at runtime.

  linear: {
    id: "linear",
    name: "Linear",
    category: "productivity",
    status: "available",
    hosting: "remote",
    description:
      "Official Linear MCP, vendor-hosted (read-only endpoint by default). Tool schemas come from tools/list at runtime.",
    endpoint: "https://mcp.linear.app/mcp/readonly",
    oauthScopes: ["read"],
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "linear",
        provider: "linear",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth with read scope, team-scoped at consent",
      },
    ],
    server: {
      name: "linear",
      url: "https://mcp.linear.app/mcp/readonly",
      transport: "http",
    },
    tools: [],
  },

  "google-calendar": {
    id: "google-calendar",
    name: "Google Calendar",
    category: "productivity",
    status: "available",
    hosting: "remote",
    description:
      "Official Google Calendar MCP, vendor-hosted. Needs your own Google Cloud project and OAuth client.",
    endpoint: "https://calendarmcp.googleapis.com/mcp/v1",
    oauthClient: "own",
    oauthScopes: [
      "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
      "https://www.googleapis.com/auth/calendar.events.freebusy",
      "https://www.googleapis.com/auth/calendar.events.readonly",
    ],
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "google-calendar",
        provider: "google-calendar",
        authMethod: "oauth",
        envKeys: [],
        description:
          "OAuth; read scopes by default, calendar.events only if writes are needed",
      },
    ],
    server: {
      name: "google-calendar",
      url: "https://calendarmcp.googleapis.com/mcp/v1",
      transport: "http",
    },
    tools: [
      tool("google-calendar", "suggest_time", "Suggest a meeting time", "never"),
      tool("google-calendar", "list_calendars", "List calendars", "never"),
      tool("google-calendar", "list_events", "List events", "risky"),
      tool("google-calendar", "get_event", "Get an event", "risky"),
      tool("google-calendar", "search_events", "Search events", "risky"),
      tool("google-calendar", "create_event", "Create an event (always if it invites people)", "risky"),
      tool("google-calendar", "update_event", "Update an event", "risky"),
      tool("google-calendar", "respond_to_event", "Respond to an invitation", "always"),
      tool("google-calendar", "delete_event", "Delete an event", "always"),
    ],
  },

  airtable: {
    id: "airtable",
    name: "Airtable",
    category: "productivity",
    status: "available",
    hosting: "remote",
    description:
      "Official Airtable MCP, vendor-hosted. Read-only scopes by default; full tool list from tools/list at runtime.",
    endpoint: "https://mcp.airtable.com/mcp",
    oauthScopes: [
      "data.records:read",
      "schema.bases:read",
      "data.recordComments:read",
      "workspacesAndBases:read",
    ],
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "airtable",
        provider: "airtable",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth or PAT with :read scopes for read-only access",
      },
    ],
    server: {
      name: "airtable",
      url: "https://mcp.airtable.com/mcp",
      transport: "http",
    },
    tools: [
      tool("airtable", "list_pages_for_base", "List pages in a base", "never"),
      tool("airtable", "list_records_for_page", "List records", "risky"),
      tool("airtable", "get_record_for_page", "Get a record", "risky"),
    ],
  },

  supabase: {
    id: "supabase",
    name: "Supabase",
    category: "database",
    status: "available",
    hosting: "remote",
    description:
      "Official Supabase MCP, vendor-hosted. Default read-only and project-scoped; never point it at production casually.",
    endpoint: "https://mcp.supabase.com/mcp?read_only=true",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "supabase",
        provider: "supabase",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth; add project_ref to scope it to one project",
      },
    ],
    server: {
      name: "supabase",
      url: "https://mcp.supabase.com/mcp?read_only=true",
      transport: "http",
    },
    tools: [
      tool("supabase", "search_docs", "Search Supabase docs", "never"),
      tool("supabase", "list_tables", "List tables", "risky"),
      tool("supabase", "query_logs", "Query project logs", "risky"),
      tool("supabase", "get_advisors", "Get security/performance advisors", "risky"),
      tool("supabase", "get_publishable_keys", "Get publishable keys", "risky"),
      tool("supabase", "execute_sql", "Execute arbitrary SQL", "always"),
      tool("supabase", "apply_migration", "Apply a migration", "always"),
      tool("supabase", "deploy_edge_function", "Deploy an edge function", "always"),
    ],
  },

  vercel: {
    id: "vercel",
    name: "Vercel",
    category: "development",
    status: "available",
    hosting: "remote",
    description:
      "Official Vercel MCP, vendor-hosted, no read-only mode: containment is OmniMCP's job. Needs a Client ID Metadata Document to connect.",
    endpoint: "https://mcp.vercel.com",
    oauthClient: "cimd",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "vercel",
        provider: "vercel",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth with the same access as your Vercel user",
      },
    ],
    server: {
      name: "vercel",
      url: "https://mcp.vercel.com",
      transport: "http",
    },
    tools: [tool("vercel", "list_projects", "List projects", "risky")],
  },

  cloudflare: {
    id: "cloudflare",
    name: "Cloudflare",
    category: "infrastructure",
    status: "available",
    hosting: "remote",
    description:
      "Official Cloudflare API MCP, vendor-hosted, read-only permission preset by default. Its execute tool runs JS against the whole Cloudflare API.",
    endpoint: "https://mcp.cloudflare.com/mcp",
    defaultApproval: "always",
    accountRequirements: [
      {
        name: "cloudflare",
        provider: "cloudflare",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth read-only preset, or a minimal-permission API token",
      },
    ],
    server: {
      name: "cloudflare",
      url: "https://mcp.cloudflare.com/mcp",
      transport: "http",
    },
    tools: [
      tool("cloudflare", "docs", "Search Cloudflare docs", "never"),
      tool("cloudflare", "search", "Search API operations", "never"),
      tool("cloudflare", "whoami", "Show the authenticated identity", "risky"),
      tool("cloudflare", "execute", "Run JS against the Cloudflare API", "always"),
    ],
  },

  gitlab: {
    id: "gitlab",
    name: "GitLab",
    category: "development",
    status: "available",
    hosting: "remote",
    description:
      "Official GitLab MCP built into the instance (self-managed instance = your host). Replace the endpoint host with your instance; no native read-only, use tool allowlists and a low role.",
    endpoint: "https://gitlab.com/api/v4/mcp",
    oauthScopes: ["mcp"],
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "gitlab",
        provider: "gitlab",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth scope mcp, or fine-grained PAT with Execute",
      },
    ],
    server: {
      name: "gitlab",
      url: "https://gitlab.com/api/v4/mcp",
      transport: "http",
    },
    tools: [
      tool("gitlab", "create_issue", "Create an issue", "risky"),
      tool("gitlab", "save_note", "Comment on an issue or merge request", "risky"),
      tool("gitlab", "save_merge_request", "Create or update a merge request", "risky"),
      tool("gitlab", "accept_merge_request", "Merge a merge request", "always"),
      tool("gitlab", "add_commit", "Commit files", "always"),
      tool("gitlab", "fork_repository", "Fork a repository", "always"),
    ],
  },

  jira: {
    id: "jira",
    name: "Jira",
    category: "productivity",
    status: "available",
    hosting: "remote",
    description:
      "Atlassian Rovo MCP, vendor-hosted. Delete/manage tools stay off unless an admin enables them.",
    endpoint: "https://mcp.atlassian.com/v2/mcp",
    oauthScopes: ["read:jira:agent-interface", "search:jira:agent-interface"],
    defaultApproval: "risky",
    accountRequirements: [
      {
        name: "jira",
        provider: "jira",
        authMethod: "oauth",
        envKeys: [],
        description: "OAuth 2.1 with Jira agent-interface scopes",
      },
    ],
    server: {
      name: "jira",
      url: "https://mcp.atlassian.com/v2/mcp",
      transport: "http",
    },
    tools: [
      tool("jira", "listJiraProjects", "List projects", "never"),
      tool("jira", "listJiraStatuses", "List statuses", "never"),
      tool("jira", "atlassianUserInfo", "Current user info", "never"),
      tool("jira", "getJiraIssue", "Get an issue", "risky"),
      tool("jira", "searchJiraIssuesUsingJql", "Search issues with JQL", "risky"),
      tool("jira", "deleteJiraIssue", "Delete an issue", "always"),
      tool("jira", "deleteJiraComment", "Delete a comment", "always"),
      tool("jira", "createJiraProject", "Create a project", "always"),
      tool("jira", "manageJiraSprint", "Manage sprints", "always"),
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
    // Planned entries (source-installed locals) are discoverable but never
    // launched. Remote http entries resolve too: connectServer refuses
    // them until OAuth tokens are stored, with a clear error.
    if (def.server && def.status !== "planned") {
      servers.push({ ...def.server, env: { ...def.server.env } });
    }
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
