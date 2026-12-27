# octopus-games

A browser arcade — seven games, a card for Mind training in Math, plus chess and pool (online, pass and play, or against the computer) — plus a reference wiki with crafting recipes,
per-account goals and remappable controls.

Node + Express, Sequelize over SQLite, single sign-on shared with the rest of
the estate.

## Using it

1. **Play chess or pool against the computer.**
    1. Open the app from the hub.
    2. Tap **Board games** at the top.
    3. Find the **Chess** card or the **Pool** card.
    4. On that card, tap **vs Computer**.
    5. On the **Pool** card only, choose **8-ball** or **9-ball** under **Game**.
    6. Choose **Easy**, **Medium** or **Hard** under **Difficulty**.
    7. Choose your side under **You play** for chess, or under **Who breaks** for pool.
    8. Tap **Start game**. It worked if the board fills the screen. Warning: this throws away any unfinished game of the same kind, so use **Resume** instead if you want to keep it.
    9. To leave, tap **Back**. The unfinished game is offered again with a **Resume** button on the same card.

2. **Play two people on one device.**
    1. Tap **Board games** at the top.
    2. On the **Chess** card or the **Pool** card, tap **Pass and play**.
    3. Tap **Start (pass and play)**. Warning: this throws away any unfinished pass and play or computer game of the same kind.
    4. Make your move.
    5. Hand the device to the other person when the screen says it is their turn.
    6. The other person taps **Ready, show the board**. The board appears.

3. **Challenge another player online.**
    1. Open the app from the hub.
    2. Tap **Board games** at the top.
    3. On the **Chess** card or the **Pool** card, tap **Online**.
    4. Type the other player's username in the box under **Challenge a user**.
    5. Tap **Challenge**. It worked if you see **Challenge sent**. The challenge stays open for 7 days.

4. **Invite someone with a link.**
    1. Open the app from the hub.
    2. Tap **Board games** at the top.
    3. On the **Chess** card or the **Pool** card, tap **Online**.
    4. Tap **Create invite link**.
    5. Tap **Copy invite link**. It worked if the button changes to **Link copied**.
    6. Send the link to the other person. They can play as a guest, with no account.
    7. Tap **Open game** to go to your board and wait for them.

5. **Answer a challenge or return to a match.**
    1. Open the app from the hub.
    2. Tap **Board games** at the top.
    3. Scroll down to **Incoming challenges**.
    4. Tap **Accept** to start a challenge, or **Decline** to turn it down.
    5. To return to a match, tap its line under **Your matches**. It says **your move** when it is your turn.

6. **Take a shot in pool.**
    1. Touch the table to aim.
    2. Press on the power bar.
    3. Drag left or down along the bar to add power.
    4. Let go. It worked if the cue ball moves.

7. **Play an arcade game.**
    1. Open the app from the hub.
    2. Tap **Arcade** at the top.
    3. Find a game with the **Search games…** box or the category buttons.
    4. Tap **Play** on its card. A card that says **No access** is not open to your account. **Octopus Punch** needs a keyboard.
    5. To leave, tap **← Hub**.

8. **Join a game server.**
    1. Tap **Servers** at the top.
    2. Tap **Refresh** to get the latest status.
    3. Find a server card marked **Online**.
    4. Copy the **Address** and the other join details on the card into your game.

9. **Send a server to a friend.**
    1. Tap **Servers** at the top.
    2. Tap **Share** on the server's card.
    3. Tap **Copy** beside **Shareable link**.
    4. Paste the link to your friend.

10. **Track what you need to craft a Terraria item.**
    1. Open the app from the hub.
    2. Tap **Reference** at the top.
    3. Tap **Terraria Crafting**.
    4. Type the item's name in the search box.
    5. Tap **Get Recipe**. The recipe tree appears.
    6. Tap **★ Save as Goal**.
    7. Tap **My Goals**. Your item is listed there.
    8. Tick each material when you have gathered it. The gathered count goes up.
    9. To remove a goal, tap **Delete**. Warning: it is removed at once, with no confirm.

