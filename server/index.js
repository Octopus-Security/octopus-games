const express = require('express');
const { createSSOMiddleware } = require('@octopus-security/auth-client');
const axios = require('axios');
const path = require('path');
const { initDb, Setting, multiplayer } = require('./database');
const { createPlay } = require('./multiplayer/service');
const { loadEngines } = require('./multiplayer/engines');
const { BUILD, STARTED_AT } = require('./build');
const { createAppGate } = require('./appAccess');
const { safeParam } = require('./proxy-params');
const gamesRouter = require('./routes/games');
const wikiRouter  = require('./routes/wiki');
const craftingRouter = require('./routes/crafting');

const app = express();
// Security headers + no-store for signed-in answers + message-free error logs (HIPAA map, 2026-11-12 sweep).
const safeguards = require('./safeguards');
app.disable('x-powered-by');
app.use(safeguards.secureHeaders());
app.use(safeguards.noStoreWhenSignedIn());
const PORT = process.env.PORT || 3013;
const AUTH_INTERNAL_URL = process.env.AUTH_SERVICE_URL || 'http://octopus-auth:3002';
const AUTH_EXTERNAL_URL = process.env.AUTH_EXTERNAL_URL || '';
// May THIS signed-in account use games at all? Hiding the hub tile is
// presentation; this is the enforcement (see appAccess.js).
const appAccessGate = createAppGate({
  authUrl: AUTH_INTERNAL_URL,
  slug:    process.env.APP_ACCESS_SLUG || 'games',
  appName: 'Games',
});
const ADMIN_USERNAME = process.env.ADMIN_USERNAME || 'psychopathy';

app.use(express.json());

// ─── Health and deploy verification ──────────────────────────────────────────
//
// Both sit ahead of every auth gate on purpose: the questions they answer —
// "is this up" and "is the running container the code I pushed" — have to be
// answerable when a login is exactly what is broken. `unknown` is never
// `current`.
app.get('/health', (_req, res) => res.json({ ok: true, service: 'octopus-games' }));
app.get('/api/build', (_req, res) => res.json({
  ok: true,
  service: 'octopus-games',
  build: BUILD,
  startedAt: STARTED_AT,
  // Read off the mounted gate, never typed here; absent when none is mounted.
  ...(appAccessGate.slug ? { gate: appAccessGate.slug } : {}),
}));

// Export / delete my data. Before the login check: auth calls it with a one-time ticket.
app.post('/api/user-data', require('./user-data')({ authUrl: AUTH_INTERNAL_URL }));

// ── Stateless SSO auth ────────────────────────────────────────────────────────
//
// From @octopus-security/auth-client. What was here — parse the cookie, POST it
// to /api/auth/verify, cache the answer for five minutes — was a near-identical
// copy of the same code in cortex, shopper, math and planner. Five copies of one
// security decision, and the reason session revocation could not be rolled out
// fleet-wide: none of them ran the package's code, so improving the package
// improved nothing.
//
// Behaviour is deliberately unchanged: same remote confirmation, same five
// minute window, same req.user fields the routes here already read. This app
// serves public pages (game share links, modpack downloads) from the same
// process, so the middleware sets req.user or does not and never rejects —
// requireLogin decides what actually needs an account.
const SSO_COOKIE      = 'octopus_sso';
const AUTH_LOGIN_BASE = process.env.AUTH_PUBLIC_URL || AUTH_EXTERNAL_URL || 'https://auth.octopustechnology.net';

const ssoSession = createSSOMiddleware({
  baseUrl:    AUTH_INTERNAL_URL,
  cacheTtlMs: 5 * 60 * 1000,
  onUser:     (user, token) => ({ username: user.username, role: user.role, token }),
});

