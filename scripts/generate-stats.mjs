// Generates themed stats cards (dist/stats.svg, dist/languages.svg) for the profile README.
// Runs in GitHub Actions (uses GITHUB_TOKEN when present) or locally without a token.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const USER = process.env.GH_USER || "AhmetCODE32";
const OUT = process.argv[2] || "dist";
const TOKEN = process.env.GITHUB_TOKEN || "";

// Languages that come from project boilerplate (e.g. Flutter platform runners), not real work.
const IGNORE = new Set(["CMake", "C++", "C", "Swift", "Objective-C", "Batchfile", "Makefile", "Dockerfile", "Procfile"]);
const COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", Dart: "#00b4ab", Java: "#b07219", Kotlin: "#a97bff",
  HTML: "#e34c26", CSS: "#663399", SCSS: "#c6538c", Python: "#3572a5", Shell: "#89e051", "C#": "#178600",
  Vue: "#41b883", Svelte: "#ff3e00", Go: "#00add8", Rust: "#dea584", Lua: "#000080", GDScript: "#355570",
};

const headers = { "User-Agent": "profile-stats-generator", Accept: "application/vnd.github+json" };
if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;

async function api(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

async function contributionsLastYear() {
  if (TOKEN) {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({
        query: `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions}}}}`,
        variables: { login: USER },
      }),
    });
    const json = await res.json();
    const n = json?.data?.user?.contributionsCollection?.contributionCalendar?.totalContributions;
    if (typeof n === "number") return n;
  }
  // Fallback: the public contributions page.
  const html = await (await fetch(`https://github.com/users/${USER}/contributions`, { headers: { "User-Agent": headers["User-Agent"] } })).text();
  const m = html.match(/([\d,]+)\s+contributions?\s+in the last year/);
  return m ? Number(m[1].replace(/,/g, "")) : null;
}

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n) => (n == null ? "—" : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n));

const user = await api(`/users/${USER}`);
const repos = (await api(`/users/${USER}/repos?per_page=100&type=owner`)).filter((r) => !r.fork && r.name !== USER);
const stars = repos.reduce((a, r) => a + r.stargazers_count, 0);
const contributions = await contributionsLastYear();
const since = new Date(user.created_at).getFullYear();

const bytes = {};
for (const r of repos) {
  const langs = await api(`/repos/${USER}/${r.name}/languages`);
  for (const [lang, b] of Object.entries(langs)) if (!IGNORE.has(lang)) bytes[lang] = (bytes[lang] || 0) + b;
}
const total = Object.values(bytes).reduce((a, b) => a + b, 0) || 1;
let top = Object.entries(bytes).sort((a, b) => b[1] - a[1]);
const rest = top.slice(6).reduce((a, [, b]) => a + b, 0);
top = top.slice(0, 6).map(([name, b]) => ({ name, pct: (b / total) * 100, color: COLORS[name] || "#7dd3fc" }));
if (rest > 0) top.push({ name: "Other", pct: (rest / total) * 100, color: "#475569" });

const W = 490, H = 220;
const frame = (title, body, extraStyle = "") => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#070b1f"/><stop offset="1" stop-color="#0d2350"/></linearGradient>
    <linearGradient id="bd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#38bdf8"/><stop offset=".6" stop-color="#7dd3fc" stop-opacity=".35"/><stop offset="1" stop-color="#f5c56b"/></linearGradient>
    <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7dd3fc"/><stop offset="1" stop-color="#f5c56b"/></linearGradient>
    <clipPath id="c"><rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16"/></clipPath>
  </defs>
  <style>
    text { font-family: 'Segoe UI',Inter,'Helvetica Neue',Arial,sans-serif; }
    .in { animation: in .7s ease-out both; }
    @keyframes in { from { opacity: 0; transform: translateX(-8px); } to { opacity: 1; transform: translateX(0); } }
    .w { animation: w 9s linear infinite; }
    @keyframes w { from { transform: translateX(0); } to { transform: translateX(-240px); } }
    ${extraStyle}
  </style>
  <g clip-path="url(#c)">
    <rect width="${W}" height="${H}" fill="url(#bg)"/>
    <path class="w" fill="#0ea5e9" fill-opacity=".09" d="M0 200 Q60 188 120 200 T240 200 T360 200 T480 200 T600 200 T720 200 V${H} H0Z"/>
  </g>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="16" fill="none" stroke="url(#bd)" stroke-width="1.5"/>
  <path d="M30 22 l5 9 -5 9 -5 -9z" fill="#f5c56b"/>
  <text x="44" y="37" font-size="18" font-weight="700" fill="#e0f7ff">${esc(title)}</text>