11. **Look something up while you play.**
    1. Tap **Reference** at the top.
    2. Tap **Wiki Search**, **Pokédex**, **RoR2 Chars** or **Setup Guides**.
    3. In **Wiki Search**, pick the game, type a word and tap the magnifying glass.
    4. In **Pokédex**, type a name or number and tap **Look up**.

12. **Keep your own list of game controls.**
    1. Open the app from the hub.
    2. Tap **Reference** at the top.
    3. Tap **Controls**.
    4. Tap the game's name.
    5. Tap **Edit my binds**.
    6. Change the keys in the boxes. This is a reference list and does not change what any game does.
    7. Tap **Save**. It worked if you see **✓ Saved**.
    8. **Reset to default** throws your changes away at once, with no confirm.

## Map

```
server/index.js        routes and SSO wiring
server/routes/         routers split out of index.js (crafting)
server/database.js     models and migrations
server/multiplayer/    challenges, invite links, live matches (see MULTIPLAYER.md)
shared/<type>/         pure game engines loaded by server and client (chess, pool)
shared/bots/           computer opponents (classic search, run in the browser; see MULTIPLAYER.md)
client/src/Hub.ts      the arcade: the GAMES list, categories, search
client/src/games/<slug>/  one arcade game: index.ts (launch) + logic.js (pure, tested)
client/src/play/       board games: one shared screen (gameScreen.ts), online, local and vs computer
client/src/gameIcons.js   per-game tab icon
test/                  node --test; boots.test.js loads the real entrypoint
```

## Adding things

- **An arcade game.** Make `client/src/games/<slug>/` with `index.ts` exporting a
  `launch<Name>(hub, user)` and the rules in a pure `logic.js` you can test. Import it in
  `client/src/Hub.ts` and add an entry to `GAMES` (slug, title, description, emoji, category,
  `available`, `launch`). Give it a tab icon in `client/src/gameIcons.js`
  (`test/game-icons.test.js`). Read input through the binding layer, never a fixed key (see
  *Controls are remappable* below). Progress goes through the per-game save API
  (`test/game-saves.test.js`).
- **A two-player game type.** A pure engine in `shared/<type>/`, registered through the game-type
  plugin interface in `MULTIPLAYER.md`, then drawn into `client/src/play/gameScreen.ts` like
  chess and pool.
- **An API route.** In `server/index.js`, or a router in `server/routes/` mounted there. Decide
  whose rows it returns (see *Per-account, not global*).
- **A column.** In `server/database.js`, additive only (see *Migrations*).
- **Tests.** `npm test`. `test/boots.test.js` evaluates the real entrypoint.

## Client UI

`client/src/style.css` takes its tokens from octopus-kit (`--o-*`, and the Games accent under
`data-app="games"`, set on `<html>` with `data-theme="dark"`: the arcade is dark-only). The kit
is pinned by commit the same way other apps do it, as a codeload tarball in `client/package.json`.
The layout and text rules (and 16px inputs, 44px buttons, the focus ring) come from the kit's
`ui/base.css`, imported at the top of that file; it holds only what the arcade adds. Board games share one screen, `client/src/play/gameScreen.ts`: turn banner,
a panel per player, the board, a toolbar. Chess and pool both draw into it, whether online,
pass and play or against the computer.

## Per-account, not global

Goals, control bindings and progress belong to an account: rows carry a
`username`. On `GameControls` that column is nullable, and **null means the
site-wide default** rather than "nobody's" — worth knowing before writing a
query that filters it out.

So "all rows" and "my rows" are different sets. Any query added here should be
able to answer: *whose data does this return when two different people call it?*

**Game servers are a different model, and answer differently.** They carry a
visibility of `private`, `public`, `members` or `whitelist`, and a viewer who is
not permitted gets **403**, not 404 (`server/index.js`). That is deliberate and
not the usual estate rule: a server's existence is already public in the
listing, so a 403 discloses nothing a 404 would have hidden. A genuinely
unknown id still returns 404.

Do not "correct" that 403 to a 404 without reading the listing endpoint first.

## Controls are remappable, so nothing may assume a key