// ── Multiplayer: guest-reachable routes (MULTIPLAYER.md) ─────────────────────
// Mounted BEFORE the signed-in-only app gate below, on purpose: a person with an
// invite link and no account must be able to play that one match. This deliberately
// lets guests past the app gate for /play/m/:id/* and /play/i/:token/* ONLY; each
// route authorises against the one match (seat holder, or holder of that link) and
// answers 404 otherwise. ssoSession runs here too so a signed-in player is
// recognised as themselves; it never rejects.
const enginesPromise = loadEngines();
// Does this username belong to an active account? Asks auth (secret-only internal route).
// true / false, or null when it cannot be answered: the caller refuses on null.
async function userExists(username) {
  if (!process.env.INTERNAL_SECRET) return null;
  try {
    const r = await axios.get(`${AUTH_INTERNAL_URL}/api/auth/internal/users/exists`, {
      params: { username }, headers: { 'x-internal-secret': process.env.INTERNAL_SECRET }, timeout: 4000,
    });
    return typeof r.data?.exists === 'boolean' ? r.data.exists : null;
  } catch { return null; }
}
const play = createPlay({
  userExists,
  getModels: () => multiplayer,
  getEngines: () => enginesPromise,
  indexFile: path.join(__dirname, '../client/dist/index.html'),
});
app.use('/play', ssoSession, play.guestRouter);

app.use(ssoSession);

// ── App access gate ───────────────────────────────────────────────────────────
// After SSO, before every route, page and the static client. It only ever asks
// about a SIGNED-IN account: this app deliberately serves public pages to guests
// (share links, modpack downloads, wiki, public server listing, guest-mode
// client), and those stay public. A signed-in person who has been denied is
// refused everywhere except logout. The per-SERVER visibility rules (403 for a
// viewer who may not see a server) are separate and unchanged; they run behind
// this.
app.use((req, res, next) => {
  if (req.path === '/logout' || !req.user) return next();
  return appAccessGate(req, res, next);
});

async function callAuth(endpoint, data) {
  try {
    return await axios.post(`${AUTH_INTERNAL_URL}${endpoint}`, data, { timeout: 3000 });
  } catch {
    if (!AUTH_EXTERNAL_URL) throw new Error('Auth service unreachable');
    return await axios.post(`${AUTH_EXTERNAL_URL}${endpoint}`, data, { timeout: 5000 });
  }
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  res.status(401).json({ error: 'NOT_AUTHENTICATED' });
}

function requireAdmin(req, res, next) {
  if (req.user && (req.user.username === ADMIN_USERNAME || req.user.role === 'admin')) return next();
  res.status(403).json({ error: 'Forbidden' });
}

// Auth is centralized at auth.octopustechnology.net.
function doLogout(req, res) {
  const back = encodeURIComponent(`https://${req.get('host')}/`);
  res.redirect(`${AUTH_LOGIN_BASE}/logout?redirect=${back}`);
}
app.get('/logout', doLogout);
app.post('/logout', doLogout);

app.get('/api/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'NOT_AUTHENTICATED' });
  res.json({ username: req.user.username, role: req.user.role });
});

// Game save API
app.use('/api/games', requireLogin, gamesRouter);

// Multiplayer, signed-in side: challenges, invite links, my matches. Behind the gate.
app.use('/api/play', requireLogin, play.apiRouter);

// Wiki / reference (public search + pokédex + ror2-chars; controls require login per-route)
app.use('/api/wiki', wikiRouter);
app.use('/api/crafting', craftingRouter);

// ── Public game servers API ───────────────────────────────────────────────────
const CORTEX_URL = process.env.CORTEX_URL || 'http://octopus-cortex:3010';
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || '';

