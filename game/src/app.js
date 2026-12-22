// BotArena UI — renders the five screens from the pure engine in engine.js.
// No network, no libraries; everything below is DOM + the deterministic log.
(function () {
  'use strict';
  var E = window.BotArena, Bots = window.BotArenaBots;
  var registry = Bots.BOTS.slice(); // built-ins + session custom bots

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function botById(id) {
    for (var i = 0; i < registry.length; i++) if (registry[i].id === id) return registry[i];
    return null;
  }
  function botColor(id, fallback) { var b = botById(id); return b ? b.color : fallback; }

  // ---- duel log helpers -----------------------------------------------------
  // Flattened view of one step from bot A's / bot B's point of view.
  function stepInfo(log, idx) {
    var leg = idx < 30 ? 0 : 1, step = log.legs[leg].steps[idx % 30];
    var aSeat = leg === 0 ? 0 : 1;
    return {
      idx: idx, leg: leg + 1, step: step, aSeat: aSeat,
      bidA: step.bids[aSeat], bidB: step.bids[1 - aSeat],
      winner: step.winnerSeat === null ? null : step.winnerSeat === aSeat ? 'A' : 'B',
    };
  }
  // snapshots[pos] = state after `pos` revealed steps (pos 0..60).
  function snapshots(log) {
    var snaps = [{ capA: 24, capB: 24, totalA: 0, totalB: 0, legA: 0, legB: 0, winsA: 0, winsB: 0 }];
    var totalA = 0, totalB = 0, winsA = 0, winsB = 0;
    for (var idx = 0; idx < 60; idx++) {
      var info = stepInfo(log, idx), s = info.step;
      if (info.winner === 'A') { totalA += s.profit; winsA++; }
      if (info.winner === 'B') { totalB += s.profit; winsB++; }
      snaps.push({
        capA: s.capacityAfter[info.aSeat], capB: s.capacityAfter[1 - info.aSeat],
        totalA: totalA, totalB: totalB,
        legA: s.scoreAfter[info.aSeat], legB: s.scoreAfter[1 - info.aSeat],
        winsA: winsA, winsB: winsB,
      });
    }
    return snaps;
  }
  function bidText(j) {
    if (j.reason === 'pass') return 'PASS';
    if (j.bid === null) return '—';
    return String(j.bid);
  }
  function warn(j) { return !j.valid && j.reason !== 'pass' ? ' ⚠' : ''; }
  function bidNote(j, step) {
    if (j.valid) return 'valid · profit if it wins +' + (j.bid - step.cost);
    return {
      'pass': 'sat this one out',
      'not-an-integer': '⚠ not an integer — cannot win',
      'no-capacity': '⚠ not enough capacity — cannot win',
      'at-or-below-cost': '⚠ at/below cost ' + step.cost + ' — cannot win',
      'above-ceiling': '⚠ above ceiling ' + step.ceiling + ' — cannot win',
    }[j.reason] || '';
  }
  function resultText(log) {
    if (log.result === 'draw') return '🤝 Draw — ' + log.totals[0] + ' : ' + log.totals[1] + ' after both legs';
    var w = log.result === 'A' ? 0 : 1;
    return '🏆 ' + log.botNames[w] + ' wins the duel ' + log.totals[w] + ' : ' + log.totals[1 - w] +
      '  (leg 1 ' + log.legs[0].score[0] + ':' + log.legs[0].score[1] +
      ' · leg 2 ' + log.legs[1].score[0] + ':' + log.legs[1].score[1] + ', seats swapped)';
  }

  // ---- shared stage pieces --------------------------------------------------
  function botPanelHTML(log, side, snap, info, revealed) {
    var id = log.bots[side === 'A' ? 0 : 1], name = log.botNames[side === 'A' ? 0 : 1];
    var bot = botById(id), color = botColor(id, side === 'A' ? '#38bdf8' : '#f472b6');
    var cap = side === 'A' ? snap.capA : snap.capB;
    var total = side === 'A' ? snap.totalA : snap.totalB;
    var legScore = side === 'A' ? snap.legA : snap.legB;
    var wins = side === 'A' ? snap.winsA : snap.winsB;
    var seatNo = info ? (side === 'A' ? info.aSeat : 1 - info.aSeat) + 1 : (side === 'A' ? 1 : 2);
    var judged = info ? (side === 'A' ? info.bidA : info.bidB) : null;
    var isWinner = revealed && info && info.winner === side;
    return '<div class="crown">★ won this order +' + (info ? info.step.profit : 0) + '</div>' +
      '<div class="bothead"><span class="dot" style="background:' + color + ';color:' + color + '"></span>' +
      '<span class="botname">' + esc(name) + '</span>' +
      '<span class="seat">BOT ' + side + ' · SEAT ' + seatNo + (seatNo === 1 ? ' · TIE PRIORITY' : '') + '</span></div>' +
      '<div class="tagline">' + esc(bot ? bot.tagline : 'Imported from a duel log.') + '</div>' +
      '<div class="scorerow"><span class="bigscore" style="color:' + color + '">' + total + '</span>' +
      '<span class="legscore">duel total<br>this leg <b>' + legScore + '</b> · orders won <b>' + wins + '</b></span></div>' +
      '<div class="caplabel"><span>Capacity left</span><span>' + cap + ' / 24 units</span></div>' +
      '<div class="capbar"><div class="capfill" style="width:' + (cap / 24 * 100) + '%;background:' + color + '"></div></div>' +
      '<div class="bidbox"><div><div class="blabel">Sealed bid</div>' +
      '<div class="bidnote">' + (revealed && judged ? esc(bidNote(judged, info.step)) : 'hidden until reveal') + '</div></div>' +
      '<span class="bidval" style="color:' + (revealed ? color : 'var(--faint)') + '">' +
      (revealed && judged ? bidText(judged) : '•••') + '</span></div>';
  }
  function orderCardHTML(log, pos) {
    var idx = Math.min(Math.max(pos - 1, 0), 59);
    var info = stepInfo(log, idx), s = info.step, revealed = pos > 0;
    var pips = '';
    for (var i = 0; i < 5; i++) pips += '<span class="pip' + (i < s.size ? ' on' : '') + '"></span>';
    var why = !revealed
      ? 'Bids are sealed. Press <b>▶ Play</b> or <b>Step ▶</b> to reveal both bids for order #1.'
      : esc(s.why) + (info.winner ? ' <span class="profit">+' + s.profit + ' pts</span>' : '');
    var next = pos > 0 && pos < 60
      ? '<div class="note" style="margin-top:10px">Next: leg ' + stepInfo(log, pos).leg +
        ' · order #' + (pos % 30 + 1) + ' · size ' + log.orders[pos % 30].size +
        ' · ceiling ' + log.orders[pos % 30].ceiling + '</div>'
      : pos >= 60 ? '<div class="note" style="margin-top:10px">Duel complete — 60 orders played.</div>' : '';
    return '<div class="ono">ORDER #' + (idx % 30 + 1) + ' / 30</div>' +
      '<div class="leg">Leg ' + info.leg + ' of 2' + (info.leg === 2 ? ' — seats swapped, same orders' : '') + '</div>' +
      '<div class="pips">' + pips + '</div>' +
      '<div class="osize">needs <b>' + s.size + '</b> capacity unit' + (s.size > 1 ? 's' : '') + '</div>' +
      '<div class="ostat"><div><div class="v">' + s.ceiling + '</div><div class="k">Ceiling</div></div>' +
      '<div><div class="v">' + s.cost + '</div><div class="k">Cost 3×' + s.size + '</div></div>' +
      '<div><div class="v" style="color:' + (s.ceiling - s.cost > 0 ? 'var(--green)' : 'var(--red)') + '">' +
      (s.ceiling - s.cost) + '</div><div class="k">Headroom</div></div></div>' +
      '<div class="why">' + why + '</div>' + next;
  }

  // ---- selectors --------------------------------------------------------------
  function fillSelect(sel, value) {
    sel.innerHTML = registry.map(function (b) {
      return '<option value="' + b.id + '">' + esc(b.name) + '</option>';
    }).join('');
    if (value && botById(value)) sel.value = value;
  }
  function refreshSelects() {
    [['selA', 'taktik-v2'], ['selB', 'marge'], ['repSelA', 'taktik-v2'], ['repSelB', 'marge'],
     ['verX', 'taktik-v1'], ['verY', 'taktik-v2']].forEach(function (pair) {
      var sel = $(pair[0]), cur = sel.value || pair[1];
      fillSelect(sel, cur);
    });
    $('verOpps').innerHTML = registry.map(function (b) {
      var checked = ['sprint', 'marge', 'zufall-fix'].indexOf(b.id) >= 0 ? ' checked' : '';
      return '<label><input type="checkbox" value="' + b.id + '"' + checked + '> ' + esc(b.name) + '</label>';
    }).join('');
  }

  // ---- generic transport ------------------------------------------------------
  function makePlayer(getPos, setPos, btn, delayFn) {
    var timer = null;
    function stop() { if (timer) { clearInterval(timer); timer = null; btn.textContent = '▶ Play'; } }
    function tick() {
      if (getPos() >= 60) { stop(); return; }
      setPos(getPos() + 1);
      if (getPos() >= 60) stop();
    }
    btn.addEventListener('click', function () {
      if (timer) { stop(); return; }
      if (getPos() >= 60) setPos(0);
      btn.textContent = '⏸ Pause';
      timer = setInterval(tick, delayFn());
    });
    return { stop: stop, restart: function () { if (timer) { stop(); btn.click(); } } };
  }

  // ================= ARENA =================
  var arena = { log: null, snaps: null, pos: 0 };
  var arenaPlayer = makePlayer(
    function () { return arena.pos; },
    function (p) { arena.pos = Math.max(0, Math.min(60, p)); renderArena(); },
    $('tPlay'), function () { return Number($('speedSel').value); });

  function newArenaDuel(pos) {
    arenaPlayer.stop();
    arena.log = E.runDuel($('seedIn').value.trim() || '0', botById($('selA').value), botById($('selB').value));
    arena.snaps = snapshots(arena.log);
    arena.pos = pos || 0;
    renderArena();
  }
  function renderArena() {
    var log = arena.log, pos = arena.pos, snap = arena.snaps[pos];
    var info = pos > 0 ? stepInfo(log, pos - 1) : stepInfo(log, 0);
    $('panelA').innerHTML = botPanelHTML(log, 'A', snap, info, pos > 0);
    $('panelB').innerHTML = botPanelHTML(log, 'B', snap, info, pos > 0);
    $('panelA').className = 'botpanel' + (pos > 0 && info.winner === 'A' ? ' winner' : '');
    $('panelB').className = 'botpanel' + (pos > 0 && info.winner === 'B' ? ' winner' : '');
    $('orderCard').innerHTML = orderCardHTML(log, pos);
    $('posLabel').textContent = pos === 0 ? 'ready · 60 orders'
      : 'leg ' + info.leg + ' · order ' + ((pos - 1) % 30 + 1) + '/30 · ' + pos + '/60 revealed';
    var banner = $('resultBanner');
    if (pos >= 60) { banner.style.display = 'block'; banner.textContent = resultText(log); }
    else banner.style.display = 'none';
    $('headchip').innerHTML = 'arena duel · seed <b>' + esc(log.seed) + '</b><br>duel-log hash <b>#' + log.hash + '</b>';
    // order strip
    var rows = '';
    for (var leg = 0; leg < 2; leg++) {
      rows += '<div class="striprow"><span class="slabel">Leg ' + (leg + 1) + (leg ? ' · swapped' : '') + '</span>';
      for (var i = 0; i < 30; i++) {
        var idx = leg * 30 + i, inf = stepInfo(log, idx), shown = idx < pos;
        var bg = !shown ? '' : inf.winner === 'A' ? botColor(log.bots[0], '#38bdf8')
          : inf.winner === 'B' ? botColor(log.bots[1], '#f472b6') : '#334155';
        rows += '<button class="cell' + (idx === pos - 1 ? ' cur' : '') + '" data-idx="' + idx + '" ' +
          'style="' + (shown ? 'background:' + bg + ';color:#0a0e16;font-weight:700' : '') + '" ' +
          'title="Leg ' + (leg + 1) + ' order #' + (i + 1) + '">' + (i + 1) + '</button>';
      }
      rows += '</div>';
    }
    $('stripRows').innerHTML = rows;
    $('stripLegend').innerHTML =
      '<span><i style="background:' + botColor(log.bots[0], '#38bdf8') + '"></i>' + esc(log.botNames[0]) + ' won</span>' +
      '<span><i style="background:' + botColor(log.bots[1], '#f472b6') + '"></i>' + esc(log.botNames[1]) + ' won</span>' +
      '<span><i style="background:#334155"></i>no winner</span>' +
      '<span>click any cell to jump there</span>';
    Array.prototype.forEach.call($('stripRows').querySelectorAll('.cell'), function (c) {
      c.addEventListener('click', function () { arenaPlayer.stop(); arena.pos = Number(c.dataset.idx) + 1; renderArena(); });
    });
    // log table (revealed only)
    $('thBidA').textContent = log.botNames[0] + ' bid';
    $('thBidB').textContent = log.botNames[1] + ' bid';
    var html = '';
    for (var k = 0; k < pos; k++) {
      var inf2 = stepInfo(log, k), s = inf2.step, sn = arena.snaps[k + 1];
      html += '<tr class="clickable' + (k === pos - 1 ? ' cur' : '') + '" data-idx="' + k + '">' +
        '<td class="l">L' + inf2.leg + ' · #' + (k % 30 + 1) + '</td>' +
        '<td class="l">size ' + s.size + ' · ceil ' + s.ceiling + '</td>' +
        '<td>' + bidText(inf2.bidA) + warn(inf2.bidA) + '</td>' +
        '<td>' + bidText(inf2.bidB) + warn(inf2.bidB) + '</td>' +
        '<td class="l">' + (inf2.winner ? esc(log.botNames[inf2.winner === 'A' ? 0 : 1]) : '— none') + '</td>' +
        '<td>' + (inf2.winner ? '+' + s.profit : '0') + '</td>' +
        '<td>' + sn.totalA + '–' + sn.totalB + '</td></tr>';
    }
    $('arenaLog').innerHTML = html || '<tr><td class="l" colspan="7" style="color:var(--muted)">No orders revealed yet.</td></tr>';
    Array.prototype.forEach.call($('arenaLog').querySelectorAll('tr.clickable'), function (r) {
      r.addEventListener('click', function () { arenaPlayer.stop(); arena.pos = Number(r.dataset.idx) + 1; renderArena(); });
    });
    var wrap = $('arenaLogWrap'); wrap.scrollTop = wrap.scrollHeight;
    // duel card
    $('duelCard').innerHTML =
      '<div class="kv"><span>Matchup</span><b>' + esc(log.botNames[0]) + ' vs ' + esc(log.botNames[1]) + '</b></div>' +
      '<div class="kv"><span>Seed</span><b>' + esc(log.seed) + '</b></div>' +
      '<div class="kv"><span>Duel-log hash</span><b style="color:var(--amber)">#' + log.hash + '</b></div>' +
      '<div class="kv"><span>Leg 1 (A in seat 1)</span><b>' + log.legs[0].score[0] + ' : ' + log.legs[0].score[1] + '</b></div>' +
      '<div class="kv"><span>Leg 2 (seats swapped)</span><b>' + log.legs[1].score[0] + ' : ' + log.legs[1].score[1] + '</b></div>' +
      '<div class="kv"><span>Final totals</span><b>' + log.totals[0] + ' : ' + log.totals[1] + '</b></div>' +
      '<p class="note">Same seed + same bots always reproduce this exact log — open it in ' +
      '<a href="#" id="toReplay">Replay</a> or export it from the Developer page.</p>';
    $('toReplay').addEventListener('click', function (ev) {
      ev.preventDefault();
      $('repSelA').value = log.bots[0]; $('repSelB').value = log.bots[1]; $('repSeed').value = log.seed;
      loadReplay(Math.max(1, arena.pos)); switchView('replay');
    });
    $('exportInfo').innerHTML = 'Current arena duel: <b>' + esc(log.botNames[0]) + ' vs ' + esc(log.botNames[1]) +
      '</b> · seed <span style="font-family:var(--mono)">' + esc(log.seed) + '</span> · hash ' +
      '<span style="font-family:var(--mono);color:var(--amber)">#' + log.hash + '</span> · ' +
      'final ' + log.totals[0] + ':' + log.totals[1] + '. The JSON holds all 60 orders with bids, ' +
      'validity, capacity and score after every step.';
  }
  $('newDuelBtn').addEventListener('click', function () { newArenaDuel(0); });
  $('diceBtn').addEventListener('click', function () {
    $('seedIn').value = String(Math.floor(Math.random() * 90000000) + 10000000); newArenaDuel(0);
  });
  $('selA').addEventListener('change', function () { newArenaDuel(0); });
  $('selB').addEventListener('change', function () { newArenaDuel(0); });
  $('tStart').addEventListener('click', function () { arenaPlayer.stop(); arena.pos = 0; renderArena(); });
  $('tBack').addEventListener('click', function () { arenaPlayer.stop(); arena.pos = Math.max(0, arena.pos - 1); renderArena(); });
  $('tFwd').addEventListener('click', function () { arenaPlayer.stop(); arena.pos = Math.min(60, arena.pos + 1); renderArena(); });
  $('tEnd').addEventListener('click', function () { arenaPlayer.stop(); arena.pos = 60; renderArena(); });
  $('speedSel').addEventListener('change', function () { arenaPlayer.restart(); });

  // ================= REPLAY =================
  var replay = { log: null, snaps: null, pos: 1 };
  var replayPlayer = makePlayer(
    function () { return replay.pos; },
    function (p) { replay.pos = Math.max(0, Math.min(60, p)); renderReplay(); },
    $('rPlay'), function () { return 800; });

  function loadReplay(pos, importedLog) {
    replayPlayer.stop();
    replay.log = importedLog || E.runDuel($('repSeed').value.trim() || '0',
      botById($('repSelA').value), botById($('repSelB').value));
    replay.snaps = snapshots(replay.log);
    replay.pos = pos || 1;
    renderReplay();
  }
  function renderReplay() {
    var log = replay.log, pos = replay.pos;
    var idx = Math.min(Math.max(pos - 1, 0), 59), info = stepInfo(log, idx), s = info.step;
    var before = replay.snaps[idx], after = replay.snaps[idx + 1];
    $('repHead').innerHTML =
      '<span style="font-size:19px;font-weight:800">' + esc(log.botNames[0]) +
      ' <span style="color:var(--faint)">vs</span> ' + esc(log.botNames[1]) + '</span>' +
      '<span class="hashline">seed <b>' + esc(log.seed) + '</b></span>' +
      '<span class="hashline">duel-log hash <b>#' + log.hash + '</b></span>' +
      '<span class="note">' + esc(resultText(log)) + '</span>';
    $('repPosLabel').textContent = 'leg ' + info.leg + ' · order ' + (idx % 30 + 1) + '/30 · step ' + pos + '/60';
    $('rthA').textContent = log.botNames[0] + ' bid';
    $('rthB').textContent = log.botNames[1] + ' bid';
    var html = '';
    for (var k = 0; k < 60; k++) {
      var inf = stepInfo(log, k), st = inf.step, sn = replay.snaps[k + 1];
      var dim = k >= pos ? ' style="opacity:.45"' : '';
      html += '<tr class="clickable' + (k === idx ? ' cur' : '') + '" data-idx="' + k + '"' + dim + '>' +
        '<td class="l">L' + inf.leg + ' · #' + (k % 30 + 1) + '</td>' +
        '<td class="l">' + st.size + ' · ' + st.ceiling + ' · ' + st.cost + '</td>' +
        '<td>' + bidText(inf.bidA) + warn(inf.bidA) + '</td>' +
        '<td>' + bidText(inf.bidB) + warn(inf.bidB) + '</td>' +
        '<td class="l">' + (inf.winner ? esc(log.botNames[inf.winner === 'A' ? 0 : 1]) : '— none') + '</td>' +
        '<td>' + (inf.winner ? '+' + st.profit : '0') + '</td>' +
        '<td>' + sn.capA + '–' + sn.capB + '</td><td>' + sn.totalA + '–' + sn.totalB + '</td></tr>';
    }
    $('repTable').innerHTML = html;
    Array.prototype.forEach.call($('repTable').querySelectorAll('tr.clickable'), function (r) {
      r.addEventListener('click', function () { replayPlayer.stop(); replay.pos = Number(r.dataset.idx) + 1; renderReplay(); });
    });
    var cur = $('repTable').querySelector('tr.cur');
    if (cur) $('repTableWrap').scrollTop = Math.max(0, cur.offsetTop - 150);
    $('repOrderCard').innerHTML = orderCardHTML(log, Math.max(pos, 1));
    $('repWhy').innerHTML = '<b>Leg ' + info.leg + ', order #' + (idx % 30 + 1) + ':</b> ' + esc(s.why) +
      (info.winner ? ' Profit <b style="color:var(--green)">+' + s.profit + '</b> (bid ' +
        s.bids[s.winnerSeat].bid + ' − cost ' + s.cost + '), capacity −' + s.size + '.' : '');
    $('repState').innerHTML =
      '<div class="kv"><span>' + esc(log.botNames[0]) + ' bid</span><b>' + bidText(info.bidA) + '</b></div>' +
      '<div class="kv"><span>&nbsp;&nbsp;↳ judgement</span><span class="note">' + esc(bidNote(info.bidA, s)) + '</span></div>' +
      '<div class="kv"><span>' + esc(log.botNames[1]) + ' bid</span><b>' + bidText(info.bidB) + '</b></div>' +
      '<div class="kv"><span>&nbsp;&nbsp;↳ judgement</span><span class="note">' + esc(bidNote(info.bidB, s)) + '</span></div>' +
      '<div class="kv"><span>Capacity A–B</span><b>' + before.capA + '–' + before.capB + ' → ' + after.capA + '–' + after.capB + '</b></div>' +
      '<div class="kv"><span>Duel score A–B</span><b>' + before.totalA + '–' + before.totalB + ' → ' + after.totalA + '–' + after.totalB + '</b></div>' +
      '<p class="note">Deterministic: re-running seed <span style="font-family:var(--mono)">' + esc(log.seed) +
      '</span> with these bots reproduces hash <span style="font-family:var(--mono);color:var(--amber)">#' +
      log.hash + '</span> exactly.</p>';
  }
  $('repLoad').addEventListener('click', function () { loadReplay(1); });
  $('rStart').addEventListener('click', function () { replayPlayer.stop(); replay.pos = 1; renderReplay(); });
  $('rBack').addEventListener('click', function () { replayPlayer.stop(); replay.pos = Math.max(1, replay.pos - 1); renderReplay(); });
  $('rFwd').addEventListener('click', function () { replayPlayer.stop(); replay.pos = Math.min(60, replay.pos + 1); renderReplay(); });
  $('rEnd').addEventListener('click', function () { replayPlayer.stop(); replay.pos = 60; renderReplay(); });

  // ================= LEADERBOARD =================
  function runLeague() {
    var seed = $('leagueSeed').value.trim() || '0';
    var league = E.runLeague(seed, registry);
    $('leagueNote').textContent = registry.length + ' bots · ' + league.fixtures.length +
      ' duels · ' + league.fixtures.length * 60 + ' orders · league seed ' + seed;
    var medals = ['🥇', '🥈', '🥉'];
    $('leagueTable').innerHTML = league.rows.map(function (r, i) {
      return '<tr' + (i === 0 ? ' class="rank1"' : '') + '>' +
        '<td class="l"><span class="medal">' + (medals[i] || (i + 1) + '.') + '</span> ' +
        '<span class="dot" style="display:inline-block;width:10px;height:10px;background:' + botColor(r.id, '#93a4c4') +
        ';color:' + botColor(r.id, '#93a4c4') + '"></span> <b>' + esc(r.name) + '</b></td>' +
        '<td>' + r.played + '</td><td>' + r.won + '</td><td>' + r.drawn + '</td><td>' + r.lost + '</td>' +
        '<td><b>' + r.points + '</b></td><td>' + r.avgScore.toFixed(1) + '</td>' +
        '<td>' + r.scoreFor + '</td><td>' + r.scoreAgainst + '</td>' +
        '<td>' + (r.scoreFor - r.scoreAgainst >= 0 ? '+' : '') + (r.scoreFor - r.scoreAgainst) + '</td></tr>';
    }).join('');
    var top = league.rows[0], bottom = league.rows[league.rows.length - 1];
    $('leagueStory').textContent = top.name + ' tops the league with ' + top.points + ' pts (avg ' +
      top.avgScore.toFixed(1) + '/duel); ' + bottom.name + ' props it up on ' + bottom.points +
      ' pts — winning orders cheap is not the same as winning duels.';
    // matrix
    var byPair = {};
    league.fixtures.forEach(function (f) { byPair[f.home + '|' + f.away] = f; });
    var m = '<table class="matrix"><thead><tr><th class="l">A \\ B</th>' + registry.map(function (b) {
      return '<th>' + esc(b.name) + '</th>';
    }).join('') + '</tr></thead><tbody>';
    registry.forEach(function (home) {
      m += '<tr><td class="l"><b>' + esc(home.name) + '</b></td>' + registry.map(function (away) {
        if (home.id === away.id) return '<td style="color:var(--faint)">·</td>';
        var f = byPair[home.id + '|' + away.id];
        var cls = f.result === 'A' ? 'win' : f.result === 'B' ? 'loss' : 'draw';
        return '<td class="' + cls + '" title="seed ' + f.seed + ' · hash #' + f.hash + '">' +
          f.totals[0] + ':' + f.totals[1] + '</td>';
      }).join('') + '</tr>';
    });
    $('leagueMatrix').innerHTML = m + '</tbody></table>';
    $('leagueRoster').innerHTML = registry.map(function (b) {
      var r = league.rows.filter(function (x) { return x.id === b.id; })[0];
      return '<div style="flex:1;min-width:200px;background:#0a0f1c;border:1px solid var(--line);' +
        'border-top:3px solid ' + b.color + ';border-radius:12px;padding:11px 13px">' +
        '<b style="color:' + b.color + '">' + esc(b.name) + '</b> ' +
        '<span class="note">· ' + r.points + ' pts · avg ' + r.avgScore.toFixed(1) + '</span>' +
        '<div class="note" style="margin-top:4px">' + esc(b.tagline) + '</div></div>';
    }).join('');
  }
  $('leagueRun').addEventListener('click', runLeague);

  // ================= VERSION COMPARISON =================
  function runVersions() {
    var x = botById($('verX').value), y = botById($('verY').value);
    var oppIds = Array.prototype.map.call(
      $('verOpps').querySelectorAll('input:checked'), function (c) { return c.value; });
    if (x.id === y.id) { $('verOut').innerHTML = '<p class="err" style="margin-top:14px">Pick two different versions.</p>'; return; }
    if (oppIds.length !== 3 || oppIds.indexOf(x.id) >= 0 || oppIds.indexOf(y.id) >= 0) {
      $('verOut').innerHTML = '<p class="err" style="margin-top:14px">Tick exactly 3 opponents, neither of them version X or Y.</p>';
      return;
    }
    var base = $('verSeed').value.trim() || '0', nSeeds = Number($('verSeeds').value);
    var seeds = [];
    for (var i = 0; i < nSeeds; i++) seeds.push(/^\d+$/.test(base) ? String(Number(base) + i) : base + '-' + (i + 1));
    var cmp = E.compareVersions(x, y, oppIds.map(botById), seeds);
    var sx = cmp.summary.X, sy = cmp.summary.Y;
    function diff(v, fmt) {
      var cls = v > 0 ? 'diffpos' : v < 0 ? 'diffneg' : '';
      return '<span class="' + cls + '">' + (v > 0 ? '+' : '') + fmt(v) + '</span>';
    }
    function card(bot, s, label) {
      return '<div class="card" style="flex:1"><h3>' + label + ' · ' + esc(bot.name) + '</h3>' +
        '<div class="scorerow"><span class="bigscore" style="color:' + bot.color + '">' + s.avgScore.toFixed(1) + '</span>' +
        '<span class="legscore">avg score / duel<br>' + s.duels + ' duels vs the same 3 opponents<br>on the same seeds</span></div>' +
        '<div class="kv" style="margin-top:10px"><span>Won – Drawn – Lost</span><b>' + s.won + ' – ' + s.drawn + ' – ' + s.lost + '</b></div>' +
        '<div class="kv"><span>Total score</span><b>' + s.score + '</b></div></div>';
    }
    var matchupRows = cmp.matchups.map(function (m) {
      function res(r) { return r === 'A' ? '<span class="diffpos">won</span>' : r === 'B' ? '<span class="diffneg">lost</span>' : 'draw'; }
      return '<tr><td class="l">' + esc(m.opponentName) + '</td><td>' + esc(m.seed) + '</td>' +
        '<td>' + m.xTotals[0] + ':' + m.xTotals[1] + ' ' + res(m.xResult) + '</td>' +
        '<td>' + m.yTotals[0] + ':' + m.yTotals[1] + ' ' + res(m.yResult) + '</td>' +
        '<td>' + diff(m.yTotals[0] - m.xTotals[0], function (v) { return v; }) + '</td></tr>';
    }).join('');
    function outcome(side, profit, oppBid) {
      return side === 'version' ? '<span class="diffpos">won +' + profit + '</span>'
        : side === 'opponent' ? '<span class="diffneg">lost' + (oppBid !== null ? ' to ' + oppBid : '') + '</span>'
        : 'no winner';
    }
    var CAP = 60;
    var changedRows = cmp.changed.slice(0, CAP).map(function (c) {
      return '<tr><td class="l">' + esc(c.opponentName) + ' · ' + esc(c.seed) + '</td>' +
        '<td>L' + c.leg + ' #' + c.order + '</td><td>' + c.size + ' · ' + c.ceiling + '</td>' +
        '<td>' + (c.xBid === null ? 'PASS' : c.xBid) + ' → ' + outcome(c.xSide, c.xProfit, c.oppBidX) + '</td>' +
        '<td>' + (c.yBid === null ? 'PASS' : c.yBid) + ' → ' + outcome(c.ySide, c.yProfit, c.oppBidY) + '</td></tr>';
    }).join('');
    $('verOut').innerHTML =
      '<div style="display:flex;gap:14px;margin-top:14px;flex-wrap:wrap">' +
      card(x, sx, 'Version X') +
      '<div class="card" style="flex:.7;text-align:center"><h3>Difference Y − X</h3>' +
      '<div class="kv"><span>Avg score</span><b>' + diff(sy.avgScore - sx.avgScore, function (v) { return v.toFixed(1); }) + '</b></div>' +
      '<div class="kv"><span>Total score</span><b>' + diff(sy.score - sx.score, function (v) { return v; }) + '</b></div>' +
      '<div class="kv"><span>Duels won</span><b>' + diff(sy.won - sx.won, function (v) { return v; }) + '</b></div>' +
      '<div class="kv"><span>Orders changed</span><b>' + cmp.changed.length + ' / ' + (cmp.matchups.length * 60) + '</b></div>' +
      '<p class="note">Identical opponents, identical seeds — every difference is the version change.</p></div>' +
      card(y, sy, 'Version Y') + '</div>' +
      '<div class="cols"><div class="card"><h3>Head-to-head on identical tasks</h3>' +
      '<table><thead><tr><th class="l">Opponent</th><th>Seed</th><th>' + esc(x.name) + '</th><th>' +
      esc(y.name) + '</th><th>Δ score</th></tr></thead><tbody>' + matchupRows + '</tbody></table></div>' +
      '<div class="card"><h3>Orders where the result changed (' + cmp.changed.length + ')</h3>' +
      '<div class="scroll" style="max-height:420px"><table><thead><tr><th class="l">Opponent · seed</th><th>Order</th>' +
      '<th>Size · ceil</th><th>' + esc(x.name) + ' bid → outcome</th><th>' + esc(y.name) +
      ' bid → outcome</th></tr></thead><tbody>' + changedRows + '</tbody></table></div>' +
      (cmp.changed.length > CAP ? '<p class="note">Showing first ' + CAP + ' of ' + cmp.changed.length + ' changed orders.</p>' : '') +
      '</div></div>';
  }
  $('verRun').addEventListener('click', runVersions);

  // ================= DEVELOPER =================
  $('customRegister').addEventListener('click', function () {
    var name = $('customName').value.trim() || 'MyBot';
    try {
      var fn = new Function($('customCode').value + '\n;return bid;')();
      if (typeof fn !== 'function') throw new Error('no bid function defined');
      var probe = fn({ orderIndex: 0, ordersTotal: 30, ordersLeft: 30, order: { size: 2, ceiling: 20 },
        cost: 6, capacity: 24, capacityStart: 24, score: 0, seat: 0, leg: 1 });
      if (probe !== null && probe !== undefined && typeof probe !== 'number') throw new Error('bid must return a number or null');
      var id = 'custom-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      registry = registry.filter(function (b) { return b.id !== id; });
      registry.push({ id: id, name: name, color: '#f87171',
        tagline: 'Custom bot registered on the Developer page.',
        create: function () { return fn; } });
      refreshSelects();
      $('selB').value = id; newArenaDuel(0);
      runLeague();
      $('customMsg').innerHTML = '<span class="ok">✓ ' + esc(name) + ' registered</span> — it is now Bot B in the Arena and in the leaderboard.';
    } catch (err) {
      $('customMsg').innerHTML = '<span class="err">✗ ' + esc(err.message) + '</span>';
    }
  });
  $('exportBtn').addEventListener('click', function () {
    var blob = new Blob([JSON.stringify(arena.log, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'botarena-duel-' + arena.log.seed + '-' + arena.log.hash + '.json';
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 500);
  });
  $('copyBtn').addEventListener('click', function () {
    var text = JSON.stringify(arena.log, null, 2);
    if (navigator.clipboard) navigator.clipboard.writeText(text);
    $('importText').value = text;
    $('importMsg').innerHTML = '<span class="ok">Copied</span> — and pasted below so you can try the import.';
  });
  function importLog(text) {
    var log = JSON.parse(text);
    if (!log || log.app !== 'BotArena' || !Array.isArray(log.legs) || log.legs.length !== 2 ||
        !Array.isArray(log.bots) || !Array.isArray(log.totals)) {
      throw new Error('not a BotArena duel log');
    }
    var recomputed = E.logHash(log);
    var match = recomputed === log.hash;
    loadReplay(1, log);
    switchView('replay');
    $('importMsg').innerHTML = match
      ? '<span class="ok">✓ Imported, hash #' + log.hash + ' verified.</span>'
      : '<span class="err">⚠ Imported, but stored hash #' + esc(log.hash || '?') +
        ' ≠ recomputed #' + recomputed + ' — the log was modified.</span>';
  }
  $('importBtn').addEventListener('click', function () {
    try { importLog($('importText').value); }
    catch (err) { $('importMsg').innerHTML = '<span class="err">✗ ' + esc(err.message) + '</span>'; }
  });
  $('importFile').addEventListener('change', function () {
    var f = $('importFile').files[0];
    if (!f) return;
    f.text().then(function (text) {
      $('importText').value = text;
      try { importLog(text); }
      catch (err) { $('importMsg').innerHTML = '<span class="err">✗ ' + esc(err.message) + '</span>'; }
    });
  });

  // ================= TABS + INIT / SHOT POSES =================
  function switchView(name) {
    Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
      b.classList.toggle('active', b.dataset.view === name);
    });
    ['arena', 'replay', 'league', 'versions', 'dev'].forEach(function (v) {
      $('view-' + v).classList.toggle('active', v === name);
    });
    // Re-render once visible so scroll-into-place maths has real layout.
    if (name === 'replay' && replay.log) renderReplay();
    if (name === 'arena' && arena.log) renderArena();
  }
  Array.prototype.forEach.call($('tabs').querySelectorAll('button'), function (b) {
    b.addEventListener('click', function () { switchView(b.dataset.view); });
  });
  document.addEventListener('keydown', function (ev) {
    if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (ev.key === 'ArrowRight') { arenaPlayer.stop(); arena.pos = Math.min(60, arena.pos + 1); renderArena(); }
    if (ev.key === 'ArrowLeft') { arenaPlayer.stop(); arena.pos = Math.max(0, arena.pos - 1); renderArena(); }
    if (ev.key === ' ') { ev.preventDefault(); $('tPlay').click(); }
  });

  refreshSelects();
  var params = new URLSearchParams(location.search);
  var seedParam = params.get('seed');
  if (seedParam) { $('seedIn').value = seedParam; $('repSeed').value = seedParam; $('leagueSeed').value = seedParam; $('verSeed').value = seedParam; }
  newArenaDuel(0);
  loadReplay(1);
  runLeague();
  runVersions();
  // Screenshot poses (?shot=…): honest mid-duel frames, seed + hash readable.
  var shot = params.get('shot');
  if (shot === 'live') { arena.pos = 11; renderArena(); }
  else if (shot === 'replay') { loadReplay(41); switchView('replay'); }
  else if (shot === 'league') { switchView('league'); }
  else if (shot === 'versions') { switchView('versions'); }
})();
