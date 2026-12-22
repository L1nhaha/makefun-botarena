# BotArena — replayable sealed-bid bot duels

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Yinzhi0/makefun-botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/Yinzhi0/makefun-botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

BotArena is a browser app where autonomous bot strategies compete in replayable
duels. Watch a duel order by order, replay a loss move by move to see exactly
why each order was won or lost, run a round-robin league, and compare two
versions of your own bot on identical tasks. Same seed + same two bots always
produce exactly the same duel log — the seed and a short hash of the log are
shown on the Arena and Replay screens.

## Open the app

Static files, no build step, no network, no libraries. Either open
`game/index.html` directly in desktop Chrome, or serve the folder:

```
node serve.ts        # then open http://localhost:8080
```

## The discipline: sealed-bid delivery orders

- A duel has exactly **30 delivery orders**. Each needs **1–5 capacity units**
  and pays at most a **price ceiling of 8–28 points**.
- Each bot starts a leg with **24 capacity units**; serving an order costs
  **3 points per capacity unit**.
- On every order both bots see the order size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if it is **above cost**, **not above the ceiling**, and
  the bot still has enough capacity. Invalid bids are judged and cannot win.
- The **lowest valid bid wins**; on equal bids the fixed seat priority decides
  (seat 1 takes ties). The winner spends the capacity and earns bid − cost.
- The same 30 orders are played **twice with the seats swapped**. Higher
  combined total wins the duel; equal totals are a draw.

## Screens

1. **Arena / live duel** — pick bot A, bot B and a seed; play, pause, step
   forward/back through all 60 orders with both bids, the winner, capacity
   left and the running score visible. Click any cell in the order strip or
   any log row to jump.
2. **Replay** — open any finished duel from its seed and step through every
   order; each step explains why it was won or lost (undercut, tie priority,
   only valid bid, invalid bid, no valid bid exists), with capacity and score
   before → after. Seed and duel-log hash are shown up top.
3. **Leaderboard** — round-robin of all built-in bots, every ordered pair
   (both seat orders) on deterministic fixture seeds: played, W/D/L, league
   points (3 per win, 1 per draw), average score, for/against, plus a fixture
   matrix.
4. **Version comparison** — run version X and version Y (default Taktik v1 vs
   v2) against the same three opponents on the same seeds; see the score
   difference per matchup and the list of individual orders where the result
   changed.
5. **Developer** — the bot interface (below), paste-and-register your own bot
   for the session, and JSON export/import of a full duel log. Import
   re-computes the log hash and reports whether it matches the stored one.

## Built-in bots (all deterministic)

| Bot | Strategy |
| --- | --- |
| **Sprint** | Bids cost + 1 on everything — wins volume, earns almost nothing, runs dry early. |
| **Marge** | Bids for margin (cost + ~2.2/unit), passes on thin ceilings. |
| **Taktik v1** | Adapts to capacity pressure: cheap when capacity would expire unused, dear when scarce. |
| **Taktik v2** | v1 plus endgame maths and size awareness (big thin orders are traps, 1-unit orders are nearly free). |
| **Zufall-fix** | Seeded pseudo-random bids across the valid range with occasional passes; same seed, same bids. |

## The bot interface

A bot is a JavaScript module object with a `create` factory. `create(seedKey)`
returns the bid function; the engine calls it once per order with the
*visible* state — order size, price ceiling, and your own remaining capacity
(never the opponent's bid or capacity) — and it returns an integer bid, or
`null` to pass. Use the seed key for any randomness so duels stay replayable.

```js
{
  id: 'my-bot', name: 'MyBot', color: '#f87171',
  tagline: 'What it does, in one line.',
  create(seedKey) {              // deterministic per duel + leg
    return function bid(state) { // called once per order
      // state = {
      //   orderIndex, ordersTotal: 30, ordersLeft, // incl. current
      //   order: { size, ceiling },  // size 1-5, ceiling 8-28
      //   cost,                      // 3 * size
      //   capacity, capacityStart: 24, score,
      //   seat,                      // 0 = seat 1 (wins ties), 1 = seat 2
      //   leg                        // 1 or 2 (seats swap in leg 2)
      // }
      if (state.capacity < state.order.size) return null; // pass
      return state.cost + 2;     // integer bid, or null to pass
    };
  },
}
```

## How to add a bot

Copy an object like the one above into the `BOTS` array in
`game/src/bots.js` — it immediately joins every selector, the leaderboard and
the version comparison. For a quick experiment without editing files, paste a
bare `function bid(state) { … }` into the Developer page and register it for
the session. Then use **Version comparison** to check whether your change
actually helps, on identical opponents and seeds.

## Source layout

- `game/index.html` — page shell and styles (dark arena UI)
- `game/src/engine.js` — pure deterministic engine: seeded PRNG, order
  generation, bid judging, duel/league/version-comparison runners, log hash.
  Runs unchanged in the browser and in Node.
- `game/src/bots.js` — the five reference bots and the bot interface.
- `game/src/app.js` — the five screens, playback transports, `?shot=` poses.
- `test/engine.test.js` — engine tests: `node test/engine.test.js`
  (determinism, seat-swap totals, invalid-bid rejection, tie priority,
  league maths, version-comparison consistency).
- `main.ts` — hands the entry in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` (locally:
  `MAKEFUN_OUTPUT_DIR=out node main.ts`).
- `serve.ts` — tiny static server for local play.

MIT licensed (see LICENSE).

SPDX-License-Identifier: MIT