app.get('/api/public/game-servers', async (req, res) => {
  try {
    const r = await axios.get(`${CORTEX_URL}/api/internal/game-servers`, {
      headers: { 'x-internal-secret': INTERNAL_SECRET },
      timeout: 8000,
    });
    const all = r.data;
    const user = req.user;
    const isAdmin = user?.username === ADMIN_USERNAME || user?.role === 'admin';

    const filtered = all.filter(s => {
      if (s.visibility === 'public') return true;
      if (!user) return false;
      if (isAdmin) return true;
      const allowed = (s.allowedUsers || '').split(',').map(u => u.trim().toLowerCase()).filter(Boolean);
      return allowed.includes(user.username.toLowerCase());
    });

    const result = filtered.map(s => {
      const base = { id: s.id, name: s.name, game: s.game, label: s.label, emoji: s.emoji, status: s.status, visibility: s.visibility };
      if (isAdmin) base.allowedUsers = s.allowedUsers; // whitelist only exposed to admin
      // A public server reveals full connection details to ANYONE (that's the
      // point of a public card) — same rule as the standalone /server/:id page.
      // Members/whitelist servers only reveal details to a logged-in viewer who
      // already passed the filter above.
      if (user || s.visibility === 'public') {
        return {
          ...base, serverIP: s.serverIP, port: s.port, password: s.password,
          gameVersion: s.gameVersion, description: s.description,
          modPlatform: s.modPlatform, mods: s.mods, modpackUrl: s.modpackUrl,
          loader: s.loader, instructions: s.instructions,
        };
      }
      return base;
    });

    res.json(result);
  } catch (err) {
    res.status(502).json({ error: 'Could not reach game server service' });
  }
});

// Single server for the shareable /server/:id page.
// Public servers reveal connection details to ANYONE (that's the point of the
// share link). Members/whitelist/private still require the right account.
app.get('/api/public/game-servers/:id', async (req, res) => {
  try {
    const r = await axios.get(`${CORTEX_URL}/api/internal/game-servers`, {
      headers: { 'x-internal-secret': INTERNAL_SECRET },
      timeout: 8000,
    });
    const s = r.data.find(x => String(x.id) === String(req.params.id));
    if (!s) return res.status(404).json({ error: 'Not found' });

    const user = req.user;
    const isAdmin = user?.username === ADMIN_USERNAME || user?.role === 'admin';
    const visibility = s.visibility || 'private';

    let canSee = false;
    if (isAdmin) canSee = true;
    else if (visibility === 'public') canSee = true;
    else if (visibility === 'members') canSee = !!user;
    else if (visibility === 'whitelist') {
      const allowed = (s.allowedUsers || '').split(',').map(u => u.trim().toLowerCase()).filter(Boolean);
      canSee = !!user && allowed.includes(user.username.toLowerCase());
    }
    if (!canSee) return res.status(403).json({ error: 'Forbidden' });

    // Reveal connection details to anyone who can see a public server, or to any
    // authenticated viewer who passed the check above.
    const showDetails = visibility === 'public' || !!user;
    const base = { id: s.id, name: s.name, game: s.game, label: s.label, emoji: s.emoji, status: s.status, visibility, description: s.description };
    res.json(showDetails
      ? { ...base, serverIP: s.serverIP, port: s.port, password: s.password, gameVersion: s.gameVersion,
          modPlatform: s.modPlatform, mods: s.mods, modpackUrl: s.modpackUrl, loader: s.loader, instructions: s.instructions }
      : base);
  } catch (err) {
    res.status(502).json({ error: 'Could not reach game server service' });
  }
});

// ── Public game server share pages (proxied from cortex) ─────────────────────
// These are public — no login required. Cortex holds the data and renders HTML.

async function proxyCortex(req, res, cortexPath) {
  try {
    const r = await axios.get(`${CORTEX_URL}${cortexPath}`, {
      responseType: 'stream',
      timeout: 15000,
      validateStatus: () => true,
    });
    res.status(r.status);
    const ct = r.headers['content-type'];
    const cd = r.headers['content-disposition'];
    if (ct) res.setHeader('content-type', ct);
    if (cd) res.setHeader('content-disposition', cd);
    r.data.pipe(res);
  } catch (err) {
    res.status(502).send('<html><body style="background:#111;color:#e74c3c;font-family:sans-serif;padding:40px"><h2>Could not reach game server service</h2></body></html>');
  }
}

