'use strict';
/** Export and delete my data: nothing without a ticket; one person's delete never touches another's rows. */
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const SLUG = 'games';
const SAM = { username: 'sam', userId: 5 }, ALEX = { username: 'alex', userId: 55 };
const tickets = new Map();
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const auth = http.createServer((req, res) => {
  let b = ''; req.on('data', d => { b += d; }); req.on('end', () => {
    const { ticket, app } = JSON.parse(b || '{}');
    const who = req.url === '/api/auth/data-ticket/redeem' && app === SLUG && tickets.get(ticket);
    tickets.delete(ticket);
    res.writeHead(who ? 200 : 403, { 'Content-Type': 'application/json' }).end(JSON.stringify(who ? { success: true, ...who } : {}));
  });
});
let base, n = 0;
async function ask(who, action) {
  const ticket = (++n).toString(16).padStart(64, '0');
  if (who) tickets.set(ticket, { ...who, action });
  const r = await fetch(`${base}/api/user-data`, { method: 'POST', headers: { 'X-Data-Ticket': ticket } });
  return { status: r.status, body: await r.json() };
}
const exported = async who => { const { status, body } = await ask(who, 'export'); assert.equal(status, 200); return body.data; };
const counts = async who => Object.fromEntries(Object.entries(await exported(who)).map(([k, v]) => [k, v.length]));
const NO_TICKET = async () => {
  assert.equal((await fetch(`${base}/api/user-data`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"username":"sam","action":"delete"}' })).status, 401);
  assert.equal((await ask(null)).status, 403);
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'games-ud-'));
const db = require('../server/database');
db.sequelize.options.storage = path.join(dir, 'games.db');   // never the real file
let server;
const seat = (i, name) => ({ [`seat${i}Kind`]: 'user', [`seat${i}Name`]: name, [`seat${i}Key`]: name.toLowerCase() });
before(async () => {
  await db.initDb();
  const { Match, MatchMove } = db.multiplayer;
  for (const u of ['sam', 'alex']) {
    await db.GameSave.create({ userId: u, gameSlug: 'snake' });
    await db.GameScore.create({ userId: u, gameSlug: 'snake', score: 9 });
    await db.GameControls.create({ username: u, game: 'snake' });
    await db.CraftingGoal.create({ username: u, game: 'terraria', itemName: 'Pickaxe' });
  }
  await db.GameControls.create({ username: null, game: 'snake' });
  await Match.create({ id: 'both', type: 'chess', status: 'active', state: '{}', createdBy: 'sam', inviteToken: 'x', ...seat(0, 'sam'), ...seat(1, 'alex') });
  await Match.create({ id: 'invite', type: 'chess', status: 'open', state: '{}', createdBy: 'sam', inviteToken: 'y', ...seat(0, 'sam') });
  await Match.create({ id: 'asked', type: 'chess', status: 'challenge', state: '{}', createdBy: 'sam', ...seat(0, 'sam'), ...seat(1, 'alex') });
  for (const [matchId, s] of [['both', 0], ['both', 1], ['invite', 0]]) await MatchMove.create({ matchId, ply: s + 1, seat: s, move: '"e4"' });
  const app = require('express')();
  app.post('/api/user-data', require('../server/user-data')({ authUrl: await listen(auth) }));
  server = http.createServer(app); base = await listen(server);
});
after(async () => { server.close(); auth.close(); await db.sequelize.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('without a ticket nothing is read or deleted', NO_TICKET);

test('export has my rows and my own moves, and no invite link, token or opponent name', async () => {
  const d = await exported(SAM);
  assert.deepEqual([d.GameSaves.length, d.GameScores.length, d.GameControls.length, d.CraftingGoals.length, d.Matches.length], [1, 1, 1, 1, 3]);
  assert.deepEqual(d.Matches.find(m => m.id === 'both').myMoves, [{ ply: 1, move: '"e4"' }]);
  assert.doesNotMatch(JSON.stringify(d), /alex|inviteToken|TokenHash/);
});

test('delete takes my rows; a match I played with somebody stays theirs, without my name', async () => {
  const { body } = await ask(SAM, 'delete');
  assert.deepEqual(body.deleted, { GameSaves: 1, GameScores: 1, GameControls: 1, CraftingGoals: 1, Matches: 2, MatchesKeptWithoutMyName: 1 });
  const { Match, MatchMove } = db.multiplayer;
  const [m, ...rest] = await Match.findAll();
  assert.equal(rest.length, 0);
  assert.doesNotMatch(JSON.stringify(m), /sam/i);
  assert.deepEqual([m.status, m.winner, m.seat0Name, m.seat1Name, m.inviteToken], ['finished', 1, 'Deleted player', 'alex', null]);
  assert.equal(await MatchMove.count(), 2);
  assert.deepEqual(await counts(SAM), { GameSaves: 0, GameScores: 0, GameControls: 0, CraftingGoals: 0, Matches: 0 });
  assert.deepEqual(await counts(ALEX), { GameSaves: 1, GameScores: 1, GameControls: 1, CraftingGoals: 1, Matches: 1 });
  assert.equal(await db.GameControls.count({ where: { username: null } }), 1, 'the site-wide default stays');
});
