// BotArena engine tests — run with: node test/engine.test.js
// Exercises the exact engine/bots files the browser loads.
'use strict';
const assert = require('node:assert');
const E = require('../game/src/engine.js');
const B = require('../game/src/bots.js');
let passed = 0;
function check(name, fn) { fn(); passed++; console.log('ok -', name); }

// Orders: exactly 30, size 1-5, ceiling 8-28, deterministic per seed.
check('order generation bounds + determinism', () => {
  for (const seed of ['1', '20261223', 'abc', '']) {
    const o = E.generateOrders(seed);
    assert.strictEqual(o.length, 30);
    for (const x of o) {
      assert.ok(x.size >= 1 && x.size <= 5, 'size range');
      assert.ok(x.ceiling >= 8 && x.ceiling <= 28, 'ceiling range');
    }
    assert.deepStrictEqual(o, E.generateOrders(seed));
  }
  assert.notDeepStrictEqual(E.generateOrders('1'), E.generateOrders('2'));
});

// Determinism: same seed + bots => identical log and hash, incl. Zufall-fix.
check('duel determinism (identical log + hash twice)', () => {
  for (const [a, b] of [['sprint', 'marge'], ['zufall-fix', 'taktik-v2'], ['taktik-v1', 'taktik-v2']]) {
    const l1 = E.runDuel('20261223', B.botById(a), B.botById(b));
    const l2 = E.runDuel('20261223', B.botById(a), B.botById(b));
    assert.strictEqual(JSON.stringify(l1), JSON.stringify(l2));
    assert.strictEqual(l1.hash, l2.hash);
    assert.match(l1.hash, /^[0-9a-f]{8}$/);
    assert.strictEqual(E.logHash(l1), l1.hash);
  }
});

// Seat swap: both legs play the same 30 orders; totals are the leg sums;
// swapping the matchup mirrors totals for deterministic bots.
check('seat-swap structure and totals', () => {
  const a = B.botById('taktik-v2'), b = B.botById('marge');
  const log = E.runDuel('42', a, b);
  assert.deepStrictEqual(log.legs[0].seats, ['taktik-v2', 'marge']);
  assert.deepStrictEqual(log.legs[1].seats, ['marge', 'taktik-v2']);
  for (let i = 0; i < 30; i++) {
    assert.strictEqual(log.legs[0].steps[i].size, log.orders[i].size);
    assert.strictEqual(log.legs[1].steps[i].size, log.orders[i].size);
    assert.strictEqual(log.legs[0].steps[i].ceiling, log.legs[1].steps[i].ceiling);
  }
  assert.strictEqual(log.totals[0], log.legs[0].score[0] + log.legs[1].score[1]);
  assert.strictEqual(log.totals[1], log.legs[0].score[1] + log.legs[1].score[0]);
  const mirror = E.runDuel('42', b, a);
  assert.deepStrictEqual(mirror.totals, [log.totals[1], log.totals[0]]);
});

// Rules on every step of many duels: validity, winner, profit, capacity.
check('step rules hold across all bot pairs and seeds', () => {
  for (const seed of ['7', '20261223', 'league-3']) {
    for (const a of B.BOTS) for (const b of B.BOTS) {
      if (a.id === b.id) continue;
      const log = E.runDuel(seed, a, b);
      for (const leg of log.legs) {
        let cap = [24, 24], score = [0, 0];
        for (const s of leg.steps) {
          assert.strictEqual(s.cost, 3 * s.size);
          s.bids.forEach((j, seat) => {
            if (j.valid) {
              assert.ok(j.bid > s.cost && j.bid <= s.ceiling, 'valid bid range');
              assert.ok(cap[seat] >= s.size, 'valid bid had capacity');
            }
          });
          const valid = s.bids.map((j, seat) => j.valid ? seat : -1).filter(x => x >= 0);
          if (valid.length === 0) {
            assert.strictEqual(s.winnerSeat, null);
            assert.strictEqual(s.profit, 0);
          } else {
            const lowest = Math.min(...valid.map(seat => s.bids[seat].bid));
            assert.strictEqual(s.bids[s.winnerSeat].bid, lowest, 'lowest valid bid wins');
            if (valid.length === 2 && s.bids[0].bid === s.bids[1].bid) {
              assert.strictEqual(s.winnerSeat, 0, 'seat 1 wins ties');
            }
            assert.strictEqual(s.profit, s.bids[s.winnerSeat].bid - s.cost);
            cap[s.winnerSeat] -= s.size;
            score[s.winnerSeat] += s.profit;
          }
          assert.deepStrictEqual(s.capacityAfter, cap);
          assert.deepStrictEqual(s.scoreAfter, score);
          assert.ok(cap[0] >= 0 && cap[1] >= 0, 'capacity never negative');
        }
        assert.deepStrictEqual(leg.score, score);
      }
    }
  }
});

