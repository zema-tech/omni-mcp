const meta = {
  home: ["Home", "Panoramica del tuo hub MCP"],
  apps: ["Apps", "Catalogo integrazioni e stato"],
  tools: ["Tools", "Tool live dal gateway"],
  accounts: ["Accounts", "Credenziali isolate per utente"],
  connectors: ["Connectors", "Server locali e remoti"],
  session: ["Session", "Sessione avviata da host"],
  gateway: ["Gateway", "Endpoint HTTP e MCP JSON-RPC"],
  approvals: ["Approvals", "Policy e conferme"],
  execute: ["Execute", "Chiama un tool subito"],
};

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];

function headers() {
  const h = { Accept: "application/json" };
  const key = $("#api-key")?.value?.trim();
  if (key) h.Authorization = `Bearer ${key}`;
  return h;
}

async function api(path, opts = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: { ...headers(), ...(opts.headers || {}) },
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) throw new Error(data.error || res.statusText || text);
  return data;
}

function setView(name) {
  $$(".view").forEach((v) => v.classList.remove("active"));
  $$(".nav-btn").forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  const el = $(`#view-${name}`);
  if (el) el.classList.add("active");
  const [t, s] = meta[name] || [name, ""];
  $("#view-title").textContent = t;
  $("#view-sub").textContent = s;
  history.replaceState(null, "", `#${name}`);
}

async function loadHealth() {
  try {
    const h = await api("/health");
    $("#stat-health").textContent = h.running ? "online" : "off";
    $("#stat-servers").textContent = (h.servers || []).length;
    $("#stat-tools").textContent = h.toolCount ?? "—";
    $("#stat-auth").textContent = h.authRequired ? "required" : "open";
    $("#gateway-json").textContent = JSON.stringify(h, null, 2);
    $("#session-chip").textContent = (h.servers || []).join(", ") || "no servers";
    const pill = $("#status-pill");
    pill.textContent = h.running ? "● online" : "● offline";
    pill.className = "pill" + (h.running ? "" : " bad");

    $("#session-kv").innerHTML = `
      <div><span>URL</span><span>${h.url || location.origin}</span></div>
      <div><span>MCP</span><span>${h.mcpUrl || location.origin + "/mcp"}</span></div>
      <div><span>Servers</span><span>${(h.servers || []).join(", ") || "—"}</span></div>
      <div><span>Tools</span><span>${h.toolCount ?? 0}</span></div>
      <div><span>Auth</span><span>${h.authRequired ? "yes" : "no"}</span></div>
    `;
  } catch (e) {
    $("#status-pill").textContent = "● error";
    $("#status-pill").className = "pill bad";
    $("#stat-health").textContent = "error";
  }
}

const CATALOG = [
  { id: "github", name: "GitHub", category: "development", description: "Repo, issue, PR e code search", tools: 9 },
  { id: "discord", name: "Discord", category: "communication", description: "Messaggi, canali e guild", tools: 5 },
  { id: "gmail", name: "Gmail", category: "email", description: "Leggi e invia email", tools: 6 },
  { id: "notion", name: "Notion", category: "productivity", description: "Pagine e database", tools: 6 },
  { id: "slack", name: "Slack", category: "communication", description: "Canali e messaggi", tools: 7 },
  { id: "google-drive", name: "Google Drive", category: "storage", description: "File Drive", tools: 6 },
  { id: "e2b-sandbox", name: "E2B Sandbox", category: "system", description: "Desktop e code interpreter", tools: 8 },
  { id: "termux", name: "Termux", category: "system", description: "Android device bridge", tools: 9 },
  { id: "filesystem", name: "Filesystem", category: "system", description: "File locali", tools: 4 },
];

function renderApps(q = "") {
  const query = q.toLowerCase();
  const list = CATALOG.filter(
    (a) =>
      !query ||
      a.id.includes(query) ||
      a.name.toLowerCase().includes(query) ||
      a.category.includes(query) ||
      a.description.toLowerCase().includes(query),
  );
  $("#apps-grid").innerHTML = list
    .map(
      (a) => `
    <article class="card glass app-card">
      <h3>${a.name}</h3>
      <p class="muted" style="margin:0;font-size:13px">${a.description}</p>
      <div class="meta">
        <span class="tag">${a.category}</span>
        <span class="tag ok">${a.tools} tools</span>
        <span class="tag">${a.id}</span>
      </div>
    </article>`,
    )
    .join("");
}

async function loadTools() {
  try {
    const data = await api("/tools");
    const tools = data.tools || [];
    const q = ($("#tools-q")?.value || "").toLowerCase();
    const filtered = tools.filter(
      (t) =>
        !q ||
        t.name.toLowerCase().includes(q) ||
        (t.server || "").toLowerCase().includes(q) ||
        (t.description || "").toLowerCase().includes(q),
    );
    $("#tools-body").innerHTML = filtered
      .map(
        (t) => `
      <tr>
        <td><code>${t.qualifiedName || t.name}</code></td>
        <td>${t.server || "—"}</td>
        <td class="muted">${t.description || ""}</td>
      </tr>`,
      )
      .join("") || `<tr><td colspan="3" class="muted">Nessun tool connesso. Avvia host con --apps e --connect.</td></tr>`;

    $("#tool-names").innerHTML = tools
      .map((t) => `<option value="${t.qualifiedName || t.name}"></option>`)
      .join("");
  } catch (e) {
    $("#tools-body").innerHTML = `<tr><td colspan="3" class="muted">${e.message}</td></tr>`;
  }
}

async function executeTool() {
  const tool = $("#ex-tool").value.trim();
  let args = {};
  const raw = $("#ex-args").value.trim();
  if (raw) {
    try { args = JSON.parse(raw); }
    catch { $("#ex-out").textContent = "JSON args non valido"; return; }
  }
  $("#ex-out").textContent = "…";
  try {
    const data = await api("/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tool, arguments: args }),
    });
    $("#ex-out").textContent = JSON.stringify(data, null, 2);
  } catch (e) {
    $("#ex-out").textContent = String(e.message || e);
  }
}

function bind() {
  $$(".nav-btn").forEach((b) => b.addEventListener("click", () => {
    setView(b.dataset.view);
    if (b.dataset.view === "tools") loadTools();
    if (b.dataset.view === "gateway" || b.dataset.view === "session" || b.dataset.view === "home") loadHealth();
  }));
  $$(".jump").forEach((b) => b.addEventListener("click", () => {
    setView(b.dataset.jump);
    if (b.dataset.jump === "gateway") loadHealth();
  }));
  $("#btn-refresh")?.addEventListener("click", () => {
    loadHealth();
    loadTools();
    renderApps($("#apps-q")?.value || "");
  });
  $("#apps-q")?.addEventListener("input", (e) => renderApps(e.target.value));
  $("#tools-q")?.addEventListener("input", () => loadTools());
  $("#btn-exec")?.addEventListener("click", executeTool);
  $("#btn-link")?.addEventListener("click", () => {
    alert("Per collegare account in modo persistente usa la CLI:\n\nomnimcp link <provider> --user local --secret KEY=value");
  });
  $("#btn-local")?.addEventListener("click", () => {
    alert("Persistenza connector via CLI:\n\nomnimcp connectors add-local --name … --command …");
  });
  $("#btn-remote")?.addEventListener("click", () => {
    alert("Persistenza connector via CLI:\n\nomnimcp connectors add-remote --name … --url …");
  });
}

const initial = location.hash.replace("#", "") || "home";
bind();
setView(meta[initial] ? initial : "home");
renderApps();
loadHealth();
loadTools();