${body}
</svg>
`;

// ---- stats card ----
const rows = [
  ["Contributions (last year)", fmt(contributions)],
  ["Original repositories", fmt(repos.length)],
  ["Total stars earned", fmt(stars)],
  ["Followers", fmt(user.followers)],
  ["On GitHub since", String(since)],
];
const R = 52, C = 2 * Math.PI * R;
const statsBody = rows.map(([label, value], i) => {
  const y = 78 + i * 26;
  return `  <g class="in" style="animation-delay:${(0.15 + i * 0.12).toFixed(2)}s">
    <circle cx="32" cy="${y - 5}" r="3.5" fill="#38bdf8"/>
    <text x="46" y="${y}" font-size="14" fill="#94a3b8">${esc(label)}</text>
    <text x="300" y="${y}" font-size="14" font-weight="700" fill="#e0f7ff" text-anchor="end">${esc(value)}</text>
  </g>`;
}).join("\n") + `
  <circle cx="395" cy="118" r="${R}" fill="none" stroke="#1e3a5f" stroke-width="8"/>
  <circle class="ring" cx="395" cy="118" r="${R}" fill="none" stroke="url(#ring)" stroke-width="8" stroke-linecap="round"
          stroke-dasharray="${C.toFixed(1)}" transform="rotate(-90 395 118)"/>
  <text x="395" y="122" text-anchor="middle" font-size="30" font-weight="800" fill="#e0f7ff">${esc(fmt(contributions))}</text>
  <text x="395" y="142" text-anchor="middle" font-size="11" letter-spacing="1" fill="#7dd3fc">CONTRIBUTIONS</text>`;
const statsSvg = frame("GitHub Stats", statsBody, `
    .ring { animation: ring 1.6s cubic-bezier(.3,.8,.3,1) both .3s; }
    @keyframes ring { from { stroke-dashoffset: ${C.toFixed(1)}; } to { stroke-dashoffset: 0; } }`);

// ---- languages card ----
const BX = 25, BW = 440;
let x = BX;
const segs = top.map((l, i) => {
  const w = Math.max((l.pct / 100) * BW, 2);
  const s = `<rect class="seg" x="${x.toFixed(1)}" y="58" width="${w.toFixed(1)}" height="12" fill="${l.color}" style="animation-delay:${(0.2 + i * 0.1).toFixed(2)}s"/>`;
  x += w;
  return s;
}).join("\n    ");
const legend = top.map((l, i) => {
  const col = i % 2, row = Math.floor(i / 2);
  const lx = 30 + col * 225, ly = 104 + row * 28;
  return `  <g class="in" style="animation-delay:${(0.4 + i * 0.1).toFixed(2)}s">
    <circle cx="${lx + 5}" cy="${ly - 5}" r="5" fill="${l.color}"/>
    <text x="${lx + 18}" y="${ly}" font-size="14" fill="#e0f7ff">${esc(l.name)}</text>
    <text x="${lx + 195}" y="${ly}" font-size="13" fill="#94a3b8" text-anchor="end">${l.pct.toFixed(1)}%</text>
  </g>`;
}).join("\n");
const langBody = `  <defs><clipPath id="bar"><rect x="${BX}" y="58" width="${BW}" height="12" rx="6"/></clipPath></defs>
  <rect x="${BX}" y="58" width="${BW}" height="12" rx="6" fill="#1e3a5f"/>
  <g clip-path="url(#bar)">
    ${segs}
  </g>
${legend}`;
const langSvg = frame("Most Used Languages", langBody, `
    .seg { transform-box: fill-box; transform-origin: left; animation: grow .9s cubic-bezier(.3,.8,.3,1) both; }
    @keyframes grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }`);

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "stats.svg"), statsSvg);
writeFileSync(join(OUT, "languages.svg"), langSvg);
console.log(`stats: repos=${repos.length} stars=${stars} contributions=${contributions}; langs=${top.map((l) => `${l.name} ${l.pct.toFixed(1)}%`).join(", ")}`);