// Token-gated short links: /m/:token → cortex resolves and redirects to /modpack/:id
app.get('/m/:token', async (req, res) => {
  const token = safeParam('token', req.params.token);
  if (!token) return res.status(404).send('Not found');
  try {
    const r = await axios.get(`${CORTEX_URL}/m/${token}`, {
      maxRedirects: 0,
      validateStatus: () => true,
      timeout: 5000,
    });
    if (r.status === 301 || r.status === 302) {
      // Location from cortex is a relative path like /modpack/:id — redirect to same path here
      return res.redirect(r.headers.location || '/');
    }
    res.status(r.status).send(typeof r.data === 'string' ? r.data : JSON.stringify(r.data));
  } catch (err) {
    res.status(502).send('<h2>Could not reach game server service</h2>');
  }
});

// Modpack join page
app.get('/modpack/:serverId', (req, res) => {
  const serverId = safeParam('serverId', req.params.serverId);
  if (!serverId) return res.status(404).send('Not found');
  // ?t= is the invite: without it cortex tells an invited friend to ask the host for the password.
  const t = safeParam('token', req.query.t);
  return proxyCortex(req, res, `/modpack/${serverId}${t ? `?t=${t}` : ''}`);
});

// Mod file downloads
app.get('/modpack/:serverId/download/:modId', (req, res) => {
  const serverId = safeParam('serverId', req.params.serverId);
  const modId = safeParam('modId', req.params.modId);
  if (!serverId || !modId) return res.status(404).send('Not found');
  return proxyCortex(req, res, `/modpack/${serverId}/download/${modId}`);
});

// ── Arcade game visibility (admin controls which games guests can access) ─────

// Returns slug → true/false map. Missing slugs default to true (public).
app.get('/api/public/arcade-visibility', async (req, res) => {
  try {
    const row = await Setting.findByPk('arcadeVisibility');
    const map = row ? JSON.parse(row.value) : {};
    res.json(map);
  } catch {
    res.json({});
  }
});

// body: { slug, access: 'public'|'members'|'whitelist', allowedUsers?: 'user1,user2' }
app.patch('/api/admin/arcade-visibility', requireAdmin, async (req, res) => {
  const { slug, access, allowedUsers } = req.body || {};
  if (!slug || !['public', 'members', 'whitelist'].includes(access)) {
    return res.status(400).json({ error: 'slug and access (public|members|whitelist) required' });
  }
  try {
    const row = await Setting.findByPk('arcadeVisibility');
    const map = row ? JSON.parse(row.value) : {};
    map[slug] = { access, allowedUsers: allowedUsers || '' };
    await Setting.upsert({ key: 'arcadeVisibility', value: JSON.stringify(map) });
    res.json({ ok: true, map });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Game server visibility (proxied through to cortex) ────────────────────────

app.patch('/api/admin/game-servers/:id/visibility', requireAdmin, async (req, res) => {
  const serverId = safeParam('serverId', req.params.id);
  if (!serverId) return res.status(404).json({ error: 'Not found' });
  try {
    const { visibility, allowedUsers } = req.body || {};
    const r = await axios.patch(
      `${CORTEX_URL}/api/internal/game-servers/${serverId}/visibility`,
      { visibility, allowedUsers },
      { headers: { 'x-internal-secret': INTERNAL_SECRET }, timeout: 8000 }
    );
    res.status(r.status).json(r.data);
  } catch (err) {
    res.status(502).json({ error: 'Could not reach game server service' });
  }
});

// Account list for the whitelist search/select (admin only). Proxies auth,
// forwarding the admin's own token. Returns just [{id, username, role}].
// Degrades to [] if auth rejects/doesn't reach — the UI then falls back to
// free-text entry instead of a picker.
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const r = await axios.get(`${AUTH_INTERNAL_URL}/api/auth/users`, {
      headers: { Authorization: `Bearer ${req.user.token}` }, timeout: 5000,
    });
    const users = (r.data?.users || r.data || []).map(u => ({ id: u.id, username: u.username, role: u.role }));
    res.json(users);
  } catch {
    res.json([]);
  }
});

// Serve client — public, no login required (frontend handles guest mode)
app.use(express.static(path.join(__dirname, '../client/dist')));
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

initDb().then(() => {
  play.startSweeper();
  app.listen(PORT, () => console.log(`Octopus Games running on :${PORT}`));
}).catch(err => {
  console.error('DB init failed:', err);
  process.exit(1);
});
