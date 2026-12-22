// BotArena engine — pure, deterministic, no DOM, no network.
// Runs unchanged in the browser (classic script, window.BotArena) and in Node
// (require) so the exact code the judge sees is the code the tests exercise.
//
// Discipline: sealed-bid delivery orders.
//   * A duel is exactly 30 orders. Each order needs 1-5 capacity units and
//     pays at most (price ceiling) 8-28 points.
//   * Each bot starts each leg with 24 capacity units. Cost is 3 points per
//     capacity unit, so an order of size s costs the winner 3*s points.
//   * Both bots see the order size, the ceiling and their own remaining
//     capacity, then submit one hidden integer bid, or pass (null).
//   * A bid is valid only if bid > cost, bid <= ceiling, and the bot still
//     has at least `size` capacity left.
//   * The lowest valid bid wins; on equal bids the fixed seat priority
//     decides (seat 1, index 0, wins ties). The winner spends `size`
//     capacity and earns bid - cost points.
//   * The same 30-order sequence is played twice with the seats swapped
//     (leg 1 and leg 2). Higher combined total wins the duel; equal totals
//     are a draw.
//   * Same seed + same two bots => byte-identical duel log (and hash).
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.BotArena = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  var ORDERS_PER_DUEL = 30;
  var START_CAPACITY = 24;
  var COST_PER_UNIT = 3;
  var SIZE_MIN = 1, SIZE_MAX = 5;
  var CEILING_MIN = 8, CEILING_MAX = 28;

  // ---- deterministic PRNG -------------------------------------------------
  // xmur3-style string hash -> uint32 seed, then mulberry32 stream.
  function hashSeed(str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  function mulberry32(seedUint) {
    var a = seedUint >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // A seeded stream for any string key: rngFor('duel:42:orders') etc.
  function rngFor(key) { return mulberry32(hashSeed(String(key))); }
  function randInt(rng, lo, hi) { return lo + Math.floor(rng() * (hi - lo + 1)); }

  // ---- orders -------------------------------------------------------------
  function generateOrders(seed) {
    var rng = rngFor('botarena:orders:' + seed);
    var orders = [];
    for (var i = 0; i < ORDERS_PER_DUEL; i++) {
      orders.push({
        size: randInt(rng, SIZE_MIN, SIZE_MAX),
        ceiling: randInt(rng, CEILING_MIN, CEILING_MAX),
      });
    }
    return orders;
  }

  // ---- bid validation -----------------------------------------------------
  // Returns {bid, valid, reason} — reason is a stable machine code.
  function judgeBid(raw, order, capacity) {
    var cost = COST_PER_UNIT * order.size;
    if (raw === null || raw === undefined) return { bid: null, valid: false, reason: 'pass' };
    if (typeof raw !== 'number' || !isFinite(raw) || Math.floor(raw) !== raw) {
      return { bid: null, valid: false, reason: 'not-an-integer' };
    }
    if (capacity < order.size) return { bid: raw, valid: false, reason: 'no-capacity' };
    if (raw <= cost) return { bid: raw, valid: false, reason: 'at-or-below-cost' };
    if (raw > order.ceiling) return { bid: raw, valid: false, reason: 'above-ceiling' };
    return { bid: raw, valid: true, reason: 'valid' };
  }

  var REASON_TEXT = {
    'pass': 'passed',
    'not-an-integer': 'bid was not an integer',
    'no-capacity': 'not enough capacity left',
    'at-or-below-cost': 'bid at or below cost',
    'above-ceiling': 'bid above the price ceiling',
    'valid': 'valid bid',
  };

  // ---- one leg ------------------------------------------------------------
  // seatBots: [botDefSeat0, botDefSeat1]; a botDef is {id, name, create(seed)}
  // and create() returns the bid function bid(state) -> integer | null.
  function playLeg(seed, legNumber, orders, seatBots) {
    var capacity = [START_CAPACITY, START_CAPACITY];
    var score = [0, 0];
    var wins = [0, 0];
    var bidFns = seatBots.map(function (bot) {
      // Per-bot, per-leg stream key: deterministic, but the two legs differ.
      return bot.create('botarena:bot:' + seed + ':' + bot.id + ':leg' + legNumber);
    });
    var steps = [];
    for (var i = 0; i < orders.length; i++) {
      var order = orders[i];
      var cost = COST_PER_UNIT * order.size;
      var judged = [0, 1].map(function (seat) {
        var state = {
          orderIndex: i,
          ordersTotal: orders.length,
          ordersLeft: orders.length - i, // including the current order
          order: { size: order.size, ceiling: order.ceiling },
          cost: cost,
          capacity: capacity[seat],
          capacityStart: START_CAPACITY,
          score: score[seat],
          seat: seat,
          leg: legNumber,
        };
        var raw;
        try { raw = bidFns[seat](state); } catch (e) { raw = null; }
        return judgeBid(raw, order, capacity[seat]);
      });

      var winnerSeat = null, profit = 0, why;
      var a = judged[0], b = judged[1];
      var name0 = seatBots[0].name, name1 = seatBots[1].name;
      if (a.valid && b.valid) {
        if (a.bid < b.bid) { winnerSeat = 0; why = name0 + ' bid ' + a.bid + ' undercuts ' + name1 + ' at ' + b.bid + ' — lowest valid bid wins.'; }
        else if (b.bid < a.bid) { winnerSeat = 1; why = name1 + ' bid ' + b.bid + ' undercuts ' + name0 + ' at ' + a.bid + ' — lowest valid bid wins.'; }
        else { winnerSeat = 0; why = 'Tie at ' + a.bid + ' — fixed seat priority decides: seat 1 (' + name0 + ') takes the order.'; }
      } else if (a.valid || b.valid) {
        winnerSeat = a.valid ? 0 : 1;
        var loser = a.valid ? b : a;
        var loserName = a.valid ? name1 : name0;
        var winnerName = a.valid ? name0 : name1;
        why = 'Only valid bid: ' + winnerName + ' at ' + judged[winnerSeat].bid +
          ' (' + loserName + ' ' + REASON_TEXT[loser.reason] + ').';
      } else if (cost >= order.ceiling) {
        why = 'No winner — no valid bid exists: cost ' + cost + ' is not below the ceiling ' + order.ceiling + '.';
      } else {
        why = 'No winner — ' + name0 + ' ' + REASON_TEXT[a.reason] + ', ' + name1 + ' ' + REASON_TEXT[b.reason] + '.';
      }
      if (winnerSeat !== null) {
        profit = judged[winnerSeat].bid - cost;
        capacity[winnerSeat] -= order.size;
        score[winnerSeat] += profit;
        wins[winnerSeat] += 1;
      }
      steps.push({
        i: i, size: order.size, ceiling: order.ceiling, cost: cost,
        bids: judged, winnerSeat: winnerSeat, profit: profit, why: why,
        capacityAfter: capacity.slice(), scoreAfter: score.slice(),
      });
    }
    return {
      leg: legNumber,
      seats: [seatBots[0].id, seatBots[1].id],
      seatNames: [seatBots[0].name, seatBots[1].name],
      steps: steps, score: score, wins: wins,
      capacityLeft: capacity.slice(),
    };
  }

  // ---- a full duel: same orders twice, seats swapped ----------------------
  function runDuel(seed, botA, botB) {
    seed = String(seed);
    var orders = generateOrders(seed);
    var leg1 = playLeg(seed, 1, orders, [botA, botB]);
    var leg2 = playLeg(seed, 2, orders, [botB, botA]);
    var totalA = leg1.score[0] + leg2.score[1];
    var totalB = leg1.score[1] + leg2.score[0];
    var log = {
      app: 'BotArena', version: 1, discipline: 'sealed-bid-delivery',
      seed: seed,
      bots: [botA.id, botB.id],
      botNames: [botA.name, botB.name],
      orders: orders,
      legs: [leg1, leg2],
      totals: [totalA, totalB], // [botA, botB]
      result: totalA > totalB ? 'A' : totalB > totalA ? 'B' : 'draw',
    };
    log.hash = logHash(log);
    return log;
  }

  // Short hash of the duel log: FNV-1a 32-bit over the canonical JSON of the
  // log without the hash field itself, as 8 hex characters.
  function logHash(log) {
    var copy = {};
    Object.keys(log).forEach(function (k) { if (k !== 'hash') copy[k] = log[k]; });
    var s = JSON.stringify(copy);
    var h = 0x811c9dc5;
    for (var i = 0; i < s.length; i++) {
      // FNV-1a over UTF-16 code units folded to bytes; stable across runs.
      var c = s.charCodeAt(i);
      h ^= c & 0xff; h = Math.imul(h, 0x01000193);
      h ^= (c >> 8) & 0xff; h = Math.imul(h, 0x01000193);
    }
    return ('0000000' + (h >>> 0).toString(16)).slice(-8);
  }

  // ---- league: round-robin, every ordered pair (both seat orders) ---------
  // Each fixture is a full duel (itself two seat-swapped legs) on its own
  // deterministic seed derived from the league seed.
  function runLeague(leagueSeed, bots) {
    var fixtures = [];
    var table = {};
    bots.forEach(function (b) {
      table[b.id] = { id: b.id, name: b.name, played: 0, won: 0, drawn: 0, lost: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
    });
    var n = 0;
    bots.forEach(function (home) {
      bots.forEach(function (away) {
        if (home.id === away.id) return;
        var seed = String(leagueSeed) + '-f' + (++n);
        var log = runDuel(seed, home, away);
        fixtures.push({ seed: seed, home: home.id, away: away.id, totals: log.totals, result: log.result, hash: log.hash });
        var H = table[home.id], A = table[away.id];
        H.played++; A.played++;
        H.scoreFor += log.totals[0]; H.scoreAgainst += log.totals[1];
        A.scoreFor += log.totals[1]; A.scoreAgainst += log.totals[0];
        if (log.result === 'A') { H.won++; A.lost++; H.points += 3; }
        else if (log.result === 'B') { A.won++; H.lost++; A.points += 3; }
        else { H.drawn++; A.drawn++; H.points += 1; A.points += 1; }
      });
    });
    var rows = bots.map(function (b) {
      var r = table[b.id];
      r.avgScore = r.played ? r.scoreFor / r.played : 0;
      return r;
    }).sort(function (x, y) {
      return y.points - x.points || y.avgScore - x.avgScore || (y.scoreFor - y.scoreAgainst) - (x.scoreFor - x.scoreAgainst) || x.name.localeCompare(y.name);
    });
    return { seed: String(leagueSeed), fixtures: fixtures, rows: rows };
  }

  // ---- version comparison ---------------------------------------------------
  // botX and botY each face the same opponents on the same seeds. Returns
  // per-matchup summaries plus every order whose outcome changed between
  // the X run and the Y run (winner side or the version bot's profit).
  function compareVersions(botX, botY, opponents, seeds) {
    var matchups = [];
    var changed = [];
    var summary = {
      X: { won: 0, drawn: 0, lost: 0, score: 0, duels: 0 },
      Y: { won: 0, drawn: 0, lost: 0, score: 0, duels: 0 },
    };
    opponents.forEach(function (opp) {
      seeds.forEach(function (seed) {
        var logX = runDuel(seed, botX, opp);
        var logY = runDuel(seed, botY, opp);
        matchups.push({
          opponent: opp.id, opponentName: opp.name, seed: String(seed),
          xTotals: logX.totals, yTotals: logY.totals,
          xResult: logX.result, yResult: logY.result,
          xHash: logX.hash, yHash: logY.hash,
        });
        [['X', logX], ['Y', logY]].forEach(function (pair) {
          var s = summary[pair[0]], log = pair[1];
          s.duels++; s.score += log.totals[0];
          if (log.result === 'A') s.won++; else if (log.result === 'B') s.lost++; else s.drawn++;
        });
        for (var leg = 0; leg < 2; leg++) {
          for (var i = 0; i < ORDERS_PER_DUEL; i++) {
            var sx = logX.legs[leg].steps[i], sy = logY.legs[leg].steps[i];
            // Winner from the version bot's point of view. The version bot
            // sits in seat 0 in leg 1 and seat 1 in leg 2 of both runs.
            var vSeat = leg === 0 ? 0 : 1;
            var sideX = sx.winnerSeat === null ? 'none' : sx.winnerSeat === vSeat ? 'version' : 'opponent';
            var sideY = sy.winnerSeat === null ? 'none' : sy.winnerSeat === vSeat ? 'version' : 'opponent';
            var profitX = sideX === 'version' ? sx.profit : 0;
            var profitY = sideY === 'version' ? sy.profit : 0;
            if (sideX !== sideY || profitX !== profitY) {
              changed.push({
                opponent: opp.id, opponentName: opp.name, seed: String(seed),
                leg: leg + 1, order: i + 1, size: sx.size, ceiling: sx.ceiling,
                xBid: sx.bids[vSeat].bid, yBid: sy.bids[vSeat].bid,
                oppBidX: sx.bids[1 - vSeat].bid, oppBidY: sy.bids[1 - vSeat].bid,
                xSide: sideX, ySide: sideY, xProfit: profitX, yProfit: profitY,
              });
            }
          }
        }
      });
    });
    summary.X.avgScore = summary.X.duels ? summary.X.score / summary.X.duels : 0;
    summary.Y.avgScore = summary.Y.duels ? summary.Y.score / summary.Y.duels : 0;
    return { matchups: matchups, changed: changed, summary: summary };
  }

  return {
    ORDERS_PER_DUEL: ORDERS_PER_DUEL, START_CAPACITY: START_CAPACITY,
    COST_PER_UNIT: COST_PER_UNIT, REASON_TEXT: REASON_TEXT,
    hashSeed: hashSeed, rngFor: rngFor, randInt: randInt,
    generateOrders: generateOrders, judgeBid: judgeBid,
    runDuel: runDuel, logHash: logHash,
    runLeague: runLeague, compareVersions: compareVersions,
  };
});
