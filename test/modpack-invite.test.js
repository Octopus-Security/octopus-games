'use strict';
// An invite link opened on this site keeps its invite all the way to cortex (2026-12-25).
const { test } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('/m/<token> ends on a page cortex was asked for with that token; a bad one is dropped', async t => {
  const asked = [];
  const cortex = http.createServer((q, r) => {
    asked.push(q.url);
    if (q.url === '/m/abc123') { r.writeHead(302, { location: '/modpack/7?t=abc123' }); return r.end(); }
    r.setHeader('content-type', 'text/html'); r.end('page');
  });
  await new Promise(r => cortex.listen(0, '127.0.0.1', r));
  const free = await new Promise(r => { const s = http.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const app = spawn(process.execPath, ['server/index.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore',
    env: { ...process.env, PORT: String(free), CORTEX_URL: `http://127.0.0.1:${cortex.address().port}`, AUTH_SERVICE_URL: 'http://127.0.0.1:9' } });
  t.after(() => { app.kill('SIGKILL'); cortex.close(); cortex.closeAllConnections(); });
  const base = `http://127.0.0.1:${free}`;
  for (let i = 0; i < 80; i++) { try { await fetch(base + '/health'); break; } catch { await new Promise(r => setTimeout(r, 100)); } }
  const r = await fetch(base + '/m/abc123');
  assert.equal(await r.text(), 'page');
  assert.deepEqual(asked, ['/m/abc123', '/modpack/7?t=abc123']);
  await fetch(base + '/modpack/7?t=' + encodeURIComponent('x&admin=1'));
  await fetch(base + '/modpack/7?t=a&t=b');
  await fetch(base + '/modpack/7');
  assert.deepEqual(asked.slice(2), ['/modpack/7', '/modpack/7', '/modpack/7']);
});
