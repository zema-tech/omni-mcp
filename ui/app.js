const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
const state = { health: null, tools: [], selectedTool: null, category: "all", toastTimer: null, activity: [], connections: {}, selectedApp: null };
const pages = {
  overview: ["Overview", "Your MCP control plane"],
  integrations: ["Integration Hub", "Discover and configure integrations"],
  servers: ["MCP Servers", "Universal Connector and live connections"],
  tools: ["Tool Explorer", "Discover and invoke live tools"],
  gateway: ["Gateway", "HTTP and MCP access points"],
  credentials: ["Credentials", "Account links and secret handling"],
  security: ["Security & Policies", "Gateway access and execution boundaries"],
};
const integrations = [
  { id: "e2b-sandbox", name: "E2B Sandbox", category: "system", status: "integrated", hosting: "local", icon: "⌘", description: "Cloud desktop, computer-use and code interpreter sandboxes." },
  { id: "termux", name: "Termux · Android", category: "system", status: "integrated", hosting: "local", icon: "▣", description: "Bridge to Android device capabilities and local workflows." },
  { id: "filesystem", name: "Filesystem", category: "system", status: "available", hosting: "local", icon: "▤", description: "Read, write, search and manage local files." },
  { id: "github", name: "GitHub", category: "development", status: "available", hosting: "local", icon: "⌘", description: "Repositories, issues, pull requests and code search." },
  { id: "discord", name: "Discord", category: "communication", status: "available", hosting: "local", icon: "◉", description: "Messages, channels and guild management." },
  { id: "gmail", name: "Gmail (Community)", category: "email", status: "available", hosting: "local", icon: "✉", description: "Community local server. Official remote: google-gmail." },
  { id: "notion", name: "Notion", category: "productivity", status: "available", hosting: "local", icon: "N", description: "Pages, databases, blocks and search." },
  { id: "slack", name: "Slack", category: "communication", status: "available", hosting: "local", icon: "#", description: "Channels, messages and workspace conversations." },
  { id: "google-drive", name: "Google Drive (Community)", category: "storage", status: "available", hosting: "local", icon: "△", description: "Community local server. Official remote: google-drive-official." },
  { id: "fetch", name: "Fetch", category: "web", status: "available", hosting: "local", icon: "⇩", description: "Fetch a URL as markdown. Private IPs stay blocked." },
  { id: "memory", name: "Memory", category: "ai", status: "available", hosting: "local", icon: "◈", description: "Local knowledge-graph memory. Plaintext storage: no secrets." },
  { id: "brave-search", name: "Brave Search", category: "search", status: "available", hosting: "local", icon: "◎", description: "Web, news, image and local search with a metered API key." },
  { id: "postgresql", name: "PostgreSQL", category: "database", status: "available", hosting: "local", icon: "▦", description: "PostgreSQL via MCP Toolbox. Least-privilege DB role." },
  { id: "sqlite", name: "SQLite", category: "database", status: "available", hosting: "local", icon: "▤", description: "SQLite file via MCP Toolbox. No read-only mode." },
  { id: "redis", name: "Redis", category: "database", status: "available", hosting: "local", icon: "◆", description: "Official Redis server with an ACL-restricted user." },
  { id: "playwright", name: "Playwright", category: "browser", status: "available", hosting: "local", icon: "▶", description: "Isolated browser automation. Opt-in: acts as your profile." },
  { id: "telegram", name: "Telegram", category: "communication", status: "planned", hosting: "local", icon: "✈", description: "Personal-session MTProto server. Opt-in, read-only default, source install." },
  { id: "spotify", name: "Spotify", category: "media", status: "planned", hosting: "local", icon: "♪", description: "Community server from source. Premium and own developer app." },
  { id: "docker", name: "Docker", category: "infrastructure", status: "available", hosting: "local", icon: "▣", description: "Opt-in only: Docker socket access is root-equivalent." },
  { id: "kubernetes", name: "Kubernetes", category: "infrastructure", status: "available", hosting: "local", icon: "⎈", description: "Opt-in with a read-only, minimal-RBAC identity." },
  { id: "sentry", name: "Sentry", category: "development", status: "available", hosting: "local", icon: "◉", description: "Official Sentry MCP via the Sentry CLI." },
  { id: "linear", name: "Linear", category: "productivity", status: "available", hosting: "remote", icon: "◐", description: "Vendor-hosted, read-only endpoint. Connect with OAuth." },
  { id: "google-calendar", name: "Google Calendar", category: "productivity", status: "available", hosting: "remote", icon: "▦", description: "Vendor-hosted. Needs your Google Cloud project and OAuth." },
  { id: "airtable", name: "Airtable", category: "productivity", status: "available", hosting: "remote", icon: "▩", description: "Vendor-hosted, read scopes by default. Connect with OAuth." },
  { id: "supabase", name: "Supabase", category: "database", status: "available", hosting: "remote", icon: "⚡", description: "Vendor-hosted, read-only and project-scoped by default." },
  { id: "vercel", name: "Vercel", category: "development", status: "available", hosting: "remote", icon: "▲", description: "Vendor-hosted, no read-only mode. OAuth needs a CIMD URL." },
  { id: "cloudflare", name: "Cloudflare", category: "infrastructure", status: "available", hosting: "remote", icon: "☁", description: "Vendor-hosted API access. Execute tool always needs approval." },
  { id: "gitlab", name: "GitLab", category: "development", status: "available", hosting: "remote", icon: "◆", description: "Built into the GitLab instance. Connect with OAuth." },
  { id: "jira", name: "Jira", category: "productivity", status: "available", hosting: "remote", icon: "▧", description: "Atlassian-hosted. Delete/manage tools off by default." },
  { id: "todoist", name: "Todoist", category: "productivity", status: "available", hosting: "local", icon: "\u2713", description: "Official local server. Full-rights API key, Node >= 24." },
  { id: "shopify-dev", name: "Shopify Dev", category: "development", status: "available", hosting: "local", icon: "S", description: "Dev docs and schemas only. Does not manage a store." },
  { id: "resend", name: "Resend", category: "email", status: "available", hosting: "local", icon: "\u2709", description: "Official local server. Sends always need approval." },
  { id: "reddit", name: "Reddit", category: "social", status: "available", hosting: "local", icon: "\u25c9", description: "Community, read-first keyless. API expiry declared 2027." },
  { id: "youtube", name: "YouTube", category: "media", status: "planned", hosting: "local", icon: "\u25b6", description: "Planned: needs toolset filtering before it can launch." },
  { id: "mongodb", name: "MongoDB", category: "database", status: "available", hosting: "local", icon: "\u25c6", description: "Official local server, --readOnly imposed." },
  { id: "trello", name: "Trello", category: "productivity", status: "available", hosting: "remote", icon: "\u25a6", description: "Vendor-hosted. Connect with OAuth, read permission." },
  { id: "asana", name: "Asana", category: "productivity", status: "available", hosting: "remote", icon: "\u25ce", description: "Vendor-hosted. Needs a pre-registered MCP app." },
  { id: "clickup", name: "ClickUp", category: "productivity", status: "available", hosting: "remote", icon: "\u25d0", description: "Vendor-hosted. Connect with OAuth." },
  { id: "canva", name: "Canva", category: "design", status: "available", hosting: "remote", icon: "C", description: "Vendor-hosted. Needs a registered Canva app." },
  { id: "hubspot", name: "HubSpot", category: "crm", status: "available", hosting: "remote", icon: "H", description: "Vendor-hosted CRM. Needs an MCP connector in HubSpot." },
  { id: "stripe", name: "Stripe", category: "payments", status: "available", hosting: "remote", icon: "$", description: "Vendor-hosted. Sandbox first; writes always gated." },
  { id: "salesforce", name: "Salesforce", category: "crm", status: "available", hosting: "remote", icon: "\u2601", description: "Vendor-hosted read-only. Enterprise and admin required." },
  { id: "zendesk", name: "Zendesk", category: "support", status: "planned", hosting: "remote", icon: "Z", description: "Planned: Early Access, per-account URL not supported yet." },
  { id: "intercom", name: "Intercom", category: "support", status: "available", hosting: "remote", icon: "\u25cd", description: "Vendor-hosted support data. Connect with OAuth." },
  { id: "mailchimp", name: "Mailchimp", category: "email", status: "available", hosting: "remote", icon: "\u2709", description: "Vendor-hosted. Read on, Write/Send off by default." },
  { id: "twilio-docs", name: "Twilio Docs", category: "development", status: "available", hosting: "remote", icon: "\u260e", description: "Vendor-hosted docs only, no auth. Cannot send SMS." },
  { id: "whatsapp-business", name: "WhatsApp Business", category: "communication", status: "available", hosting: "remote", icon: "\u25c9", description: "Vendor-hosted beta, Business only. Sends always gated." },
  { id: "google-sheets", name: "Google Sheets", category: "productivity", status: "available", hosting: "remote", icon: "\u25a4", description: "Vendor-hosted. Own Google project, readonly scope." },
  { id: "miro", name: "Miro", category: "design", status: "available", hosting: "remote", icon: "M", description: "Vendor-hosted beta. Connect with OAuth, one team." },
  { id: "google-gmail", name: "Gmail (Official)", category: "email", status: "available", hosting: "remote", icon: "\u2709", description: "Official Gmail MCP, vendor-hosted GA." },
  { id: "google-drive-official", name: "Google Drive (Official)", category: "storage", status: "available", hosting: "remote", icon: "\u25b3", description: "Official Google Drive MCP, vendor-hosted GA." },
  { id: "google-docs", name: "Google Docs (Official)", category: "productivity", status: "available", hosting: "remote", icon: "\u25a4", description: "Official Google Docs MCP, vendor-hosted GA." },
  { id: "google-slides", name: "Google Slides (Official)", category: "productivity", status: "available", hosting: "remote", icon: "\u25a4", description: "Official Google Slides MCP, vendor-hosted GA." },
  { id: "google-chat", name: "Google Chat (Official)", category: "communication", status: "available", hosting: "remote", icon: "\u25c9", description: "Official Google Chat MCP, vendor-hosted GA." },
  { id: "google-tasks", name: "Google Tasks (Official)", category: "productivity", status: "available", hosting: "remote", icon: "\u25a4", description: "Official Google Tasks MCP, vendor-hosted GA." },
  { id: "google-people", name: "Google People / Contacts (Official)", category: "productivity", status: "available", hosting: "remote", icon: "\u25a4", description: "Official People API MCP, vendor-hosted GA, read-only tools only." },
  { id: "google-bigquery", name: "BigQuery (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official BigQuery MCP, vendor-hosted." },
  { id: "google-cloud-storage", name: "Cloud Storage (Official)", category: "storage", status: "available", hosting: "remote", icon: "\u25b3", description: "Official Cloud Storage MCP, vendor-hosted." },
  { id: "google-cloud-run", name: "Cloud Run (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Cloud Run MCP, vendor-hosted." },
  { id: "google-compute-engine", name: "Compute Engine (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Compute Engine MCP, vendor-hosted." },
  { id: "google-firestore", name: "Firestore (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official Firestore MCP, vendor-hosted (Native mode)." },
  { id: "google-cloud-sql", name: "Cloud SQL (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official Cloud SQL MCP, vendor-hosted, read-only toolset endpoint imposed." },
  { id: "google-gke", name: "GKE (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official GKE MCP, vendor-hosted, read-only toolset endpoint imposed." },
  { id: "google-cloud-logging", name: "Cloud Logging (Official)", category: "observability", status: "available", hosting: "remote", icon: "\u25ce", description: "Official Cloud Logging MCP, vendor-hosted, read-only tools." },
  { id: "google-cloud-monitoring", name: "Cloud Monitoring (Official)", category: "observability", status: "available", hosting: "remote", icon: "\u25ce", description: "Official Cloud Monitoring MCP, vendor-hosted, read-only tools." },
  { id: "google-iam", name: "IAM (Official)", category: "security", status: "available", hosting: "remote", icon: "\u2b22", description: "Official IAM MCP, vendor-hosted: custom roles and deny policies at project level only." },
  { id: "google-pubsub", name: "Pub/Sub (Official)", category: "messaging", status: "available", hosting: "remote", icon: "\u2709", description: "Official Pub/Sub MCP, vendor-hosted." },
  { id: "google-maps", name: "Google Maps (Official)", category: "location", status: "available", hosting: "remote", icon: "\u25ce", description: "Official Google Maps MCP (Maps Experience agent tools), vendor-hosted, read-only." },
  { id: "google-alloydb", name: "AlloyDB (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official AlloyDB MCP, vendor-hosted." },
  { id: "google-spanner", name: "Spanner (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official Spanner MCP, vendor-hosted." },
  { id: "google-bigtable", name: "Bigtable Admin (Official)", category: "database", status: "available", hosting: "remote", icon: "\u25c6", description: "Official Bigtable Admin MCP, vendor-hosted: manages instances/tables, does not query data (separate Data en..." },
  { id: "google-cloud-trace", name: "Cloud Trace (Official)", category: "observability", status: "available", hosting: "remote", icon: "\u25ce", description: "Official Cloud Trace MCP, vendor-hosted, read-only." },
  { id: "google-error-reporting", name: "Error Reporting (Official)", category: "observability", status: "available", hosting: "remote", icon: "\u25ce", description: "Official Error Reporting MCP, vendor-hosted, read-only aggregate stats." },
  { id: "google-resource-manager", name: "Cloud Resource Manager (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Cloud Resource Manager MCP, vendor-hosted." },
  { id: "google-filestore", name: "Filestore (Official)", category: "storage", status: "available", hosting: "remote", icon: "\u25b3", description: "Official Filestore MCP, vendor-hosted: snapshots and backups, no instance create/delete in the reference." },
  { id: "google-api-keys", name: "API Keys (Official)", category: "security", status: "available", hosting: "remote", icon: "\u2b22", description: "Official API Keys MCP, vendor-hosted." },
  { id: "google-cloud-quotas", name: "Cloud Quotas (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Cloud Quotas MCP, vendor-hosted." },
  { id: "google-knowledge-catalog", name: "Knowledge Catalog / Dataplex (Official)", category: "data", status: "available", hosting: "remote", icon: "\u25a6", description: "Official Knowledge Catalog (Dataplex) MCP, vendor-hosted, read-only metadata search on the base toolset." },
  { id: "google-dataform", name: "Dataform (Official)", category: "data", status: "available", hosting: "remote", icon: "\u25a6", description: "Official Dataform MCP, vendor-hosted." },
  { id: "google-developer-knowledge", name: "Developer Knowledge (Official)", category: "documentation", status: "available", hosting: "remote", icon: "\u2630", description: "Official Developer Knowledge MCP, vendor-hosted GA, read-only public Google developer docs." },
  { id: "google-security-operations", name: "Security Operations / Chronicle (Official)", category: "security", status: "planned", hosting: "remote", icon: "\u2b22", description: "Planned: official Google SecOps MCP is regional-only (chronicle.<region>.rep.googleapis.com) and needs a pa..." },
  { id: "google-agent-registry", name: "Agent Registry (Official)", category: "ai", status: "available", hosting: "remote", icon: "\u25c8", description: "Official Agent Registry MCP, vendor-hosted." },
  { id: "google-cloud-billing", name: "Cloud Billing (Official)", category: "finance", status: "available", hosting: "remote", icon: "$", description: "Official Cloud Billing MCP, vendor-hosted Preview: billing account structure, IAM policy and price list, no..." },
  { id: "google-backup-dr", name: "Backup and DR (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Backup and DR MCP, vendor-hosted." },
  { id: "google-cloud-asset", name: "Cloud Asset Inventory (Official)", category: "infrastructure", status: "available", hosting: "remote", icon: "\u2601", description: "Official Cloud Asset Inventory MCP, vendor-hosted Preview, mostly read-only." },
  { id: "google-apigee", name: "Apigee API Hub (Official)", category: "api", status: "available", hosting: "remote", icon: "\u2b21", description: "Official Apigee API Hub MCP, vendor-hosted GA (API catalog, not Apigee runtime proxy management)." },
];
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function headers() {
  const result = { Accept: "application/json" };
  const key = $("#api-key")?.value.trim();
  if (key) result.Authorization = "Bearer " + key;
  return result;
}
async function api(path, options = {}) {
  const response = await fetch(path, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  const bodyText = await response.text();
  let body;
  try { body = bodyText ? JSON.parse(bodyText) : {}; } catch { body = { raw: bodyText }; }
  if (!response.ok) {
    const error = new Error(body.error || response.statusText || "Request failed");
    error.status = response.status;
    throw error;
  }
  return body;
}
function logActivity(symbol, label, detail, ok = true) {
  state.activity.unshift({ symbol, label, detail, ok, time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }) });
  state.activity = state.activity.slice(0, 8);
  $("#activity-list").innerHTML = state.activity.map((item) => '<div class="server-row"><span class="server-symbol">' + escapeHTML(item.symbol) + '</span><span class="server-row-copy"><strong>' + escapeHTML(item.label) + '</strong><small>' + escapeHTML(item.time + " · " + item.detail) + '</small></span><span class="server-state">' + (item.ok ? "OK" : "ERROR") + '</span></div>').join("");
}
function toast(message, error = false) {
  const element = $("#toast");
  element.textContent = message;
  element.classList.toggle("error", error);
  element.classList.add("show");
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => element.classList.remove("show"), 2600);
}
async function copyText(value) {
  try {
    if (navigator.clipboard && window.isSecureContext) await navigator.clipboard.writeText(value);
    else {
      const area = document.createElement("textarea");
      area.value = value;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.append(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    toast("Copied to clipboard");
  } catch { toast("Unable to access clipboard", true); }
}
function goTo(name) {
  if (!pages[name]) name = "overview";
  $$(".view").forEach((view) => view.classList.toggle("active", view.id === "view-" + name));
  $$(".nav-item").forEach((item) => item.classList.toggle("active", item.dataset.view === name));
  $("#breadcrumb-current").textContent = pages[name][0];
  document.title = "Omni-MCP · " + pages[name][0];
  history.replaceState(null, "", "#" + name);
  if (name === "tools") loadTools();
  if (name === "overview" || name === "gateway" || name === "servers") loadHealth();
}
function setGatewayState(health, error) {
  const dot = $("#sidebar-dot");
  const online = !!health?.running;
  dot.classList.toggle("online", online);
  dot.classList.toggle("offline", !online && !!error);
  $("#sidebar-status").textContent = online ? "Gateway online" : error ? "Gateway unavailable" : "Gateway offline";
  $("#sidebar-url").textContent = health?.url || window.location.host;
  $("#metric-health").textContent = online ? "Online" : error ? "Offline" : "Stopped";
  $("#metric-health-dot").className = "metric-dot " + (online ? "online" : "offline");
  $("#metric-health-note").textContent = online ? "Gateway is responding" : (error || "No active gateway");
  $("#metric-servers").textContent = Array.isArray(health?.servers) ? health.servers.length : "—";
  $("#metric-server-note").textContent = Array.isArray(health?.servers) && health.servers.length ? "Connected to gateway" : "No connected servers";
  $("#metric-tools").textContent = Number.isFinite(health?.toolCount) ? health.toolCount : "—";
  $("#metric-auth").textContent = health ? (health.authRequired ? "Protected" : "Open") : "—";
  $("#metric-auth-note").textContent = health ? (health.authRequired ? "API key required for API routes" : "No API key configured") : "Authentication state";
  $("#gateway-live-label").textContent = online ? "Gateway responding" : "Gateway unavailable";
  $("#server-live-label").textContent = online ? "Runtime connected" : "Runtime unavailable";
  $("#security-auth-title").textContent = health ? (health.authRequired ? "API key protection enabled" : "No API key configured") : "Authentication unknown";
  $("#security-auth-copy").textContent = health ? (health.authRequired ? "Protected routes require a Bearer token or X-Api-Key header." : "The gateway currently accepts API requests without a key. Configure OMNIMCP_GATEWAY_KEY to protect it.") : "The gateway health endpoint could not be reached.";
  $("#security-auth-foot").textContent = health ? (health.authRequired ? "AUTH REQUIRED" : "AUTH NOT REQUIRED") : "STATUS UNKNOWN";
  $("#gateway-base-url").textContent = health?.url || window.location.origin;
  $("#health-json").textContent = health ? JSON.stringify(health, null, 2) : (error || "No health data available.");
  $("#last-updated").textContent = "Last sync · " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  renderServers(health?.servers || []);
}
function renderServers(servers) {
  const html = servers.length ? servers.map((name) => '<div class="server-row"><span class="server-symbol">⌘</span><span class="server-row-copy"><strong>' + escapeHTML(name) + '</strong><small>Connected MCP server</small></span><span class="server-state">CONNECTED</span></div>').join("") : '<div class="empty-state compact"><span class="empty-symbol">⌘</span><strong>No connected servers</strong><p>Register a connector and start a session to see it here.</p></div>';
  $("#overview-servers").innerHTML = html;
  $("#server-list").innerHTML = html;
  $("#server-connected-count").textContent = servers.length;
}
async function loadHealth() {
  try {
    const health = await api("/health");
    state.health = health;
    setGatewayState(health, null);
  } catch (error) {
    state.health = null;
    setGatewayState(null, error.message);
  }
}
function connectedIntegration(id) {
  return (state.health?.servers || []).some((server) => String(server).toLowerCase() === id.toLowerCase());
}
function renderIntegrations() {
  const query = $("#integration-search").value.trim().toLowerCase();
  const list = integrations.filter((item) => (state.category === "all" || item.category === state.category) && (!query || [item.id, item.name, item.category, item.description].join(" ").toLowerCase().includes(query)));
  $("#catalog-count").textContent = list.length;
  $("#integration-grid").innerHTML = list.map((item) => {
    const connected = connectedIntegration(item.id);
    const linked = !!connectionFor(item.id)?.linked;
    const status = connected ? "CONNECTED" : linked ? "LINKED" : item.status === "integrated" ? "INTEGRATED" : item.status === "planned" ? "PLANNED" : "AVAILABLE";
    const statusClass = connected || linked ? "connected" : item.status;
    return '<article class="integration-card"><div class="integration-card-top"><span class="app-logo">' + escapeHTML(item.icon) + '</span><span class="app-status ' + statusClass + '">' + status + '</span></div><h3>' + escapeHTML(item.name) + '</h3><p>' + escapeHTML(item.description) + '</p><div class="integration-card-foot"><span>' + escapeHTML(item.category.toUpperCase() + " · " + (item.hosting || "local").toUpperCase()) + '</span><button type="button" data-connect-app="' + escapeHTML(item.id) + '">' + (linked || connected ? "Gestisci" : "Collega") + ' ↗</button></div></article>';
  }).join("") || '<div class="empty-state"><strong>No integrations found</strong><p>Try a different search or category.</p></div>';
}

async function loadConnections() {
  try {
    const data = await api("/connections");
    state.connections = Object.fromEntries((data.connections || []).map((c) => [c.appId, c]));
  } catch { state.connections = {}; }
  renderIntegrations();
  if (state.selectedApp) renderConnectPanel(state.selectedApp);
}
function connectionFor(id) { return state.connections[id]; }
function renderConnectPanel(id) {
  const panel = $("#connect-panel");
  const item = integrations.find((i) => i.id === id);
  const conn = connectionFor(id);
  if (!item || !conn) {
    panel.classList.add("hidden");
    panel.innerHTML = '<div class="empty-state compact"><strong>Gateway non raggiungibile</strong><p>Inserisci la chiave del gateway nella barra in alto, poi riprova: il pannello di collegamento legge lo stato da /connections.</p></div>';
    if (item) panel.classList.remove("hidden");
    return;
  }
  state.selectedApp = id;
  const envKeys = [...new Set((conn.requirements || []).flatMap((r) => r.envKeys || []))];
  const saved = new Set(conn.credentialKeys || []);
  const last = conn.lastTest;
  const statusLine = conn.linked
    ? "Collegato" + (conn.expiresAt ? " · token scade " + new Date(conn.expiresAt).toLocaleString() : "")
    : "Non collegato";
  const testLine = last
    ? (last.ok ? "Ultima prova: riuscita, " + last.toolCount + " tool (" + (last.tools || []).slice(0, 8).join(", ") + ")" : "Ultima prova: fallita — " + last.error)
    : "Nessuna prova di connessione ancora: la prova fa solo initialize + tools/list, non chiama mai un tool.";
  let body = "";
  if (conn.authKind === "oauth") {
    body =
      '<p class="connect-note">Login OAuth dal browser. Controlla bene <strong>con quale account</strong> stai autorizzando nella pagina del provider: per le prove usa un account secondario. Scope richiesti: <code>' + escapeHTML((conn.oauthScopes || []).join(" ") || "preset del provider") + '</code>.</p>' +
      (conn.oauthClient === "own" ? '<label class="field-label">Client ID OAuth (tuo progetto)</label><input class="form-input" id="connect-client-id" autocomplete="off"><label class="field-label">Client secret</label><input class="form-input" id="connect-client-secret" type="password" autocomplete="off">' : '') +
      (conn.oauthClient === "cimd" ? '<p class="connect-note">Questo provider richiede un Client ID Metadata Document: imposta OMNIMCP_OAUTH_CLIENT_METADATA_URL sul gateway prima di collegare.</p>' : '') +
      '<details class="connect-details"><summary>Il provider non supporta la registrazione automatica?</summary><label class="field-label">Client ID proprio</label><input class="form-input" id="connect-client-id-alt" autocomplete="off"><label class="field-label">Client secret</label><input class="form-input" id="connect-client-secret-alt" type="password" autocomplete="off"></details>' +
      '<button type="button" class="button button-primary full-width" data-connect-action="oauth">' + (conn.linked ? "Riautorizza con OAuth" : "Collega con OAuth") + ' <span>↗</span></button>';
  } else if (envKeys.length) {
    body = envKeys.map((key) =>
      '<label class="field-label" for="connect-env-' + escapeHTML(key) + '">' + escapeHTML(key) + (saved.has(key) ? ' <small>già salvata cifrata — lascia vuoto per tenerla</small>' : '') + '</label>' +
      '<input class="form-input" id="connect-env-' + escapeHTML(key) + '" data-env-key="' + escapeHTML(key) + '" type="password" autocomplete="off" spellcheck="false" placeholder="' + (saved.has(key) ? "••••••••" : "Incolla il valore") + '">'
    ).join("") +
      '<p class="connect-note">I valori vanno solo al gateway locale, vengono salvati cifrati (AES-256-GCM) e non vengono mai restituiti a questa pagina.</p>' +
      '<button type="button" class="button button-primary full-width" data-connect-action="api-key">' + (conn.status === "planned" ? "Salva credenziali" : "Salva e prova connessione") + '</button>';
  } else {
    body = '<p class="connect-note">Questo server non richiede credenziali: puoi provare subito la connessione.</p>' +
      '<button type="button" class="button button-primary full-width" data-connect-action="test">Prova connessione</button>';
  }
  if (conn.optIn) {
    body += '<label class="connect-confirm"><input type="checkbox" id="connect-optin"> Capisco: questo server è opt-in (pericoloso o sessione personale) e confermo di avviarlo per la prova.</label>';
  }
  if (conn.status === "planned") {
    body += '<p class="connect-note">Installazione da sorgente: puoi salvare le credenziali, ma OmniMCP non può ancora avviare questo server.</p>';
  }
  panel.innerHTML =
    '<div class="panel-heading"><div><span class="section-kicker">COLLEGA SERVER</span><h3>' + escapeHTML(conn.name) + '</h3></div>' +
    '<span class="app-status ' + (conn.linked ? "connected" : conn.status) + '">' + escapeHTML(statusLine.toUpperCase()) + '</span></div>' +
    '<p class="connect-desc">' + escapeHTML(conn.description) + '</p>' +
    '<p class="connect-meta">' + escapeHTML(conn.hosting.toUpperCase() + " · " + conn.authKind.toUpperCase() + (conn.endpoint ? " · " + conn.endpoint : "")) + '</p>' +
    body +
    '<p class="connect-test" id="connect-test-line">' + escapeHTML(testLine) + '</p>' +
    '<div class="connect-actions">' +
    (conn.linked ? '<button type="button" class="button button-outline" data-connect-action="test">Prova connessione</button><button type="button" class="button button-quiet" data-connect-action="disconnect">Scollega e cancella segreti</button>' : '') +
    '<button type="button" class="button button-quiet" data-connect-action="close">Chiudi</button></div>';
  panel.classList.remove("hidden");
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
}
async function connectAction(action) {
  const id = state.selectedApp;
  if (!id) return;
  const confirmOptIn = !!$("#connect-optin")?.checked;
  try {
    if (action === "close") { $("#connect-panel").classList.add("hidden"); state.selectedApp = null; return; }
    if (action === "oauth") {
      const clientId = ($("#connect-client-id")?.value || $("#connect-client-id-alt")?.value || "").trim();
      const clientSecret = ($("#connect-client-secret")?.value || $("#connect-client-secret-alt")?.value || "").trim();
      const data = await api("/connections/" + encodeURIComponent(id) + "/oauth/start", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: clientId || undefined, clientSecret: clientSecret || undefined }),
      });
      if (data.authorizationUrl) { window.location.href = data.authorizationUrl; return; }
      toast(data.test?.ok ? "Collegato: " + data.test.toolCount + " tool" : "Autorizzato, prova da rifare");
    } else if (action === "api-key") {
      const secrets = {};
      $$("[data-env-key]").forEach((input) => { if (input.value.trim()) secrets[input.dataset.envKey] = input.value.trim(); input.value = ""; });
      const data = await api("/connections/" + encodeURIComponent(id) + "/api-key", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ secrets, confirmOptIn }),
      });
      toast(data.test?.ok ? "Collegato: " + data.test.toolCount + " tool" : "Salvato cifrato. Prova: " + (data.test?.error || "da rifare"), !data.test?.ok);
      logActivity("▦", id, data.test?.ok ? "Connection probe ok" : "Credentials saved, probe failed", !!data.test?.ok);
    } else if (action === "test") {
      const data = await api("/connections/" + encodeURIComponent(id) + "/test", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmOptIn }),
      });
      toast(data.test?.ok ? "Connessione ok: " + data.test.toolCount + " tool" : "Prova fallita: " + data.test?.error, !data.test?.ok);
    } else if (action === "disconnect") {
      await api("/connections/" + encodeURIComponent(id) + "/disconnect", { method: "POST" });
      toast("Scollegato: segreti cancellati");
      logActivity("▦", id, "Disconnected, secrets deleted");
    }
    await loadConnections();
    await loadHealth();
    renderIntegrations();
  } catch (error) {
    toast(error.message, true);
    const line = $("#connect-test-line");
    if (line) line.textContent = error.message;
  }
}
function shellQuote(value) { return "'" + String(value).replace(/'/g, "'\\''") + "'"; }
function makeLocalCommand() {
  const name = $("#local-name").value.trim();
  const command = $("#local-command").value.trim();
  const args = $("#local-args").value.split(",").map((part) => part.trim()).filter(Boolean);
  if (!name || !command) { toast("Enter a connector name and command", true); return; }
  const result = "omnimcp connectors add-local --name " + shellQuote(name) + " --command " + shellQuote(command) + (args.length ? " --args " + shellQuote(args.join(",")) : "");
  $("#local-command-preview").textContent = result;
  $("#local-command-preview").classList.remove("hidden");
  copyText(result);
}
function makeRemoteCommand() {
  const name = $("#remote-name").value.trim();
  const url = $("#remote-url").value.trim();
  if (!name || !url) { toast("Enter a connector name and URL", true); return; }
  try { const parsed = new URL(url); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error("Invalid protocol"); }
  catch { toast("Enter a valid HTTP or HTTPS URL", true); return; }
  const result = "omnimcp connectors add-remote --name " + shellQuote(name) + " --url " + shellQuote(url);
  $("#remote-command-preview").textContent = result;
  $("#remote-command-preview").classList.remove("hidden");
  copyText(result);
}
async function loadTools() {
  const list = $("#tool-list");
  try {
    const data = await api("/tools");
    state.tools = Array.isArray(data.tools) ? data.tools : [];
    $("#tools-total").textContent = state.tools.length;
    $("#nav-tool-count").textContent = state.tools.length;
    renderToolList();
    if (state.selectedTool) {
      const current = state.tools.find((tool) => (tool.qualifiedName || tool.name) === (state.selectedTool.qualifiedName || state.selectedTool.name));
      if (current) selectTool(current);
      else clearSelectedTool();
    }
  } catch (error) {
    state.tools = [];
    $("#tools-total").textContent = "—";
    $("#nav-tool-count").textContent = "!";
    list.innerHTML = '<div class="empty-state"><span class="empty-symbol">⟡</span><strong>' + (error.status === 401 ? "API key required" : "Unable to load tools") + '</strong><p>' + escapeHTML(error.message) + '</p><p>Enter the gateway key in the top bar, then refresh.</p></div>';
    clearSelectedTool();
  }
}
function renderToolList() {
  const query = $("#tool-search").value.trim().toLowerCase();
  const list = state.tools.filter((tool) => [tool.qualifiedName, tool.name, tool.server, tool.description].join(" ").toLowerCase().includes(query));
  $("#tool-list").innerHTML = list.map((tool) => {
    const name = tool.qualifiedName || tool.name;
    const selected = state.selectedTool && (state.selectedTool.qualifiedName || state.selectedTool.name) === name;
    return '<button type="button" class="tool-list-item ' + (selected ? "selected" : "") + '" data-tool-name="' + escapeHTML(name) + '"><span class="tool-list-symbol">⟡</span><span class="tool-list-copy"><strong>' + escapeHTML(name) + '</strong><small>' + escapeHTML(tool.server || "Unknown server") + '</small></span><span class="tool-list-arrow">›</span></button>';
  }).join("") || '<div class="empty-state compact"><strong>No matching tools</strong><p>Check the filter or connect an MCP server.</p></div>';
}
function clearSelectedTool() {
  state.selectedTool = null;
  $("#selected-tool-name").textContent = "Select a tool";
  $("#selected-tool-server").textContent = "NO SELECTION";
  $("#selected-tool-description").textContent = "Choose a tool from the list to inspect its schema and prepare a call.";
  $("#tool-schema").textContent = "Select a tool to view its input schema.";
  $("#execute-args").value = "{}";
  $("#execute-tool").disabled = true;
  $("#copy-schema").disabled = true;
  $("#execute-result").classList.add("hidden");
}
function selectTool(tool) {
  state.selectedTool = tool;
  const name = tool.qualifiedName || tool.name;
  $("#selected-tool-name").textContent = name;
  $("#selected-tool-server").textContent = tool.server || "LIVE TOOL";
  $("#selected-tool-description").textContent = tool.description || "No description supplied by this MCP server.";
  $("#tool-schema").textContent = JSON.stringify(tool.inputSchema || { type: "object", properties: {} }, null, 2);
  $("#execute-args").value = "{}";
  $("#execute-tool").disabled = false;
  $("#copy-schema").disabled = false;
  $("#execute-result").classList.add("hidden");
  renderToolList();
}
async function executeSelectedTool() {
  if (!state.selectedTool) return;
  let args;
  try { args = JSON.parse($("#execute-args").value || "{}"); }
  catch { toast("Arguments must be valid JSON", true); return; }
  if (!args || Array.isArray(args) || typeof args !== "object") { toast("Arguments must be a JSON object", true); return; }
  const button = $("#execute-tool");
  const output = $("#execute-result");
  button.disabled = true;
  button.textContent = "Running…";
  output.classList.remove("hidden");
  output.textContent = "Waiting for gateway response…";
  const name = state.selectedTool.qualifiedName || state.selectedTool.name;
  try {
    const result = await api("/execute", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool: name, arguments: args }) });
    output.textContent = JSON.stringify(result, null, 2);
    logActivity("⟡", name, "Tool executed via POST /execute");
  } catch (error) {
    output.textContent = JSON.stringify({ error: error.message, status: error.status || null }, null, 2);
    logActivity("⟡", name, error.message, false);
  } finally {
    button.disabled = false;
    button.innerHTML = 'Run tool <span>→</span>';
  }
}
function bindEvents() {
  $$("[data-view]").forEach((button) => button.addEventListener("click", () => goTo(button.dataset.view)));
  $$("[data-jump]").forEach((button) => button.addEventListener("click", () => goTo(button.dataset.jump)));
  $("#refresh-button").addEventListener("click", async () => { await loadHealth(); await loadTools(); await loadConnections(); renderIntegrations(); logActivity("↻", "Runtime refreshed", state.health ? state.tools.length + " tools discovered" : "Gateway unavailable", !!state.health); toast("Runtime refreshed"); });
  $("#servers-refresh").addEventListener("click", loadHealth);
  $("#integration-search").addEventListener("input", renderIntegrations);
  $$("#integration-filters [data-category]").forEach((button) => button.addEventListener("click", () => {
    state.category = button.dataset.category;
    $$("#integration-filters [data-category]").forEach((item) => item.classList.toggle("active", item === button));
    renderIntegrations();
  }));
  $("#integration-grid").addEventListener("click", (event) => {
    const button = event.target.closest("[data-connect-app]");
    if (!button) return;
    state.selectedApp = button.dataset.connectApp;
    renderConnectPanel(state.selectedApp);
  });
  $("#connect-panel").addEventListener("click", (event) => {
    const button = event.target.closest("[data-connect-action]");
    if (button) connectAction(button.dataset.connectAction);
  });
  $("#make-local-command").addEventListener("click", makeLocalCommand);
  $("#make-remote-command").addEventListener("click", makeRemoteCommand);
  $("#tool-search").addEventListener("input", renderToolList);
  $("#tool-list").addEventListener("click", (event) => {
    const button = event.target.closest("[data-tool-name]");
    if (!button) return;
    const tool = state.tools.find((item) => (item.qualifiedName || item.name) === button.dataset.toolName);
    if (tool) selectTool(tool);
  });
  $("#execute-tool").addEventListener("click", executeSelectedTool);
  $("#copy-schema").addEventListener("click", () => { if (state.selectedTool) copyText(JSON.stringify(state.selectedTool.inputSchema || {}, null, 2)); });
  $("#copy-health").addEventListener("click", () => { if (state.health) copyText(JSON.stringify(state.health, null, 2)); });
  $("#toggle-key").addEventListener("click", () => { const input = $("#api-key"); input.type = input.type === "password" ? "text" : "password"; });
  $("#api-key").addEventListener("keydown", (event) => { if (event.key === "Enter") { loadTools(); loadConnections(); toast("Refreshing authenticated tools"); } });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-copy]");
    if (button) copyText(button.dataset.copy);
    const targetButton = event.target.closest("[data-copy-target]");
    if (targetButton) { const target = $("#" + targetButton.dataset.copyTarget); if (target) copyText(target.textContent); }
  });
  window.addEventListener("hashchange", () => goTo(location.hash.slice(1)));
}
async function init() {
  bindEvents();
  renderIntegrations();
  goTo(location.hash.slice(1) || "overview");
  await loadHealth();
  await loadTools();
  await loadConnections();
  renderIntegrations();
}
init();
