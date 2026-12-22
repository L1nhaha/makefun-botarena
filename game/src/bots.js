// BotArena built-in bots — deterministic reference strategies.
//
// A bot is a module object { id, name, tagline, color, create }.
// create(seedKey) returns the bid function: bid(state) -> integer | null.
//   state = { orderIndex, ordersTotal, ordersLeft, order: {size, ceiling},
//             cost, capacity, capacityStart, score, seat, leg }
// Return an integer bid, or null to pass. A bid only counts if it is above
// cost, at or below the ceiling, and capacity >= order.size (the engine
// judges; an invalid bid simply cannot win). Deterministic bots ignore the
// seed key; Zufall-fix derives its whole stream from it, so a duel replays
// exactly. To add a bot, copy one of these objects into BOTS below.
(function (root, factory) {
  var api = factory(root.BotArena || (typeof require === 'function' ? require('./engine.js') : null));
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BotArenaBots = api;
})(typeof self !== 'undefined' ? self : globalThis, function (E) {
  'use strict';

  function clampBid(state, bid) {
    if (state.capacity < state.order.size) return null;
    if (bid <= state.cost || bid > state.order.ceiling) return null;
    return bid;
  }

  var BOTS = [
    {
      id: 'sprint', name: 'Sprint', color: '#38bdf8',
      tagline: 'Bids cost + 1 on everything. Wins volume, earns almost nothing per order, runs dry early.',
      create: function () {
        return function (s) { return clampBid(s, s.cost + 1); };
      },
    },
    {
      id: 'marge', name: 'Marge', color: '#f472b6',
      tagline: 'Only bids where the margin is fat: cost + about 2.2 per unit, and passes on thin ceilings.',
      create: function () {
        return function (s) {
          var headroom = s.order.ceiling - s.cost;
          if (headroom < 4) return null; // not worth the capacity
          return clampBid(s, s.cost + Math.max(3, Math.round(s.order.size * 2.2)));
        };
      },
    },
    {
      id: 'taktik-v1', name: 'Taktik v1', color: '#a78bfa',
      tagline: 'Adapts to capacity pressure: cheap when capacity would expire unused, dear when it is scarce.',
      create: function () {
        return function (s) {
          if (s.capacity < s.order.size) return null;
          var headroom = s.order.ceiling - s.cost;
          if (headroom < 1) return null;
          // Average order needs ~3 units; capacity that cannot be spent in
          // the orders left is worthless, so spend it cheap. Scarce
          // capacity is priced by the ceiling headroom.
          var spendable = s.ordersLeft * 3;
          var margin;
          if (s.capacity >= spendable) margin = 1;                    // expiring capacity
          else if (s.capacity >= spendable * 0.55) margin = 2;        // comfortable
          else margin = Math.max(3, Math.ceil(headroom * 0.45));      // scarce: price it
          return clampBid(s, s.cost + Math.min(margin, headroom));
        };
      },
    },
    {
      id: 'taktik-v2', name: 'Taktik v2', color: '#34d399',
      tagline: 'Taktik v1 plus endgame maths and size awareness: small orders are cheap capacity, big thin ones are traps.',
      create: function () {
        return function (s) {
          if (s.capacity < s.order.size) return null;
          var headroom = s.order.ceiling - s.cost;
          if (headroom < 1) return null;
          var spendable = s.ordersLeft * 3;
          var pressure = s.capacity / Math.max(1, spendable); // >1: capacity expires
          var margin;
          if (pressure >= 1) margin = 1;
          else if (pressure >= 0.6) margin = 2;
          else if (pressure >= 0.38) margin = Math.max(3, Math.ceil(headroom * 0.4));
          else margin = Math.max(4, Math.ceil(headroom * 0.6));
          // A 5-unit order eats a fifth of the truck: demand extra margin
          // unless capacity is expiring anyway. A 1-unit order is nearly
          // free to serve, so shave the margin to win it.
          if (pressure < 1 && s.order.size >= 4) margin += 2;
          if (s.order.size === 1 && margin > 2) margin -= 1;
          // Last orders: unspent capacity scores zero — dump it.
          if (s.ordersLeft <= 3 && s.capacity >= s.order.size) margin = Math.min(margin, 2);
          return clampBid(s, s.cost + Math.min(margin, headroom));
        };
      },
    },
    {
      id: 'zufall-fix', name: 'Zufall-fix', color: '#fbbf24',
      tagline: 'Seeded pseudo-random bids across the whole valid range, with the occasional pass. Same seed, same bids.',
      create: function (seedKey) {
        var rng = E.rngFor(seedKey);
        return function (s) {
          var roll = rng(); // always draw, so the stream stays in lockstep
          if (s.capacity < s.order.size) return null;
          var headroom = s.order.ceiling - s.cost;
          if (headroom < 1) return null;
          if (roll < 0.1) return null; // 10% passes
          return s.cost + 1 + Math.floor(rng() * headroom);
        };
      },
    },
  ];

  function botById(id) {
    for (var i = 0; i < BOTS.length; i++) if (BOTS[i].id === id) return BOTS[i];
    return null;
  }

  return { BOTS: BOTS, botById: botById };
});
