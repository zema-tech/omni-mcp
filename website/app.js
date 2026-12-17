/* OmniMCP landing — interactive layer */

const catalog = [
  { id: 'e2b-sandbox', name: 'E2B Sandbox', status: 'integrated', icon: '⌘', desc: 'Cloud desktop & computer-use sandboxes' },
  { id: 'termux', name: 'Termux · Android', status: 'integrated', icon: '▣', desc: 'Bridge to Android device capabilities' },
  { id: 'github', name: 'GitHub', status: 'available', icon: '⌘', desc: 'Repos, issues, PRs and code search' },
  { id: 'discord', name: 'Discord', status: 'available', icon: '◉', desc: 'Messages, channels and guilds' },
  { id: 'notion', name: 'Notion', status: 'available', icon: 'N', desc: 'Pages, databases, blocks and search' },
  { id: 'slack', name: 'Slack', status: 'available', icon: '#', desc: 'Channels, messages and workspace' },
  { id: 'linear', name: 'Linear', status: 'available', icon: '◐', desc: 'Vendor-hosted, read-only OAuth' },
  { id: 'supabase', name: 'Supabase', status: 'available', icon: '⚡', desc: 'Project-scoped, read-only by default' },
  { id: 'vercel', name: 'Vercel', status: 'available', icon: '▲', desc: 'Deployments and project management' },
  { id: 'stripe', name: 'Stripe', status: 'available', icon: '$', desc: 'Payments — sandbox first' },
  { id: 'playwright', name: 'Playwright', status: 'available', icon: '▶', desc: 'Isolated browser automation' },
  { id: 'telegram', name: 'Telegram', status: 'planned', icon: '✈', desc: 'Personal session, read-only default' },
  { id: 'spotify', name: 'Spotify', status: 'planned', icon: '♪', desc: 'Community server from source' },
  { id: 'zendesk', name: 'Zendesk', status: 'planned', icon: 'Z', desc: 'Early Access, per-account URL' },
  { id: 'docker', name: 'Docker', status: 'available', icon: '▣', desc: 'Opt-in — socket is root-equivalent' },
  { id: 'kubernetes', name: 'Kubernetes', status: 'available', icon: '⎈', desc: 'Read-only minimal RBAC identity' },
];

function renderCatalog(filter = 'all') {
  const grid = document.getElementById('catalog-grid');
  if (!grid) return;

  const items = filter === 'all' ? catalog : catalog.filter(c => c.status === filter);

  grid.innerHTML = items.map(c => `
    <article class="catalog-card" data-status="${c.status}">
      <div class="catalog-card-top">
        <div class="catalog-icon">${c.icon}</div>
        <span class="catalog-status status-${c.status}">${c.status}</span>
      </div>
      <h4>${c.name}</h4>
      <p>${c.desc}</p>
    </article>
  `).join('');
}

document.querySelectorAll('.filter').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.filter').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    renderCatalog(btn.dataset.filter);
  });
});

renderCatalog();

const nav = document.getElementById('nav');
window.addEventListener('scroll', () => {
  nav.classList.toggle('scrolled', window.scrollY > 40);
}, { passive: true });

const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.classList.add('visible');
      observer.unobserve(entry.target);
    }
  });
}, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });

document.querySelectorAll('[data-reveal]').forEach(el => observer.observe(el));

document.querySelectorAll('.feature-card').forEach((card, i) => {
  card.style.transitionDelay = `${i * 0.06}s`;
});
