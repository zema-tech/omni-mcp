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
    name: "Gmail (Community)",
    category: "email",
    status: "available",
    hosting: "local",
    description: "Community local Gmail MCP. Prefer google-gmail (official remote) for agents.",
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
    name: "Google Drive (Community)",
    category: "storage",
    status: "available",
    hosting: "local",
    description: "Community local Google Drive MCP. Prefer google-drive-official for agents.",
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

  // ─── Batch 2 locals (verified 2026-12-12, not yet run live) ──

  todoist: {
    id: "todoist", name: "Todoist", category: "productivity",
    status: "available", hosting: "local",
    description: "Official Doist MCP, local stdio (never the local HTTP entrypoint). API key has full account rights; requires Node >= 24.",
    upstream: "https://github.com/todoist/todoist-mcp",
    officialPackage: "@todoist/mcp",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "todoist", provider: "todoist", authMethod: "api_key",
      envKeys: ["TODOIST_API_KEY"],
      description: "Todoist API key (full account rights)",
    }],
    server: {
      name: "todoist", command: "npx",
      args: ["-y", "-p", "@todoist/mcp@24.2.3", "todoist-mcp"],
      transport: "stdio", env: {},
    },
    tools: [
      tool("todoist", "find-tasks", "Find tasks", "risky"),
      tool("todoist", "add-tasks", "Add tasks", "risky"),
      tool("todoist", "update-tasks", "Update tasks", "risky"),
      tool("todoist", "complete-tasks", "Complete tasks", "risky"),
      tool("todoist", "delete-object", "Delete an object", "always"),
    ],
  },

  "shopify-dev": {
    id: "shopify-dev", name: "Shopify Dev", category: "development",
    status: "available", hosting: "local",
    description: "Official Shopify Dev MCP: docs, schemas and validation only \u2014 it does not manage a store. Telemetry opted out by default.",
    upstream: "https://shopify.dev/docs/api/shopify-mcp",
    officialPackage: "@shopify/dev-mcp",
    defaultApproval: "risky",
    server: {
      name: "shopify-dev", command: "npx",
      args: ["-y", "@shopify/dev-mcp@1.19.7"],
      transport: "stdio", env: {"OPT_OUT_INSTRUMENTATION": "true"},
    },
    tools: [],
  },

  resend: {
    id: "resend", name: "Resend", category: "email",
    status: "available", hosting: "local",
    description: "Official Resend MCP, local stdio. File reads confined to .omnimcp-attachments via --allowed-file-dirs; prefer a sending_access key scoped to one domain.",
    upstream: "https://github.com/resend/resend-mcp",
    officialPackage: "resend-mcp",
    defaultApproval: "always",
    accountRequirements: [{
      name: "resend", provider: "resend", authMethod: "api_key",
      envKeys: ["RESEND_API_KEY"],
      description: "Resend API key (sending_access, domain-scoped if possible)",
    }],
    server: {
      name: "resend", command: "npx",
      args: ["-y", "resend-mcp@2.36.2", "--allowed-file-dirs", ".omnimcp-attachments"],
      transport: "stdio", env: {},
    },
    tools: [
      tool("resend", "send-email", "Send an email", "always"),
      tool("resend", "create-contact-import", "Import contacts from a file", "always"),
    ],
  },

  reddit: {
    id: "reddit", name: "Reddit", category: "social",
    status: "available", hosting: "local",
    description: "Community Reddit MCP, read-first and keyless by default; write tools need account credentials and stay off. Reddit API access is closing (declared expiry March 2027).",
    upstream: "https://github.com/jordanburke/reddit-mcp-server",
    officialPackage: "reddit-mcp-server",
    defaultApproval: "risky",
    server: {
      name: "reddit", command: "npx",
      args: ["-y", "reddit-mcp-server@2.0.3"],
      transport: "stdio", env: {},
    },
    tools: [
      tool("reddit", "browse_subreddit", "Browse a subreddit", "never"),
      tool("reddit", "search_reddit", "Search Reddit", "never"),
      tool("reddit", "get_post_comments", "Read post comments", "never"),
      tool("reddit", "create_post", "Publish a post", "always"),
      tool("reddit", "reply_to_post", "Reply to a post", "always"),
    ],
  },

  youtube: {
    id: "youtube", name: "YouTube", category: "media",
    status: "planned", hosting: "local",
    description: "Community YouTube MCP (~75 tools, own Google OAuth). Planned: OmniMCP cannot filter its toolset yet, and upload/comment/delete must stay always-gated.",
    upstream: "https://github.com/eat-pray-ai/yutu",
    officialPackage: "@eat-pray-ai/yutu",
    defaultApproval: "always",
    accountRequirements: [{
      name: "youtube", provider: "youtube", authMethod: "api_key",
      envKeys: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
      description: "Your Google OAuth client id; Your Google OAuth client secret",
    }],
    tools: [],
  },

  mongodb: {
    id: "mongodb", name: "MongoDB", category: "database",
    status: "available", hosting: "local",
    description: "Official MongoDB MCP, local stdio with --readOnly imposed. Use a read-only DB user, never an admin connection string.",
    upstream: "https://github.com/mongodb-js/mongodb-mcp-server",
    officialPackage: "mongodb-mcp-server",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "mongodb", provider: "mongodb", authMethod: "api_key",
      envKeys: ["MDB_MCP_CONNECTION_STRING"],
      description: "Connection string for a read-only MongoDB user",
    }],
    server: {
      name: "mongodb", command: "npx",
      args: ["-y", "mongodb-mcp-server@3.5.0", "--readOnly"],
      transport: "stdio", env: {},
    },
    tools: [
      tool("mongodb", "find", "Query documents", "risky"),
      tool("mongodb", "aggregate", "Run an aggregation", "risky"),
      tool("mongodb", "export", "Export data", "always"),
      tool("mongodb", "insert-many", "Insert documents", "always"),
      tool("mongodb", "update-many", "Update documents", "always"),
      tool("mongodb", "delete-many", "Delete documents", "always"),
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

  // ─── Batch 2 remotes + Miro (vendor-hosted, never self-hosted) ──

  trello: {
    id: "trello", name: "Trello", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Atlassian Trello MCP, vendor-hosted. Read permission only at consent where offered.",
    endpoint: "https://mcp.trello.com/v1",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "trello", provider: "trello", authMethod: "oauth", envKeys: [],
      description: "OAuth login at consent",
    }],
    server: {
      name: "trello", url: "https://mcp.trello.com/v1", transport: "http",
    },
    tools: [
      tool("trello", "trelloSearch", "Search Trello", "risky"),
    ],
  },

  asana: {
    id: "asana", name: "Asana", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Asana MCP, vendor-hosted. No dynamic registration and no read-only scope: pre-register an MCP app and enter its client id/secret.",
    endpoint: "https://mcp.asana.com/v2/mcp",
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "asana", provider: "asana", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (own MCP app))",
    }],
    server: {
      name: "asana", url: "https://mcp.asana.com/v2/mcp", transport: "http",
    },
    tools: [
      tool("asana", "search_objects", "Search Asana objects", "risky"),
      tool("asana", "get_task", "Get a task", "risky"),
      tool("asana", "create_tasks", "Create tasks", "risky"),
      tool("asana", "add_comment", "Comment (visible to others)", "always"),
      tool("asana", "delete_task", "Delete a task", "always"),
      tool("asana", "delete_record", "Delete a record (irreversible)", "always"),
    ],
  },

  clickup: {
    id: "clickup", name: "ClickUp", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official ClickUp MCP, vendor-hosted, OAuth 2.1 PKCE with dynamic registration.",
    endpoint: "https://mcp.clickup.com/mcp",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "clickup", provider: "clickup", authMethod: "oauth", envKeys: [],
      description: "OAuth login at consent",
    }],
    server: {
      name: "clickup", url: "https://mcp.clickup.com/mcp", transport: "http",
    },
    tools: [],
  },

  canva: {
    id: "canva", name: "Canva", category: "design",
    status: "available", hosting: "remote",
    description: "Official Canva MCP, vendor-hosted. Needs an app registered in the Canva Developer Portal (client id/secret).",
    endpoint: "https://api.canva.com/connect/v1/mcp",
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "canva", provider: "canva", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (own Canva app))",
    }],
    server: {
      name: "canva", url: "https://api.canva.com/connect/v1/mcp", transport: "http",
    },
    tools: [
      tool("canva", "search-designs", "Search designs", "risky"),
      tool("canva", "get-design", "Get a design", "risky"),
      tool("canva", "generate-design", "Generate a design (AI credits)", "risky"),
      tool("canva", "create-design", "Create a design", "risky"),
      tool("canva", "export-design", "Export a design", "always"),
      tool("canva", "comment-on-design", "Comment on a design", "always"),
      tool("canva", "publish-brand-template", "Publish a brand template", "always"),
    ],
  },

  hubspot: {
    id: "hubspot", name: "HubSpot", category: "crm",
    status: "available", hosting: "remote",
    description: "Official HubSpot MCP, vendor-hosted. Create an MCP connector in your HubSpot account first (client id/secret); customer data reads are never free.",
    endpoint: "https://mcp.hubspot.com",
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "hubspot", provider: "hubspot", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (own connector))",
    }],
    server: {
      name: "hubspot", url: "https://mcp.hubspot.com", transport: "http",
    },
    tools: [
      tool("hubspot", "search_crm_objects", "Search CRM objects", "risky"),
      tool("hubspot", "get_crm_objects", "Get CRM objects", "risky"),
      tool("hubspot", "manage_crm_objects", "Create/update CRM objects", "risky"),
      tool("hubspot", "get_user_details", "Current user details", "risky"),
    ],
  },

  stripe: {
    id: "stripe", name: "Stripe", category: "payments",
    status: "available", hosting: "remote",
    description: "Official Stripe MCP, vendor-hosted. Use sandbox and read-only permissions first; every write (refunds, payments, cancellations) is always-gated.",
    endpoint: "https://mcp.stripe.com",
    defaultApproval: "always",
    accountRequirements: [{
      name: "stripe", provider: "stripe", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (sandbox first))",
    }],
    server: {
      name: "stripe", url: "https://mcp.stripe.com", transport: "http",
    },
    tools: [
      tool("stripe", "stripe_api_search", "Search Stripe docs/API", "never"),
      tool("stripe", "stripe_api_details", "API details", "never"),
      tool("stripe", "stripe_api_read", "Read account data", "risky"),
      tool("stripe", "get_balance_summary", "Balance summary", "risky"),
      tool("stripe", "stripe_api_write", "Write: refunds, payments, cancellations", "always"),
      tool("stripe", "send_money", "Send money", "always"),
      tool("stripe", "transfer_money", "Transfer money", "always"),
    ],
  },

  salesforce: {
    id: "salesforce", name: "Salesforce", category: "crm",
    status: "available", hosting: "remote",
    description: "Official Salesforce hosted MCP (read-only sobject-reads server), vendor-hosted. Enterprise plan or above, admin enablement and usage billing apply.",
    endpoint: "https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "salesforce", provider: "salesforce", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (Enterprise+))",
    }],
    server: {
      name: "salesforce", url: "https://api.salesforce.com/platform/mcp/v1/platform/sobject-reads", transport: "http",
    },
    tools: [],
  },

  zendesk: {
    id: "zendesk", name: "Zendesk", category: "support",
    status: "planned", hosting: "remote",
    description: "Official Zendesk Bridge MCP in Early Access, vendor-hosted with a per-account URL. Planned: OmniMCP cannot substitute your account host yet.",
    endpoint: "https://<account>.zendesk.com/mcp",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "zendesk", provider: "zendesk", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (EAP))",
    }],
    tools: [],
  },

  intercom: {
    id: "intercom", name: "Intercom", category: "support",
    status: "available", hosting: "remote",
    description: "Official Intercom MCP, vendor-hosted (US endpoint; EU at mcp.eu.intercom.com). Customer conversations are sensitive reads.",
    endpoint: "https://mcp.intercom.com/mcp",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "intercom", provider: "intercom", authMethod: "oauth", envKeys: [],
      description: "OAuth login at consent",
    }],
    server: {
      name: "intercom", url: "https://mcp.intercom.com/mcp", transport: "http",
    },
    tools: [],
  },

  mailchimp: {
    id: "mailchimp", name: "Mailchimp", category: "email",
    status: "available", hosting: "remote",
    description: "Official Mailchimp MCP, vendor-hosted. Keep Read on and Write/Send off at consent; test and schedule actions are always-gated.",
    endpoint: "https://mcp.mailchimp.com/mcp",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "mailchimp", provider: "mailchimp", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (Read only))",
    }],
    server: {
      name: "mailchimp", url: "https://mcp.mailchimp.com/mcp", transport: "http",
    },
    tools: [
      tool("mailchimp", "mailchimp_post_campaigns", "Create a campaign draft", "risky"),
    ],
  },

  "twilio-docs": {
    id: "twilio-docs", name: "Twilio Docs", category: "development",
    status: "available", hosting: "remote",
    description: "Official Twilio Docs MCP, vendor-hosted, no auth: documentation search only \u2014 it cannot send SMS or touch your account.",
    endpoint: "https://mcp.twilio.com/docs",
    defaultApproval: "never",
    server: {
      name: "twilio-docs", url: "https://mcp.twilio.com/docs", transport: "http", noAuth: true,
    },
    tools: [
      tool("twilio-docs", "twilio__search", "Search Twilio docs", "never"),
      tool("twilio-docs", "twilio__retrieve", "Retrieve a docs page", "never"),
    ],
  },

  "whatsapp-business": {
    id: "whatsapp-business", name: "WhatsApp Business", category: "communication",
    status: "available", hosting: "remote",
    description: "Official Meta WhatsApp Business MCP (beta), vendor-hosted, Business accounts only \u2014 personal WhatsApp bridges are excluded (ban risk). Declared for development/test.",
    endpoint: "https://mcp.facebook.com/whatsapp_business_tools",
    defaultApproval: "always",
    accountRequirements: [{
      name: "whatsapp-business", provider: "whatsapp-business", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (Business))",
    }],
    server: {
      name: "whatsapp-business", url: "https://mcp.facebook.com/whatsapp_business_tools", transport: "http",
    },
    tools: [
      tool("whatsapp-business", "whatsapp_biz_send_message", "Send a WhatsApp message", "always"),
    ],
  },

  "google-sheets": {
    id: "google-sheets", name: "Google Sheets", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Google Sheets MCP, vendor-hosted. Needs your own Google Cloud project; spreadsheets.readonly scope by default. Cell content is untrusted input.",
    endpoint: "https://sheetsmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/spreadsheets.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-sheets", provider: "google-sheets", authMethod: "oauth", envKeys: [],
      description: "OAuth (OAuth (own Google project))",
    }],
    server: {
      name: "google-sheets", url: "https://sheetsmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-sheets", "get_spreadsheet", "Get a spreadsheet", "risky"),
      tool("google-sheets", "get_values", "Read cell values", "risky"),
      tool("google-sheets", "append_values", "Append values", "risky"),
      tool("google-sheets", "update_values", "Update values", "risky"),
      tool("google-sheets", "batch_clear_values", "Clear values in bulk", "always"),
    ],
  },

  miro: {
    id: "miro", name: "Miro", category: "design",
    status: "available", hosting: "remote",
    description: "Official Miro MCP, vendor-hosted (public beta), OAuth 2.1 with dynamic registration, one team per connection. Enterprise admins must enable it.",
    upstream: "https://developers.miro.com/docs/mcp-intro",
    endpoint: "https://mcp.miro.com",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "miro", provider: "miro", authMethod: "oauth", envKeys: [],
      description: "OAuth login at consent",
    }],
    server: {
      name: "miro", url: "https://mcp.miro.com", transport: "http",
    },
    tools: [
      tool("miro", "board_create", "Create a board", "risky"),
      tool("miro", "layout_create", "Create board items", "risky"),
      tool("miro", "layout_update", "Update board items", "risky"),
      tool("miro", "context_get", "Read board context", "risky"),
    ],
  },
  "google-gmail": {
    id: "google-gmail", name: "Gmail (Official)", category: "email",
    status: "available", hosting: "remote",
    description: "Official Gmail MCP, vendor-hosted GA. Own Google Cloud project + OAuth client (no dynamic registration), read-only scope by default; send/reply/forward need elicitation approval.",
    endpoint: "https://gmailmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/gmail.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-gmail", provider: "google-gmail", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-gmail", url: "https://gmailmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-gmail", "search_threads", "search threads", "risky"),
      tool("google-gmail", "get_thread", "get thread", "risky"),
      tool("google-gmail", "create_draft", "create draft", "risky"),
      tool("google-gmail", "send_message", "send message", "always"),
      tool("google-gmail", "reply", "reply", "always"),
      tool("google-gmail", "forward", "forward", "always"),
      tool("google-gmail", "trash_message", "trash message", "always"),
    ],
  },

  "google-drive-official": {
    id: "google-drive-official", name: "Google Drive (Official)", category: "storage",
    status: "available", hosting: "remote",
    description: "Official Google Drive MCP, vendor-hosted GA. Own Google Cloud project + OAuth client (no dynamic registration), read-only scope by default; share/upload need elicitation approval.",
    endpoint: "https://drivemcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/drive.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-drive-official", provider: "google-drive-official", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-drive-official", url: "https://drivemcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-drive-official", "search_files", "search files", "risky"),
      tool("google-drive-official", "read_file_content", "read file content", "risky"),
      tool("google-drive-official", "create_file", "create file", "risky"),
      tool("google-drive-official", "share_file", "share file", "always"),
      tool("google-drive-official", "upload_file_revision", "upload file revision", "always"),
      tool("google-drive-official", "trash_file", "trash file", "always"),
    ],
  },

  "google-docs": {
    id: "google-docs", name: "Google Docs (Official)", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Google Docs MCP, vendor-hosted GA. Own Google Cloud project + OAuth client, read-only scopes by default; document content is untrusted input.",
    endpoint: "https://docsmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/documents.readonly", "https://www.googleapis.com/auth/drive.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-docs", provider: "google-docs", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-docs", url: "https://docsmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-docs", "read_doc", "read doc", "risky"),
      tool("google-docs", "update_doc", "update doc", "risky"),
    ],
  },

  "google-slides": {
    id: "google-slides", name: "Google Slides (Official)", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Google Slides MCP, vendor-hosted GA. Own Google Cloud project + OAuth client, read-only scopes by default.",
    endpoint: "https://slidesmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/presentations.readonly", "https://www.googleapis.com/auth/drive.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-slides", provider: "google-slides", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-slides", url: "https://slidesmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-slides", "read_presentation", "read presentation", "risky"),
      tool("google-slides", "read_slide_page", "read slide page", "risky"),
      tool("google-slides", "update_presentation", "update presentation", "risky"),
    ],
  },

  "google-chat": {
    id: "google-chat", name: "Google Chat (Official)", category: "communication",
    status: "available", hosting: "remote",
    description: "Official Google Chat MCP, vendor-hosted GA. Own Google Cloud project + OAuth client, read-only scopes by default; writes need a configured Chat app and elicitation approval.",
    endpoint: "https://chatmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/chat.spaces.readonly", "https://www.googleapis.com/auth/chat.memberships.readonly", "https://www.googleapis.com/auth/chat.messages.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-chat", provider: "google-chat", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-chat", url: "https://chatmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-chat", "search_messages", "search messages", "risky"),
      tool("google-chat", "list_messages", "list messages", "risky"),
      tool("google-chat", "send_message", "send message", "always"),
    ],
  },

  "google-tasks": {
    id: "google-tasks", name: "Google Tasks (Official)", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official Google Tasks MCP, vendor-hosted GA. Own Google Cloud project + OAuth client, read-only scope by default.",
    endpoint: "https://tasksmcp.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/tasks.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-tasks", provider: "google-tasks", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-tasks", url: "https://tasksmcp.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-tasks", "list_task_lists", "list task lists", "risky"),
      tool("google-tasks", "list_tasks", "list tasks", "risky"),
      tool("google-tasks", "create_task", "create task", "risky"),
      tool("google-tasks", "complete_task", "complete task", "risky"),
      tool("google-tasks", "delete_task", "delete task", "always"),
    ],
  },

  "google-people": {
    id: "google-people", name: "Google People / Contacts (Official)", category: "productivity",
    status: "available", hosting: "remote",
    description: "Official People API MCP, vendor-hosted GA, read-only tools only. Own Google Cloud project + OAuth client; exposes personal contacts and org directory (third-party PII).",
    endpoint: "https://people.googleapis.com/mcp/v1",
    oauthScopes: ["https://www.googleapis.com/auth/directory.readonly", "https://www.googleapis.com/auth/userinfo.profile", "https://www.googleapis.com/auth/contacts.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-people", provider: "google-people", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-people", url: "https://people.googleapis.com/mcp/v1", transport: "http",
    },
    tools: [
      tool("google-people", "get_user_profile", "get user profile", "risky"),
      tool("google-people", "search_contacts", "search contacts", "risky"),
      tool("google-people", "search_directory_people", "search directory people", "risky"),
    ],
  },

  "google-bigquery": {
    id: "google-bigquery", name: "BigQuery (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official BigQuery MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM (roles/mcp.toolUser plus BigQuery roles); execute_sql can run DML/DDL and queries bill the project.",
    endpoint: "https://bigquery.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/bigquery"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-bigquery", provider: "google-bigquery", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-bigquery", url: "https://bigquery.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-bigquery", "list_dataset_ids", "list dataset ids", "risky"),
      tool("google-bigquery", "list_table_ids", "list table ids", "risky"),
      tool("google-bigquery", "execute_sql_readonly", "execute sql readonly", "risky"),
      tool("google-bigquery", "execute_sql", "execute sql", "always"),
      tool("google-bigquery", "cancel_job", "cancel job", "risky"),
    ],
  },

  "google-cloud-storage": {
    id: "google-cloud-storage", name: "Cloud Storage (Official)", category: "storage",
    status: "available", hosting: "remote",
    description: "Official Cloud Storage MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; read-only scope by default.",
    endpoint: "https://storage.googleapis.com/storage/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/devstorage.read_only"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-storage", provider: "google-cloud-storage", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-storage", url: "https://storage.googleapis.com/storage/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-storage", "list_buckets", "list buckets", "risky"),
      tool("google-cloud-storage", "list_objects", "list objects", "risky"),
      tool("google-cloud-storage", "read_object", "read object", "risky"),
      tool("google-cloud-storage", "create_bucket", "create bucket", "risky"),
      tool("google-cloud-storage", "write_text", "write text", "risky"),
      tool("google-cloud-storage", "delete_object", "delete object", "always"),
      tool("google-cloud-storage", "delete_bucket", "delete bucket", "always"),
    ],
  },

  "google-cloud-run": {
    id: "google-cloud-run", name: "Cloud Run (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Cloud Run MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; read-only scope by default, deploys can expose public services and bill runtime.",
    endpoint: "https://run.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/run.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-run", provider: "google-cloud-run", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-run", url: "https://run.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-run", "list_services", "list services", "risky"),
      tool("google-cloud-run", "get_service", "get service", "risky"),
      tool("google-cloud-run", "deploy_service_from_image", "deploy service from image", "always"),
      tool("google-cloud-run", "deploy_service_from_archive", "deploy service from archive", "always"),
      tool("google-cloud-run", "deploy_service_from_file_contents", "deploy service from file contents", "always"),
    ],
  },

  "google-compute-engine": {
    id: "google-compute-engine", name: "Compute Engine (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Compute Engine MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; read-only scope by default, write tools can create/delete/stop VMs and bill GPU capacity.",
    endpoint: "https://compute.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/compute.read-only"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-compute-engine", provider: "google-compute-engine", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-compute-engine", url: "https://compute.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-compute-engine", "list_instances", "list instances", "risky"),
      tool("google-compute-engine", "get_instance", "get instance", "risky"),
      tool("google-compute-engine", "create_instance", "create instance", "always"),
      tool("google-compute-engine", "delete_instance", "delete instance", "always"),
      tool("google-compute-engine", "start_instance", "start instance", "always"),
      tool("google-compute-engine", "stop_instance", "stop instance", "always"),
      tool("google-compute-engine", "reset_instance", "reset instance", "always"),
    ],
  },

  "google-firestore": {
    id: "google-firestore", name: "Firestore (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official Firestore MCP, vendor-hosted (Native mode). Own Google Cloud project, OAuth + IAM with full cloud-platform scope: contain with least-privilege IAM roles. Delete tools are destructive.",
    endpoint: "https://firestore.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-firestore", provider: "google-firestore", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-firestore", url: "https://firestore.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-firestore", "list_documents", "list documents", "risky"),
      tool("google-firestore", "get_document", "get document", "risky"),
      tool("google-firestore", "add_document", "add document", "risky"),
      tool("google-firestore", "update_document", "update document", "risky"),
      tool("google-firestore", "delete_document", "delete document", "always"),
      tool("google-firestore", "delete_database", "delete database", "always"),
      tool("google-firestore", "delete_backup", "delete backup", "always"),
    ],
  },

  "google-cloud-sql": {
    id: "google-cloud-sql", name: "Cloud SQL (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official Cloud SQL MCP, vendor-hosted, read-only toolset endpoint imposed. Own Google Cloud project, OAuth + IAM; full toolset (provisioning, restore, users) is not the default here.",
    endpoint: "https://sqladmin.googleapis.com/mcp/readonly",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-sql", provider: "google-cloud-sql", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-sql", url: "https://sqladmin.googleapis.com/mcp/readonly", transport: "http",
    },
    tools: [
      tool("google-cloud-sql", "list_instances", "list instances", "risky"),
      tool("google-cloud-sql", "get_instance", "get instance", "risky"),
      tool("google-cloud-sql", "execute_sql_readonly", "execute sql readonly", "risky"),
    ],
  },

  "google-gke": {
    id: "google-gke", name: "GKE (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official GKE MCP, vendor-hosted, read-only toolset endpoint imposed. Own Google Cloud project, OAuth + IAM; the default endpoint exposes mutating cluster tools and is not used here.",
    endpoint: "https://container.googleapis.com/mcp/read-only",
    oauthScopes: ["https://www.googleapis.com/auth/container.read-only"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-gke", provider: "google-gke", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-gke", url: "https://container.googleapis.com/mcp/read-only", transport: "http",
    },
    tools: [
      tool("google-gke", "list_clusters", "list clusters", "risky"),
      tool("google-gke", "get_cluster", "get cluster", "risky"),
      tool("google-gke", "list_k8s_resources", "list k8s resources", "risky"),
      tool("google-gke", "get_k8s_resource", "get k8s resource", "risky"),
    ],
  },

  "google-cloud-logging": {
    id: "google-cloud-logging", name: "Cloud Logging (Official)", category: "observability",
    status: "available", hosting: "remote",
    description: "Official Cloud Logging MCP, vendor-hosted, read-only tools. Own Google Cloud project, OAuth + IAM; Google documents admin/write roles, and logs can contain sensitive data.",
    endpoint: "https://logging.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/logging.write"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-logging", provider: "google-cloud-logging", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-logging", url: "https://logging.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-logging", "list_log_entries", "list log entries", "risky"),
      tool("google-cloud-logging", "list_log_names", "list log names", "risky"),
      tool("google-cloud-logging", "list_buckets", "list buckets", "risky"),
      tool("google-cloud-logging", "list_views", "list views", "risky"),
    ],
  },

  "google-cloud-monitoring": {
    id: "google-cloud-monitoring", name: "Cloud Monitoring (Official)", category: "observability",
    status: "available", hosting: "remote",
    description: "Official Cloud Monitoring MCP, vendor-hosted, read-only tools. Own Google Cloud project, OAuth + IAM; Google documents admin/write roles.",
    endpoint: "https://monitoring.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/monitoring.write"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-monitoring", provider: "google-cloud-monitoring", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-monitoring", url: "https://monitoring.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-monitoring", "list_timeseries", "list timeseries", "risky"),
      tool("google-cloud-monitoring", "query_range", "query range", "risky"),
      tool("google-cloud-monitoring", "list_alert_policies", "list alert policies", "risky"),
      tool("google-cloud-monitoring", "list_dashboards", "list dashboards", "risky"),
    ],
  },

  "google-iam": {
    id: "google-iam", name: "IAM (Official)", category: "security",
    status: "available", hosting: "remote",
    description: "Official IAM MCP, vendor-hosted: custom roles and deny policies at project level only. Own Google Cloud project, OAuth + IAM; a wrong deny policy can lock out access.",
    endpoint: "https://iam.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/iam"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-iam", provider: "google-iam", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-iam", url: "https://iam.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-iam", "list_roles", "list roles", "risky"),
      tool("google-iam", "get_role", "get role", "risky"),
      tool("google-iam", "create_role", "create role", "always"),
      tool("google-iam", "update_role", "update role", "always"),
      tool("google-iam", "delete_role", "delete role", "always"),
      tool("google-iam", "create_deny_policy", "create deny policy", "always"),
      tool("google-iam", "delete_deny_policy", "delete deny policy", "always"),
    ],
  },

  "google-pubsub": {
    id: "google-pubsub", name: "Pub/Sub (Official)", category: "messaging",
    status: "available", hosting: "remote",
    description: "Official Pub/Sub MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; publish injects real messages, deletes can drop queued messages. No consume tool.",
    endpoint: "https://pubsub.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/pubsub"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-pubsub", provider: "google-pubsub", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-pubsub", url: "https://pubsub.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-pubsub", "list_topics", "list topics", "risky"),
      tool("google-pubsub", "list_subscriptions", "list subscriptions", "risky"),
      tool("google-pubsub", "publish", "publish", "always"),
      tool("google-pubsub", "create_topic", "create topic", "risky"),
      tool("google-pubsub", "delete_topic", "delete topic", "always"),
      tool("google-pubsub", "delete_subscription", "delete subscription", "always"),
      tool("google-pubsub", "delete_snapshot", "delete snapshot", "always"),
    ],
  },

  "google-maps": {
    id: "google-maps", name: "Google Maps (Official)", category: "location",
    status: "available", hosting: "remote",
    description: "Official Google Maps MCP (Maps Experience agent tools), vendor-hosted, read-only. Own Google Cloud project with billing; calls are billed per request and Pro options cost more. Google Maps attribution required.",
    endpoint: "https://mapstools.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/maps-platform.mapstools"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-maps", provider: "google-maps", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-maps", url: "https://mapstools.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-maps", "search_places", "search places", "risky"),
      tool("google-maps", "compute_routes", "compute routes", "risky"),
      tool("google-maps", "search_along_route", "search along route", "risky"),
      tool("google-maps", "lookup_weather", "lookup weather", "risky"),
      tool("google-maps", "resolve_names", "resolve names", "risky"),
    ],
  },

  "google-alloydb": {
    id: "google-alloydb", name: "AlloyDB (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official AlloyDB MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM with full cloud-platform scope: contain with least-privilege roles. Clusters bill real money; execute_sql can run DDL.",
    endpoint: "https://alloydb.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-alloydb", provider: "google-alloydb", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-alloydb", url: "https://alloydb.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-alloydb", "list_clusters", "list clusters", "risky"),
      tool("google-alloydb", "get_cluster", "get cluster", "risky"),
      tool("google-alloydb", "execute_sql_readonly", "execute sql readonly", "risky"),
      tool("google-alloydb", "execute_sql", "execute sql", "always"),
      tool("google-alloydb", "create_cluster", "create cluster", "always"),
      tool("google-alloydb", "restore_cluster", "restore cluster", "always"),
      tool("google-alloydb", "import_data", "import data", "always"),
      tool("google-alloydb", "export_data", "export data", "always"),
    ],
  },

  "google-spanner": {
    id: "google-spanner", name: "Spanner (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official Spanner MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; instances are costly and schema updates apply live.",
    endpoint: "https://spanner.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/spanner.data"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-spanner", provider: "google-spanner", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-spanner", url: "https://spanner.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-spanner", "list_instances", "list instances", "risky"),
      tool("google-spanner", "list_databases", "list databases", "risky"),
      tool("google-spanner", "execute_sql_readonly", "execute sql readonly", "risky"),
      tool("google-spanner", "execute_sql", "execute sql", "always"),
      tool("google-spanner", "commit", "commit", "always"),
      tool("google-spanner", "update_database_schema", "update database schema", "always"),
      tool("google-spanner", "create_instance", "create instance", "always"),
      tool("google-spanner", "create_database", "create database", "always"),
    ],
  },

  "google-bigtable": {
    id: "google-bigtable", name: "Bigtable Admin (Official)", category: "database",
    status: "available", hosting: "remote",
    description: "Official Bigtable Admin MCP, vendor-hosted: manages instances/tables, does not query data (separate Data endpoint). Own Google Cloud project, OAuth + IAM; deletes are destructive.",
    endpoint: "https://bigtableadmin.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/bigtable.admin"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-bigtable", provider: "google-bigtable", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-bigtable", url: "https://bigtableadmin.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-bigtable", "list_instances", "list instances", "risky"),
      tool("google-bigtable", "list_tables", "list tables", "risky"),
      tool("google-bigtable", "create_instance", "create instance", "always"),
      tool("google-bigtable", "delete_instance", "delete instance", "always"),
      tool("google-bigtable", "create_table", "create table", "always"),
      tool("google-bigtable", "delete_table", "delete table", "always"),
    ],
  },

  "google-cloud-trace": {
    id: "google-cloud-trace", name: "Cloud Trace (Official)", category: "observability",
    status: "available", hosting: "remote",
    description: "Official Cloud Trace MCP, vendor-hosted, read-only. Own Google Cloud project, OAuth + IAM; spans can contain URLs, headers and sensitive attributes.",
    endpoint: "https://cloudtrace.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-trace", provider: "google-cloud-trace", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-trace", url: "https://cloudtrace.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-trace", "list_traces", "list traces", "risky"),
      tool("google-cloud-trace", "get_trace", "get trace", "risky"),
    ],
  },

  "google-error-reporting": {
    id: "google-error-reporting", name: "Error Reporting (Official)", category: "observability",
    status: "available", hosting: "remote",
    description: "Official Error Reporting MCP, vendor-hosted, read-only aggregate stats. Own Google Cloud project, OAuth + IAM; stack traces can leak internals.",
    endpoint: "https://clouderrorreporting.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-error-reporting", provider: "google-error-reporting", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-error-reporting", url: "https://clouderrorreporting.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-error-reporting", "list_group_stats", "list group stats", "risky"),
    ],
  },

  "google-resource-manager": {
    id: "google-resource-manager", name: "Cloud Resource Manager (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Cloud Resource Manager MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM, broad cloud-platform scope only; IAM policy toolsets are Preview and can grant or revoke project/org access.",
    endpoint: "https://cloudresourcemanager.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-resource-manager", provider: "google-resource-manager", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-resource-manager", url: "https://cloudresourcemanager.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-resource-manager", "search_projects", "search projects", "risky"),
      tool("google-resource-manager", "get_project_iam_policy", "get project iam policy", "risky"),
      tool("google-resource-manager", "set_project_iam_policy", "set project iam policy", "always"),
      tool("google-resource-manager", "set_folder_iam_policy", "set folder iam policy", "always"),
      tool("google-resource-manager", "set_organization_iam_policy", "set organization iam policy", "always"),
    ],
  },

  "google-filestore": {
    id: "google-filestore", name: "Filestore (Official)", category: "storage",
    status: "available", hosting: "remote",
    description: "Official Filestore MCP, vendor-hosted: snapshots and backups, no instance create/delete in the reference. Own Google Cloud project, OAuth + IAM; no read-only scope, separate with IAM roles.",
    endpoint: "https://file.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-filer"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-filestore", provider: "google-filestore", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-filestore", url: "https://file.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-filestore", "list_instances", "list instances", "risky"),
      tool("google-filestore", "get_instance", "get instance", "risky"),
      tool("google-filestore", "list_snapshots", "list snapshots", "risky"),
      tool("google-filestore", "create_snapshot", "create snapshot", "always"),
      tool("google-filestore", "create_backup", "create backup", "always"),
    ],
  },

  "google-api-keys": {
    id: "google-api-keys", name: "API Keys (Official)", category: "security",
    status: "available", hosting: "remote",
    description: "Official API Keys MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; can create keys and read existing key strings, so every call needs exact approval.",
    endpoint: "https://apikeys.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/apikeys"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-api-keys", provider: "google-api-keys", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-api-keys", url: "https://apikeys.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-api-keys", "apikeys_list", "apikeys list", "always"),
      tool("google-api-keys", "apikeys_get", "apikeys get", "always"),
      tool("google-api-keys", "apikeys_create", "apikeys create", "always"),
      tool("google-api-keys", "apikeys_update", "apikeys update", "always"),
      tool("google-api-keys", "apikeys_delete", "apikeys delete", "always"),
      tool("google-api-keys", "apikeys_get_key_string", "apikeys get key string", "always"),
    ],
  },

  "google-cloud-quotas": {
    id: "google-cloud-quotas", name: "Cloud Quotas (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Cloud Quotas MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM, read-only scope by default; quota increases remove cost brakes (e.g. GPUs).",
    endpoint: "https://cloudquotas.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloudquotas.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-quotas", provider: "google-cloud-quotas", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-quotas", url: "https://cloudquotas.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-quotas", "get_quota", "get quota", "risky"),
      tool("google-cloud-quotas", "list_quotas", "list quotas", "risky"),
      tool("google-cloud-quotas", "create_quota_preference", "create quota preference", "always"),
      tool("google-cloud-quotas", "update_quota_preference", "update quota preference", "always"),
    ],
  },

  "google-knowledge-catalog": {
    id: "google-knowledge-catalog", name: "Knowledge Catalog / Dataplex (Official)", category: "data",
    status: "available", hosting: "remote",
    description: "Official Knowledge Catalog (Dataplex) MCP, vendor-hosted, read-only metadata search on the base toolset. Own Google Cloud project, OAuth + IAM; exposes schema/lineage metadata, not row data.",
    endpoint: "https://dataplex.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-knowledge-catalog", provider: "google-knowledge-catalog", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-knowledge-catalog", url: "https://dataplex.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-knowledge-catalog", "search_entries", "search entries", "risky"),
      tool("google-knowledge-catalog", "lookup_context", "lookup context", "risky"),
      tool("google-knowledge-catalog", "lookup_entry", "lookup entry", "risky"),
    ],
  },

  "google-dataform": {
    id: "google-dataform", name: "Dataform (Official)", category: "data",
    status: "available", hosting: "remote",
    description: "Official Dataform MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM; can commit/push Git changes and run pipelines that write to BigQuery and bill jobs.",
    endpoint: "https://dataform.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-dataform", provider: "google-dataform", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-dataform", url: "https://dataform.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-dataform", "list_repositories", "list repositories", "risky"),
      tool("google-dataform", "read_repository_file", "read repository file", "risky"),
      tool("google-dataform", "commit_repository_changes", "commit repository changes", "always"),
      tool("google-dataform", "push_git_commits", "push git commits", "always"),
      tool("google-dataform", "create_workflow_invocation", "create workflow invocation", "always"),
      tool("google-dataform", "write_file", "write file", "always"),
      tool("google-dataform", "remove_file", "remove file", "always"),
    ],
  },

  "google-developer-knowledge": {
    id: "google-developer-knowledge", name: "Developer Knowledge (Official)", category: "documentation",
    status: "available", hosting: "remote",
    description: "Official Developer Knowledge MCP, vendor-hosted GA, read-only public Google developer docs. Own Google Cloud project + OAuth client (API key header also documented); answer_query is generative, check citations.",
    endpoint: "https://developerknowledge.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/developerprofiles.readonly"],
    oauthClient: "own",
    defaultApproval: "never",
    accountRequirements: [{
      name: "google-developer-knowledge", provider: "google-developer-knowledge", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-developer-knowledge", url: "https://developerknowledge.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-developer-knowledge", "search_documents", "search documents", "never"),
      tool("google-developer-knowledge", "get_documents", "get documents", "never"),
      tool("google-developer-knowledge", "answer_query", "answer query", "never"),
    ],
  },

  "google-security-operations": {
    id: "google-security-operations", name: "Security Operations / Chronicle (Official)", category: "security",
    status: "planned", hosting: "remote",
    description: "Planned: official Google SecOps MCP is regional-only (chronicle.<region>.rep.googleapis.com) and needs a paid SecOps tenant; per-region endpoint substitution is not supported yet. SOAR actions execute real responses.",
    endpoint: "https://chronicle.<region>.rep.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/chronicle"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-security-operations", provider: "google-security-operations", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-security-operations", url: "https://chronicle.<region>.rep.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-security-operations", "list_cases", "list cases", "risky"),
      tool("google-security-operations", "get_case", "get case", "risky"),
      tool("google-security-operations", "update_case", "update case", "always"),
      tool("google-security-operations", "execute_manual_action", "execute manual action", "always"),
      tool("google-security-operations", "execute_actions", "execute actions", "always"),
    ],
  },

  "google-agent-registry": {
    id: "google-agent-registry", name: "Agent Registry (Official)", category: "ai",
    status: "available", hosting: "remote",
    description: "Official Agent Registry MCP, vendor-hosted. Own Google Cloud governance project, OAuth + IAM; registering agents/endpoints and access bindings is a supply-chain surface.",
    endpoint: "https://agentregistry.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/agentregistry.read-write"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-agent-registry", provider: "google-agent-registry", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-agent-registry", url: "https://agentregistry.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-agent-registry", "search_agents", "search agents", "risky"),
      tool("google-agent-registry", "list_mcp_servers", "list mcp servers", "risky"),
      tool("google-agent-registry", "create_service", "create service", "always"),
      tool("google-agent-registry", "update_service", "update service", "always"),
      tool("google-agent-registry", "delete_service", "delete service", "always"),
      tool("google-agent-registry", "create_binding", "create binding", "always"),
      tool("google-agent-registry", "delete_binding", "delete binding", "always"),
    ],
  },

  "google-cloud-billing": {
    id: "google-cloud-billing", name: "Cloud Billing (Official)", category: "finance",
    status: "available", hosting: "remote",
    description: "Official Cloud Billing MCP, vendor-hosted Preview: billing account structure, IAM policy and price list, no spend/budget tools. Own Google Cloud project, OAuth + IAM; set_iam_policy is economic escalation.",
    endpoint: "https://cloudbilling.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-billing.readonly"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-cloud-billing", provider: "google-cloud-billing", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-billing", url: "https://cloudbilling.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-billing", "list_billing_accounts", "list billing accounts", "risky"),
      tool("google-cloud-billing", "get_project_billing_info", "get project billing info", "risky"),
      tool("google-cloud-billing", "list_skus", "list skus", "risky"),
      tool("google-cloud-billing", "create_billing_account", "create billing account", "always"),
      tool("google-cloud-billing", "move_billing_account", "move billing account", "always"),
      tool("google-cloud-billing", "set_iam_policy", "set iam policy", "always"),
    ],
  },

  "google-backup-dr": {
    id: "google-backup-dr", name: "Backup and DR (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Backup and DR MCP, vendor-hosted. Own Google Cloud project, OAuth + IAM, no read-only scope; a restore can overwrite production data and vaults bill storage.",
    endpoint: "https://backupdr.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-backupdr"],
    oauthClient: "own",
    defaultApproval: "always",
    accountRequirements: [{
      name: "google-backup-dr", provider: "google-backup-dr", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-backup-dr", url: "https://backupdr.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-backup-dr", "list_backup_vaults", "list backup vaults", "risky"),
      tool("google-backup-dr", "list_backups", "list backups", "risky"),
      tool("google-backup-dr", "create_backup_vault", "create backup vault", "always"),
      tool("google-backup-dr", "create_backup_plan", "create backup plan", "always"),
      tool("google-backup-dr", "restore_backup", "restore backup", "always"),
    ],
  },

  "google-cloud-asset": {
    id: "google-cloud-asset", name: "Cloud Asset Inventory (Official)", category: "infrastructure",
    status: "available", hosting: "remote",
    description: "Official Cloud Asset Inventory MCP, vendor-hosted Preview, mostly read-only. Own Google Cloud project, OAuth + IAM; IAM analysis export writes to BigQuery/GCS and can exfiltrate the inventory if the bucket is external.",
    endpoint: "https://cloudasset.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/cloud-platform"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-cloud-asset", provider: "google-cloud-asset", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-cloud-asset", url: "https://cloudasset.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-cloud-asset", "list_assets", "list assets", "risky"),
      tool("google-cloud-asset", "analyze_iam_policy", "analyze iam policy", "risky"),
      tool("google-cloud-asset", "get_iam_policy_analysis_status", "get iam policy analysis status", "risky"),
      tool("google-cloud-asset", "export_iam_analysis_results", "export iam analysis results", "always"),
    ],
  },

  "google-apigee": {
    id: "google-apigee", name: "Apigee API Hub (Official)", category: "api",
    status: "available", hosting: "remote",
    description: "Official Apigee API Hub MCP, vendor-hosted GA (API catalog, not Apigee runtime proxy management). Own Google Cloud project, OAuth + IAM, read-only scope by default.",
    endpoint: "https://apihub.googleapis.com/mcp",
    oauthScopes: ["https://www.googleapis.com/auth/apihub.readonly"],
    oauthClient: "own",
    defaultApproval: "risky",
    accountRequirements: [{
      name: "google-apigee", provider: "google-apigee", authMethod: "oauth", envKeys: [],
      description: "OAuth (own Google Cloud project; Google offers no dynamic client registration)",
    }],
    server: {
      name: "google-apigee", url: "https://apihub.googleapis.com/mcp", transport: "http",
    },
    tools: [
      tool("google-apigee", "search_apis", "search apis", "risky"),
      tool("google-apigee", "get_api", "get api", "risky"),
      tool("google-apigee", "create_api", "create api", "risky"),
      tool("google-apigee", "update_api", "update api", "risky"),
      tool("google-apigee", "delete_api", "delete api", "always"),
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
