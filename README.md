# octopus-games

A browser arcade — six games, plus chess and pool (online, pass and play, or against the computer) — plus a reference wiki with crafting recipes,
per-account goals and remappable controls.

Node + Express, Sequelize over SQLite, single sign-on shared with the rest of
the estate.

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
is pinned by tag the same way other apps do it, as a codeload tarball in `client/package.json`.
The layout and text rules from the kit's `docs/layout.md` are mirrored in that file until a tagged
kit carries them. Board games share one screen, `client/src/play/gameScreen.ts`: turn banner,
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
nothing.

## Migrations

Additive only — `ALTER TABLE … ADD COLUMN`, nullable, and safe to run twice.
Never `sync({ force: true })`, and back the volume up before any
`sync({ alter: true })`. Save data is the one thing here that cannot be
regenerated.
