'use strict';
/**
 * Export and delete my data (octopus-kit server/user-data.js). Everything here is keyed by username.
 *
 * A finished or running match against somebody else is theirs too, so deleting leaves the board and
 * replaces my name with "Deleted player". A match nobody else sat down in goes completely.
 */
const { Op } = require('sequelize');
const { userData, ownedRows } = require('octopus-kit/server');
const { sequelize, GameSave, GameScore, GameControls, CraftingGoal, multiplayer } = require('./database');

const GONE = 'Deleted player';
const rows = ownedRows([{ model: GameSave, column: 'userId' }, { model: GameScore, column: 'userId' }, GameControls, CraftingGoal], { column: 'username' });

async function myMatches(who, transaction) {
  const key = String(who.username || '').toLowerCase();
  if (!key) throw new Error('no person to match');
  const all = await multiplayer.Match.findAll({
    where: { [Op.or]: [{ seat0Key: key }, { seat1Key: key }, { createdBy: who.username }] }, transaction,
  });
  return all.map(m => {
    const mine = [0, 1].filter(i => m[`seat${i}Key`] === key);
    const other = [0, 1].some(i => m[`seat${i}Kind`] && m[`seat${i}Key`] !== key);
    return { m, mine, shared: other && ['active', 'finished'].includes(m.status) };
  });
}

async function exportData(who) {
  const matches = [];
  for (const { m, mine } of await myMatches(who)) {
    const moves = await multiplayer.MatchMove.findAll({ where: { matchId: m.id, seat: mine }, order: [['ply', 'ASC']] });
    matches.push({
      id: m.id, type: m.type, status: m.status, seats: mine, winner: m.winner, reason: m.reason,
      createdAt: m.createdAt, lastMoveAt: m.lastMoveAt, myMoves: moves.map(v => ({ ply: v.ply, move: v.move })),
    });
  }
  return { ...await rows.exportData(who), Matches: matches };
}

async function deleteData(who) {
  const n = await sequelize.transaction(async transaction => {
    const out = { Matches: 0, MatchesKeptWithoutMyName: 0 };
    for (const { m, mine, shared } of await myMatches(who, transaction)) {
      if (!shared) {
        await multiplayer.MatchMove.destroy({ where: { matchId: m.id }, transaction });
        await m.destroy({ transaction });
        out.Matches += 1;
        continue;
      }
      const change = { inviteToken: null };
      if (m.createdBy === who.username) change.createdBy = GONE;
      // A guest seat with no token: nobody can sit in it again.
      for (const i of mine) Object.assign(change, { [`seat${i}Kind`]: 'guest', [`seat${i}Name`]: GONE, [`seat${i}Key`]: null, [`seat${i}TokenHash`]: null });
      if (m.status === 'active' && mine.length) Object.assign(change, { status: 'finished', winner: 1 - mine[0], reason: 'resignation', version: m.version + 1 });
      await m.update(change, { transaction });
      out.MatchesKeptWithoutMyName += 1;
    }
    return out;
  });
  return { ...await rows.deleteData(who), ...n };
}

module.exports = ({ authUrl }) => userData({ slug: 'games', authUrl, exportData, deleteData });