Bindings are per account and stored, not hard-coded. Anything reading input
should go through the binding layer rather than checking a key directly —
otherwise a remapped control silently keeps the old behaviour for one path.

## Running it

```sh
npm start
npm test
```

`npm install` needs access to `@octopus-security/auth-client`, which is a
private package on GitHub Packages; without credentials it 404s and installs
nothing. To run the tests anyway, `node ../octopus-vault/scripts/lenders.mjs octopus-games`
prints a `NODE_PATH` that borrows the modules from sibling repos on that machine.

## Migrations

Additive only — `ALTER TABLE … ADD COLUMN`, nullable, and safe to run twice.
Never `sync({ force: true })`, and back the volume up before any
`sync({ alter: true })`. Save data is the one thing here that cannot be
regenerated.

## Routes

`server/index.js` mounts the routers in `server/routes/` and `server/multiplayer/service.js`. Guests get the public pages (share links, modpack downloads, the wiki, the public server list, the client in guest mode). A signed-in account that has been refused the app is refused everywhere but `/logout`. "Admin" is the configured owner account or any account with the admin role.

| Path | Method | Auth | Purpose |
|---|---|---|---|
| `/health`, `/api/build` | GET | none | liveness and build stamp |
| `/api/user-data` | POST | one-time ticket from auth | export or delete one person's data |
| `/logout` | GET, POST | none | redirects to auth's sign-out and back |
| `/api/me` | GET | signed in (401 otherwise) | who is signed in |
| `/api/games/:slug/save` | GET, POST | signed in | load or keep a game save |
| `/api/play/types` | GET | signed in | the games that can be played online |
| `/api/play/challenges`, `/api/play/invites` | POST | signed in | challenge an account, or make an invite link |
| `/api/play/matches` | GET | signed in | your matches |
| `/api/play/matches/:id/accept`, `/decline`, `/cancel`, `/revoke-invite` | POST | signed in | answer or withdraw a challenge or invite |
| `/play/m/:id`, `/play/m/:id/state`, `/play/m/:id/events` | GET | none (the match's own players) | open a match, read its state, follow its moves |
| `/play/m/:id/moves` | POST | the match's player | make a move |
| `/play/m/:id/adopt` | POST | signed in | keep a guest match on your account |
| `/play/i/:token`, `/info`, `/state`, `/events` | GET | the invite link | open an invite and follow it |
| `/play/i/:token/claim` | POST | the invite link | take the free seat |
| `/api/wiki/search`, `/page`, `/pokedex`, `/pokedex-list`, `/ror2-chars`, `/games`, `/controls-defaults` | GET | none | game reference lookups |
| `/api/wiki/controls/:game` | GET, PUT, DELETE | signed in | your control layout for a game |
| `/api/wiki/controls/:game/default` | GET | none | the default layout |
| `/api/wiki/controls/:game/default` | PUT | signed in | set the default layout |
| `/api/crafting/:game/classes`, `/browse`, `/recipe`, `/used-in` | GET | none | crafting lookups |
| `/api/crafting/:game/override` | GET, PUT, DELETE | admin | correct a crafting entry |
| `/api/crafting/goals` | GET, POST | signed in | your crafting goals |
| `/api/crafting/goals/:id` | PUT, DELETE | signed in | change or remove a goal (removed at once, no confirm) |
| `/api/public/game-servers`, `/api/public/game-servers/:id` | GET | none (per-server visibility applies) | the game servers list, through cortex |
| `/m/:token` | GET | the link | short link to a modpack page, resolved by cortex |
| `/modpack/:serverId`, `/modpack/:serverId/download/:modId` | GET | none (`?t=` is the invite) | modpack page and mod downloads |
| `/api/public/arcade-visibility` | GET | none | which arcade games are shown |
| `/api/admin/arcade-visibility` | PATCH | admin | show or hide arcade games |
| `/api/admin/game-servers/:id/visibility` | PATCH | admin | who may see a game server |
| `/api/admin/users` | GET | admin | accounts list |
| `*` | GET | none | the client (`client/dist`) |

Keep this table in the same commit as a route change.