// Invalid bids are judged and can never win.
check('invalid bids rejected with reasons', () => {
  const order = { size: 2, ceiling: 20 }; // cost 6
  assert.deepStrictEqual(E.judgeBid(null, order, 24), { bid: null, valid: false, reason: 'pass' });
  assert.strictEqual(E.judgeBid(6, order, 24).reason, 'at-or-below-cost');
  assert.strictEqual(E.judgeBid(3, order, 24).reason, 'at-or-below-cost');
  assert.strictEqual(E.judgeBid(21, order, 24).reason, 'above-ceiling');
  assert.strictEqual(E.judgeBid(10, order, 1).reason, 'no-capacity');
  assert.strictEqual(E.judgeBid(10.5, order, 24).reason, 'not-an-integer');
  assert.strictEqual(E.judgeBid('10', order, 24).reason, 'not-an-integer');
  assert.deepStrictEqual(E.judgeBid(7, order, 24), { bid: 7, valid: true, reason: 'valid' });
  // A cheating bot bidding 1 (below cost) or 999 wins nothing, ever.
  const cheat = { id: 'cheat', name: 'Cheat', create: () => () => 1 };
  const greedy = { id: 'greedy', name: 'Greedy', create: () => () => 999 };
  const log = E.runDuel('9', cheat, greedy);
  assert.deepStrictEqual(log.totals, [0, 0]);
  assert.strictEqual(log.result, 'draw');
});

// Tie-break: identical bids -> seat 1 (index 0) takes every tied order.
check('equal bids go to seat priority', () => {
  const twin = id => ({ id, name: id, create: () => s => (s.capacity >= s.order.size && s.cost + 2 <= s.order.ceiling ? s.cost + 2 : null) });
  const log = E.runDuel('5', twin('twin-a'), twin('twin-b'));
  for (const leg of log.legs) {
    for (const s of leg.steps) {
      if (s.bids[0].valid && s.bids[1].valid) assert.strictEqual(s.winnerSeat, 0);
    }
  }
  // Seat priority is worth something, but the swap balances it: totals equal.
  assert.strictEqual(log.totals[0], log.totals[1]);
  assert.strictEqual(log.result, 'draw');
});

// League: ordered pairs, points 3/1/0, avg score, deterministic.
check('league round-robin maths', () => {
  const lg = E.runLeague('20261223', B.BOTS);
  assert.strictEqual(lg.fixtures.length, 20); // 5 bots, both seat orders
  for (const r of lg.rows) {
    assert.strictEqual(r.played, 8);
    assert.strictEqual(r.won + r.drawn + r.lost, 8);
    assert.strictEqual(r.points, r.won * 3 + r.drawn);
    assert.ok(Math.abs(r.avgScore - r.scoreFor / 8) < 1e-9);
  }
  assert.strictEqual(JSON.stringify(lg), JSON.stringify(E.runLeague('20261223', B.BOTS)));
  const sorted = [...lg.rows].sort((x, y) => y.points - x.points);
  assert.strictEqual(lg.rows[0].points, sorted[0].points);
});

// Version comparison: same opponents/seeds, changed orders are real changes.
check('version comparison consistency', () => {
  const opps = ['sprint', 'marge', 'zufall-fix'].map(id => B.botById(id));
  const cmp = E.compareVersions(B.botById('taktik-v1'), B.botById('taktik-v2'), opps, ['20261223', '20261224']);
  assert.strictEqual(cmp.matchups.length, 6);
  assert.strictEqual(cmp.summary.X.duels, 6);
  assert.strictEqual(cmp.summary.Y.duels, 6);
  assert.ok(cmp.changed.length > 0, 'v1 and v2 differ somewhere');
  for (const c of cmp.changed) {
    assert.ok(c.xSide !== c.ySide || c.xProfit !== c.yProfit);
    assert.ok(c.order >= 1 && c.order <= 30 && (c.leg === 1 || c.leg === 2));
  }
  // Identical versions change nothing.
  const same = E.compareVersions(B.botById('taktik-v1'), B.botById('taktik-v1'), opps, ['20261223']);
  assert.strictEqual(same.changed.length, 0);
  assert.strictEqual(same.summary.X.score, same.summary.Y.score);
});

console.log('\nAll ' + passed + ' checks passed.');
