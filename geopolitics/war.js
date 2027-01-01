/* Geopolitics section: map that follows the timeline, chart tooltips, filters, and the head-to-head table.
   Every page can be read without this file. Text from the page goes in with textContent only. */
(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, NS = 'http://www.w3.org/2000/svg';
  document.documentElement.classList.add('js');
  function el(n, c, t) { var e = document.createElement(n); if (c) e.className = c; if (t != null) e.textContent = t; return e; }

  // ---- maps: keep text and dots the same size on the screen at every zoom
  function fit(svg) {
    var v = svg.viewBox.baseVal, r = svg.getBoundingClientRect(); if (!r.width || !v.width) return;
    var k = Math.min(v.width / r.width, v.height / r.height);                 // "slice": the smaller factor is the true one
    var s = r.width < 480 ? .88 : 1;
    $$('.mk', svg).forEach(function (g) { g.setAttribute('transform', 'translate(' + g.dataset.x + ' ' + g.dataset.y + ') scale(' + (k * s).toFixed(4) + ')'); });
  }
  var maps = $$('svg.map');
  maps.forEach(fit);
  var wait; addEventListener('resize', function () { clearTimeout(wait); wait = setTimeout(function () { maps.forEach(fit); }, 120); });
  addEventListener('load', function () { maps.forEach(fit); });

  function zoom(svg, to) {
    var v = svg.viewBox.baseVal, a = [v.x, v.y, v.width, v.height], b = to.split(' ').map(Number), t0 = null, id = (svg._z = (svg._z || 0) + 1);
    function set(q) { svg.setAttribute('viewBox', q.map(function (n) { return n.toFixed(2); }).join(' ')); fit(svg); }
    if (calm) return set(b);
    requestAnimationFrame(function step(t) {
      if (svg._z !== id) return;
      if (t0 === null) t0 = t;
      var f = Math.min(1, (t - t0) / 700), e = f < .5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      set(a.map(function (n, i) { return n + (b[i] - n) * e; }));
      if (f < 1) requestAnimationFrame(step);
    });
  }

  // On a phone: show the open page in the menu, and the middle of a wide map.
  function middle() { $$('.mscroll').forEach(function (m) { m.scrollLeft = (m.scrollWidth - m.clientWidth) / 2; }); }
  middle(); var open = $('.sub [aria-current]'), bar = open && open.parentNode; if (bar) bar.scrollLeft = open.offsetLeft - (bar.clientWidth - open.offsetWidth) / 2;

  // ---- tooltip, by mouse, touch and keyboard
  var tip = $('#tip');
  function place(x, y) {
    tip.hidden = false; var w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.max(6, Math.min(innerWidth - w - 6, x + 14)) + 'px';
    tip.style.top = (y - h - 12 < 6 ? y + 18 : y - h - 12) + 'px';
  }
  function hide() { tip.hidden = true; $$('.cross.on').forEach(function (c) { c.classList.remove('on'); }); }
  function show(t, x, y) { var p = t.dataset.tip.split('|'); tip.textContent = ''; tip.appendChild(el('b', '', p[1] || p[0])); if (p[1]) tip.appendChild(el('span', '', p[0])); place(x, y); }
  function find(e, s) { return e.target.closest ? e.target.closest(s) : null; }
  function point(e) {
    var t = find(e, '[data-tip]'), l = find(e, 'svg[data-line]');
    if (t) show(t, e.clientX, e.clientY); else if (l) cross(l, e); else hide();
  }
  document.addEventListener('pointermove', point);
  document.addEventListener('pointerdown', point);
  document.addEventListener('focusin', function (e) { var t = find(e, '[data-tip]'); if (t && t.matches(':focus-visible')) { var r = t.getBoundingClientRect(); show(t, r.left + Math.min(r.width / 2, 200), r.top); } });
  document.addEventListener('focusout', hide);
  addEventListener('scroll', hide, { passive: true });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') hide(); });
  function cross(svg, e) {
    var d = svg._d || (svg._d = JSON.parse(svg.dataset.line)), r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * svg.viewBox.baseVal.width / r.width, i = 0;
    d.x.forEach(function (v, j) { if (Math.abs(v - x) < Math.abs(d.x[i] - x)) i = j; });
    var c = $('.cross', svg); c.setAttribute('x1', d.x[i]); c.setAttribute('x2', d.x[i]); c.classList.add('on');
    tip.textContent = ''; tip.appendChild(el('span', '', d.xl[i]));
    d.names.forEach(function (n, k) { if (d.v[k][i] == null) return; var o = el('div', 'row'); o.appendChild(el('i', d.cls[k])); o.appendChild(el('b', '', d.v[k][i])); o.appendChild(el('span', '', d.names.length > 1 ? n : svg.dataset.unit || '')); tip.appendChild(o); });
    place(e.clientX, r.top + 60);
  }

  // ---- timeline page
  var map = $('#actionmap');
  if (map) {
    var evs = $$('.ev'), now = null, cap = $('#mapcap'), play = $('#play'), timer = null;
    var layer = {}; $$('.evg', map).forEach(function (g) { layer[g.dataset.ev] = g; });
    var shown = function () { return evs.filter(function (e) { return !e.hidden; }); };
    var pick = function (e) {
      if (e === now || !e) return;
      if (now) { now.classList.remove('now'); layer[now.id].classList.remove('on'); }
      now = e; e.classList.add('now'); layer[e.id].classList.add('on'); zoom(map, layer[e.id].dataset.view);
      cap.children[0].textContent = $('time', e).textContent; cap.children[1].textContent = $('h3', e).textContent;
    };
    // The event nearest to a line a bit below the top (under the map on a phone) is the one on the map.
    var look = function () {
      var small = innerWidth <= 900, line = small ? $('.mapcol').getBoundingClientRect().bottom + 60 : innerHeight * .38, best = null, bd = 1e9;
      shown().forEach(function (e) { var r = e.getBoundingClientRect(), d = r.top > line ? r.top - line : (r.bottom < line ? line - r.bottom : 0); if (d < bd) { bd = d; best = e; } });
      pick(best);
    };
    var tick = false; addEventListener('scroll', function () { if (!tick) { tick = true; requestAnimationFrame(function () { tick = false; look(); }); } }, { passive: true });
    var go = function (n) { var L = shown(), i = L.indexOf(now) + n; if (L[i]) { L[i].scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' }); return true; } return false; };
    var stop = function () { clearInterval(timer); timer = null; play.textContent = 'Play'; play.setAttribute('aria-pressed', 'false'); };
    $('#prev').addEventListener('click', function () { stop(); go(-1); }); $('#next').addEventListener('click', function () { stop(); go(1); });
    play.addEventListener('click', function () { if (timer) return stop(); play.textContent = 'Stop'; play.setAttribute('aria-pressed', 'true'); go(1); timer = setInterval(function () { if (!go(1)) stop(); }, 7000); });
    ['wheel', 'touchmove'].forEach(function (n) { addEventListener(n, function () { if (timer) stop(); }, { passive: true }); });
    $$('.tbar .filt button').forEach(function (b) {
      b.addEventListener('click', function () {
        b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') === 'true' ? 'false' : 'true');
        var on = $$('.tbar .filt [aria-pressed=true]').map(function (x) { return x.dataset.f; });
        evs.forEach(function (e) { e.hidden = on.length > 0 && on.indexOf(e.dataset.who) < 0; });
        look();
      });
    });
    look();
  }

  // ---- all actions on one map
  var act = $('#actf');
  if (act) act.addEventListener('click', function (e) {
    var b = find(e, 'button'); if (!b) return;
    $$('button', act).forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
    $$('#actmap .act').forEach(function (g) { if (b.dataset.ch === 'all' || g.dataset.ch === b.dataset.ch) g.removeAttribute('display'); else g.setAttribute('display', 'none'); });
  });

  // ---- head to head
  var box = $('#duelbox');
  if (box) {
    var D = JSON.parse(box.dataset.duel), A = $('#da'), B = $('#db'), out = $('#duelout');
    var side = function (m, k, top, l) {
      var o = el('div', 'side ' + l + (m.v[k] == null ? ' none' : '')), s = document.createElementNS(NS, 'svg'), r = document.createElementNS(NS, 'rect');
      s.setAttribute('aria-hidden', 'true'); r.setAttribute('class', 'fill ' + k); r.setAttribute('height', '16'); r.setAttribute('rx', '4'); r.setAttribute('width', (m.v[k] ? Math.max(.6, 100 * m.v[k] / top) : 0) + '%');
      s.appendChild(r); o.appendChild(s); o.appendChild(el('b', '', m.s[k])); return o;
    };
    var draw = function (e) {
      if (A.value === B.value) { var other = Object.keys(D.names).filter(function (k) { return k !== A.value; })[0]; (e && e.target === B ? A : B).value = other; }
      var a = A.value, b = B.value; out.textContent = '';
      var h = el('div', 'dh'); [D.names[a], '', D.names[b]].forEach(function (t) { h.appendChild(el('div', '', t)); }); out.appendChild(h);
      D.metrics.forEach(function (m) { var r = el('div', 'dr'), top = Math.max(m.v[a] || 0, m.v[b] || 0) || 1; r.appendChild(side(m, a, top, 'l')); var lab = el('div', 'm', m.l); if (m.u) lab.appendChild(el('small', '', m.u)); r.appendChild(lab); r.appendChild(side(m, b, top, 'r')); out.appendChild(r); });
      var key = [a, b].sort().join('-'); $$('.pair').forEach(function (p) { p.classList.toggle('on', p.dataset.pair === key); });
    };
    A.addEventListener('change', draw); B.addEventListener('change', draw); draw();
  }
})();
