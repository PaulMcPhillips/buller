/* The main timeline: the newest year is at the left and older years follow (each year back to 1800, then steps back to 10,000 BCE), countries go from top to bottom, and each war is an upright line that joins its countries.
   It reads timeline.json. All text from that file goes through esc(). The page wars.html has the same wars as a list. */
(function () {
  'use strict';
  var box = document.getElementById('tl'), $ = function (i) { return document.getElementById(i); };
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }
  function fold(t) { return t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  // ---- the list of all wars: a simple filter
  var wq = $('wq');
  if (wq) {
    var rows = [].slice.call(document.querySelectorAll('#wt tbody tr:not(.dec)')).map(function (r) { return [r, fold(r.textContent)]; });
    wq.addEventListener('input', function () {
      var t = fold(wq.value.trim()), n = 0;
      rows.forEach(function (r) { var on = r[1].indexOf(t) >= 0; r[0].hidden = !on; if (on) n++; });
      document.querySelectorAll('#wt .dec').forEach(function (d) { d.hidden = !!t; });
      $('wn').textContent = t ? n + ' found' : '';
    });
  }
  if (!box) return;

  // Before 1800 one column holds many years: from, to, years in a column.
  var STEP = [[-10000, -4000, 500], [-4000, -1000, 250], [-1000, 1000, 100], [1000, 1500, 50], [1500, 1800, 25]], colsE = [], goTo = null;
  function yl(y, ab) { return (ab ? 'About ' : '') + (y <= -10000 ? '10,000 BCE' : y < 0 ? -y + ' BCE' : y < 1000 ? Math.max(1, y) + ' CE' : y); }
  function xOf(y) {                                              // the place of any year
    if (y >= FIRST) return xAt[Math.min(y, LAST)];
    var k = colsE.filter(function (c) { return y >= c[0] && y < c[1]; })[0]; return k ? k[2] + (k[1] - y) / (k[1] - k[0]) * k[3] : 0;
  }
  var FIRST = 1800, LAST = 2026, SLOT = 15, D, find = {}, xAt = [], state = { c: null, r: '', two: false };
  var small = innerWidth < 700, SIDE = small ? 92 : 138, TOP = 30;
  var pen = document.createElement('canvas').getContext('2d'); pen.font = '600 11px system-ui, sans-serif';
  var width = function (t) { return pen.measureText(t).width; };

  fetch(box.dataset.src).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
    D = d; LAST = d.y;
    var o = '';
    D.c.forEach(function (c, i) { find[fold(c[1])] = ['c', i]; o += '<option value="' + esc(c[1]) + '">'; });
    D.w.forEach(function (w, i) { var k = w[1] + ' (' + w[2] + ')'; if (!find[fold(k)]) { find[fold(k)] = ['w', i]; o += '<option value="' + esc(k) + '">'; } });
    $('qs').innerHTML = o;
    fromHash(); draw(); if (!back() && goTo !== null) toYear(goTo);
  }).catch(function () { box.querySelector('.tl-load').textContent = 'The timeline did not load. Use the page "All wars".'; });

  // ---- which countries and wars are on show
  function pick() {
    var all = D.c.map(function (_, i) { return i; }), wars = D.w, cols = all;
    if (state.c !== null) {
      wars = wars.filter(function (w) { return w[5].indexOf(state.c) >= 0 || w[6].indexOf(state.c) >= 0; });
      var met = {}; wars.forEach(function (w) { w[5].concat(w[6]).forEach(function (c) { met[c] = 1; }); });
      cols = [state.c].concat(all.filter(function (i) { return met[i] && i !== state.c; }));
    } else if (state.r) cols = all.filter(function (i) { return D.c[i][2] === state.r; });
    if (state.two) wars = wars.filter(function (w) { var a = w[5].concat(w[6]); return a.some(function (c) { return c !== a[0]; }); });
    return { cols: cols, wars: wars };
  }

  function draw() {
    var P = pick(), rowsC = P.cols, RH = state.c !== null || rowsC.length < 40 ? 34 : 24, at = {}, Y = function (i) { return 6 + i * RH + RH / 2; };
    rowsC.forEach(function (c, i) { at[c] = i; });
    var byYear = {}, n = 0;
    P.wars.forEach(function (w) {
      var side = {}, L = [];
      w[5].forEach(function (c) { if (c in at) { side[c] = 'sa'; } });
      w[6].forEach(function (c) { if (c in at) { side[c] = side[c] ? 'sc' : 'sb'; } });
      Object.keys(side).forEach(function (c) { L.push([at[c], side[c]]); });
      if (!L.length) return;
      L.sort(function (a, b) { return a[0] - b[0]; }); n++;
      (byYear[w[2]] = byYear[w[2]] || []).push({ w: w, L: L });
    });

    // Each war gets its own upright line in its first year, so that no line lies on top of another line.
    // Its name goes to the right of one of its dots, where nothing else is written yet.
    var x = 10, lab = 0, all = [], lanes = rowsC.map(function () { return []; }), hist = {}, back1 = '', lines = '', dots = '', grid = '', axis = '', warAt = {}, H = 12 + rowsC.length * RH;
    var free = function (r, a, b) { return !lanes[r].some(function (s) { return a < s[1] && b > s[0]; }); };
    rowsC.forEach(function (c, i) { hist[i] = {}; D.c[c][4].forEach(function (e) { hist[i][e[0]] = 1; }); });
    xAt = []; colsE = [];
    for (var yr = LAST; yr >= FIRST; yr--) {
      var cols = [], W = byYear[yr] || [];
      W.sort(function (a, b) { return b.L.length - a.L.length || a.L[0][0] - b.L[0][0]; });
      xAt[yr] = x;
      rowsC.forEach(function (_, i) { if (hist[i][yr]) lanes[i].push([x, x + 14]); });
      W.forEach(function (o) {
        var a = o.L[0][0], b = o.L[o.L.length - 1][0], k = 0;
        while (cols[k] && cols[k].some(function (s) { return a <= s[1] && b >= s[0]; })) k++;
        (cols[k] = cols[k] || []).push([a, b]); o.x = x + 20 + k * SLOT;
        o.L.forEach(function (p) { lanes[p[0]].push([o.x - 7, o.x + 7]); });
      });
      [].push.apply(all, W);
      var wd = Math.max(26, 20 + cols.length * SLOT + 4), dec = yr % 10 === 0;
      grid += '<line class="' + (dec ? 'dec' : 'yr') + '" x1="' + x + '" x2="' + x + '" y1="0" y2="' + H + '"/>';
      axis += '<span class="' + (dec ? 'dec' : (yr % 5 && wd < 36) || x < lab || (yr % 10 === 1 && wd < 34) ? 'few' : '') + '" data-x="' + x + '">' + yr + '</span>';
      if (dec) lab = x + 44; else if (x >= lab && (yr % 5 === 0 || wd >= 36)) lab = x + 34;      // the next year number needs a free place
      x += wd;
    }
    // The time before 1800, newest first. A column is wide enough for the row with the most events in it. xAt[1799] is the edge between the two parts.
    xAt[FIRST - 1] = x;
    var CW = rowsC.length < 40 ? 128 : 92, ex = rowsC.map(function () { return []; }), names = '';
    STEP.slice().reverse().forEach(function (S) {
      for (var b = S[1]; b > S[0]; b -= S[2]) {
        var a = b - S[2], per = rowsC.map(function (c) { return D.c[c][4].filter(function (e) { return e[0] >= a && e[0] < b; }).reverse(); }), most = Math.max.apply(null, per.map(function (p) { return p.length; })), wd = Math.max(CW, most * 34 + 8);
        per.forEach(function (p, i) {
          var px = x; p.forEach(function (e, k) { px = Math.max(px, Math.min(x + (b - e[0]) / S[2] * wd, x + wd - (p.length - k) * 18)); ex[i].push([px, e]); lanes[i].push([px, px + 13]); px += 18; });
        });
        var big = b % 1000 === 0;
        grid += '<line class="' + (big ? 'dec' : 'yr') + '" x1="' + x + '" x2="' + x + '" y1="0" y2="' + H + '"/>';
        axis += '<span class="' + (big ? 'dec' : '') + '" data-x="' + x + '">' + (b === FIRST ? '' : yl(b)) + '</span>';
        colsE.push([a, b, x, wd]); x += wd;
      }
    });
    grid += '<line class="dec" x1="' + x + '" x2="' + x + '" y1="0" y2="' + H + '"/>'; axis += '<span class="dec" data-x="' + x + '">' + yl(STEP[0][0]) + '</span>';
    // The names of the early events, as long as the free place on the line.
    ex.forEach(function (L, i) {
      L.forEach(function (q, k) {
        var end = k + 1 < L.length ? L[k + 1][0] - 4 : x + 150, room = end - q[0] - 15, t = q[1][1];
        if (room < 40) return;
        if (width(t) > room) { while (t.length > 4 && width(t + '…') > room) t = t.slice(0, -1); t = t.trim() + '…'; }
        names += '<text class="hn" x="' + (q[0] + 13) + '" y="' + (Y(i) + 4) + '">' + esc(t) + '</text>'; lanes[i].push([q[0], q[0] + 17 + width(t)]);
      });
    });
    // The names come after the places of all the marks are known. Wars with a full story and wars with many countries choose first.
    all.slice().sort(function (a, b) { return b.w[7] - a.w[7] || b.L.length - a.L.length; }).forEach(function (o) {
      var nm = o.w[1], a = o.L[0][0], b = o.L[o.L.length - 1][0], cut = [34, 24, 16], top = rowsC.length - 1;
      o.n = [];
      var put = function (list) {
        for (var c = 0; c < cut.length; c++) {
          var s = nm.length > cut[c] + 2 ? nm.slice(0, cut[c]).trim() + '…' : nm, tw = width(s) + 6;
          for (var i = 0; i < list.length; i++) if (list[i] >= 0 && list[i] <= top && free(list[i], o.x + 7.5, o.x + 12 + tw)) { lanes[list[i]].push([o.x + 7.5, o.x + 12 + tw]); o.n.push([list[i], s, tw]); return list[i]; }
        }
        return -1;
      };
      var list = [], k; for (k = a; k <= b; k++) list.push(k);     // every row that the line crosses
      for (k = 1; k < 7; k++) list.push(b + k, a - k);              // or a row near it, with a longer line
      var r = put(list);
      if (r < 0) { o.n.push([b, nm.slice(0, 14).trim() + '…', width(nm.slice(0, 14)) + 12]); return; }
      while (r + 14 <= b) { list = []; for (k = r + 14; k <= Math.min(b, r + 24); k++) list.push(k); k = put(list); r = k < 0 ? r + 14 : k; }   // a long line shows its name again
    });
    all.forEach(function (o) {
      var w = o.w, a = Y(o.L[0][0]), b = Y(o.L[o.L.length - 1][0]), many = o.L.length > 1, rs = o.n.map(function (q) { return Y(q[0]); }), la = Math.min.apply(null, rs.concat(a)), lb = Math.max.apply(null, rs.concat(b)), c = (many ? 'wr' : 'wr one') + (w[7] ? ' full' : '');
      o.L.forEach(function (p) { (warAt[p[0]] = warAt[p[0]] || []).push([o.x, w[3]]); });
      lines += '<a class="' + c + '" href="' + esc(w[7] && w[0].indexOf('/') > 0 ? w[0] : 'w/' + w[0] + '.html') + '" tabindex="-1" data-w="' + D.w.indexOf(w) + '">' +
        '<rect class="hitr" x="' + (o.x - 6) + '" y="' + (la - 8) + '" width="12" height="' + (lb - la + 16) + '"/>' +
        (lb > la ? '<line x1="' + o.x + '" x2="' + o.x + '" y1="' + la + '" y2="' + lb + '"/>' : '') +
        o.L.map(function (p) { return '<circle class="' + (many ? p[1] : 'sc') + '" cx="' + o.x + '" cy="' + Y(p[0]) + '" r="4.5"/>'; }).join('') +
        o.n.map(function (q) { return '<rect class="nm" x="' + (o.x + 6) + '" y="' + (Y(q[0]) - 8) + '" width="' + (q[2] + 2) + '" height="16" rx="3"/><text x="' + (o.x + 10) + '" y="' + (Y(q[0]) + 4) + '">' + esc(q[1]) + '</text>'; }).join('') + '</a>';
    });
    var wide = x + 160;                                          // room for the names of the oldest events

    // One line across for each country: thin when others ruled it, solid when it had its own state, thick at war.
    rowsC.forEach(function (c, i) {
      var y = Y(i), k = D.c[c];
      if (i % 2) back1 += '<rect class="zebra" x="0" y="' + (y - RH / 2) + '" width="' + wide + '" height="' + RH + '"/>';
      back1 += '<line class="cl" y1="' + y + '" y2="' + y + '" x1="' + xAt[LAST] + '" x2="' + xAt[FIRST - 1] + '"/>';
      if (ex[i].length) back1 += '<line class="cl early" y1="' + y + '" y2="' + y + '" x1="' + xAt[FIRST - 1] + '" x2="' + ex[i][ex[i].length - 1][0] + '"/>';
      k[3].forEach(function (r) { var a = Math.max(r[0], FIRST), b = Math.min(r[1], LAST + 1); if (a < b) back1 += '<line class="cl own" y1="' + y + '" y2="' + y + '" x1="' + xAt[b - 1] + '" x2="' + xAt[a - 1] + '"/>'; });
      var run = null, bar = function (s) { back1 += '<line class="cl war" y1="' + y + '" y2="' + y + '" x1="' + s[0] + '" x2="' + s[1] + '"/>'; };
      (warAt[i] || []).map(function (s) { return [Math.min(s[0] - 3, xAt[Math.min(s[1], LAST)]), s[0]]; }).sort(function (a, b) { return a[0] - b[0]; }).forEach(function (s) {
        if (run && s[0] <= run[1]) run[1] = Math.max(run[1], s[1]); else { if (run) bar(run); run = s; }
      });
      if (run) bar(run);
      var old = ex[i].slice();
      k[4].forEach(function (e) {
        var q = e[0] < FIRST ? old.pop() : null, px = q ? q[0] : xAt[e[0]];
        dots += '<a class="ht" href="' + (e[2] ? 'e/' + k[0] + '-' + e[2] + '.html' : 'c/' + k[0] + '.html#y' + e[0]) + '" tabindex="-1" data-tip="' + esc((k[1] + ': ' + e[1]).replace(/\|/g, '/')) + '|' + yl(e[0], e[3]) + '"><rect class="hitr" y="' + (y - 8) + '" x="' + px + '" height="16" width="12"/><rect class="sq" y="' + (y - 3.5) + '" x="' + (px + 3) + '" width="7" height="7"/></a>';
      });
    });

    box.innerHTML = '<div class="tl-in"><div class="tl-axis"><b class="tl-corner"></b>' + axis + '</div><div class="tl-head">' + rowsC.map(function (c, i) { return '<a href="c/' + D.c[c][0] + '.html"' + (c === state.c ? ' class="me"' : '') + '><span>' + esc(D.c[c][1]) + '</span></a>'; }).join('') + '</div>' +
      '<svg class="tl-svg" width="' + wide + '" height="' + H + '" viewBox="0 0 ' + wide + ' ' + H + '" role="img" aria-label="' + n + ' wars and ' + rowsC.length + ' countries">' + grid + back1 + names + lines + dots + '</svg></div>';
    // The page rules allow no style attributes in the HTML, so the places are set here.
    var inn = box.firstChild, ax = inn.children[0], hd = inn.children[1]; inn.style.width = (wide + SIDE) + 'px'; inn.style.height = (H + TOP) + 'px';
    ax.style.width = (wide + SIDE) + 'px'; ax.firstChild.style.width = SIDE + 'px'; hd.style.width = SIDE + 'px'; hd.style.height = H + 'px';
    [].forEach.call(hd.children, function (a, i) { a.style.top = (Y(i) - RH / 2) + 'px'; a.style.height = RH + 'px'; });
    [].forEach.call(ax.querySelectorAll('span'), function (s) { s.style.left = (+s.dataset.x + SIDE + 3) + 'px'; });
    inn.children[2].style.left = SIDE + 'px';
    document.dispatchEvent(new CustomEvent('timeline', { detail: { x: xAt, side: SIDE } }));

    var note = $('tl-note');
    note.hidden = state.c === null && !state.r && !state.two;
    if (!note.hidden) {
      note.innerHTML = (state.c !== null ? '<b>' + esc(D.c[state.c][1]) + '</b> and the ' + (rowsC.length === 2 ? 'one country' : (rowsC.length - 1) + ' countries') + ' that it met in ' + (n === 1 ? 'one war' : n + ' wars') + ' since 1800. <a href="c/' + D.c[state.c][0] + '.html">Read about ' + esc(D.c[state.c][1]) + '</a>. ' : n + ' wars and ' + rowsC.length + ' countries. ') + '<button type="button" id="tl-all">Show everything</button>';
      $('tl-all').addEventListener('click', function () { state = { c: null, r: '', two: false }; $('reg').value = ''; $('two').checked = false; $('q').value = ''; hash(); draw(); });
    }
  }

  // ---- tooltips for wars (war.js shows the ones with data-tip)
  box.addEventListener('pointerover', function (e) {
    var a = e.target.closest && e.target.closest('.wr'); if (!a || a.dataset.tip) return;
    var w = D.w[a.dataset.w], nm = function (L) { return L.slice(0, 6).map(function (c) { return D.c[c][1]; }).join(', ') + (L.length > 6 ? ' and ' + (L.length - 6) + ' more' : ''); }, same = w[5].concat(w[6]).every(function (c) { return c === w[5][0]; });
    a.dataset.tip = ((w[4] ? w[2] + ' to today' : w[2] === w[3] ? w[2] : w[2] + ' to ' + w[3]) + '. ' + (same ? 'Inside ' + nm(w[5]) : nm(w[5]) + ' against ' + nm(w[6]))).replace(/\|/g, '/') + '|' + w[1].replace(/\|/g, '/');
  });

  // ---- moving about
  function toYear(y) { box.scrollLeft = Math.max(0, xOf(y) - (box.clientWidth - SIDE) / 3); }      // newer years stay in view at the left
  document.querySelectorAll('.yj button').forEach(function (b) { b.addEventListener('click', function () { var y = +b.dataset.y; if (y >= LAST) box.scrollLeft = 0; else toYear(y); }); });
  function hash() { history.replaceState(null, '', state.c !== null ? '#' + D.c[state.c][0] : location.pathname + location.search); }
  function fromHash() { var p = location.hash.slice(1).split(','), h = p[0]; goTo = p[1] ? +p[1] : null; state.c = null; D.c.forEach(function (c, i) { if (c[0] === h) state.c = i; }); }
  addEventListener('hashchange', function () { if (D) { fromHash(); draw(); if (goTo !== null) toYear(goTo); } });
  $('reg').addEventListener('change', function () { state.r = this.value; state.c = null; $('q').value = ''; hash(); draw(); box.scrollTop = 0; });
  $('two').addEventListener('change', function () { state.two = this.checked; draw(); });
  $('q').addEventListener('change', function () {
    var f = D && find[fold(this.value.trim())]; if (!f) return;
    if (f[0] === 'c') { state.c = f[1]; state.r = ''; $('reg').value = ''; hash(); draw(); box.scrollTop = 0; return; }
    if (state.c !== null || state.r || state.two) { state = { c: null, r: '', two: false }; $('reg').value = ''; $('two').checked = false; hash(); draw(); }
    var a = box.querySelector('.wr[data-w="' + f[1] + '"]'); if (!a) return;
    box.querySelectorAll('.wr.hot').forEach(function (x) { x.classList.remove('hot'); }); a.classList.add('hot');
    var r = a.getBoundingClientRect(), b = box.getBoundingClientRect();
    box.scrollLeft += r.left - b.left - box.clientWidth / 2; box.scrollTop += a.querySelector('text').getBoundingClientRect().top - b.top - box.clientHeight / 2;
  });

  // Drag with the mouse to move. A drag does not open a link.
  var drag = null;
  box.addEventListener('pointerdown', function (e) { if (e.pointerType === 'mouse' && e.button === 0) drag = { x: e.clientX, y: e.clientY, l: box.scrollLeft, t: box.scrollTop, on: false }; });
  addEventListener('pointermove', function (e) {
    if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on && Math.abs(dx) + Math.abs(dy) < 6) return;
    drag.on = true; box.classList.add('drag'); box.scrollLeft = drag.l - dx; box.scrollTop = drag.t - dy;
  });
  addEventListener('pointerup', function () { if (drag && drag.on) { addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }); setTimeout(function () { box.classList.remove('drag'); }, 0); } drag = null; });
  box.addEventListener('dragstart', function (e) { e.preventDefault(); });

  // Come back to the same place after a visit to a war page.
  var KEY = 'buller-war-place-2';
  function back() { try { var p = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (p && p[2] === location.hash) { box.scrollLeft = p[0]; box.scrollTop = p[1]; return true; } } catch (e) { /* private window: start at the top */ } }
  addEventListener('pagehide', function () { try { sessionStorage.setItem(KEY, JSON.stringify([box.scrollLeft, box.scrollTop, location.hash])); } catch (e) { /* no storage */ } });
})();
