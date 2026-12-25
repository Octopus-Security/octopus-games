'use strict';
// sync({ alter: true }) turned "one recipe per game and item" into "one per game", so the second was refused.
const { test, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'games-restart-'));

const { sequelize, CraftingRecipe, initDb } = require('../server/database');
sequelize.options.storage = path.join(tmp, 'games.db'); // never the real data/games.db
after(async () => { await sequelize.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('two recipes for one game are fine after restarts, also in a database alter damaged', async () => {
  await sequelize.sync(); await sequelize.sync({ alter: true });
  await CraftingRecipe.create({ game: 'terraria', itemName: 'Torch' });
  await assert.rejects(CraftingRecipe.create({ game: 'terraria', itemName: 'Rope' }), 'alter no longer does this');
  await initDb();
  await CraftingRecipe.create({ game: 'terraria', itemName: 'Rope' });
  await initDb();
  assert.deepStrictEqual((await CraftingRecipe.findAll({ order: ['itemName'] })).map(r => r.itemName), ['Rope', 'Torch']);
  await assert.rejects(CraftingRecipe.create({ game: 'terraria', itemName: 'Rope' }));
});
