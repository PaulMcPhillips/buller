/* The still picture behind the main timeline: a landscape for each century. The landscapes are photos of the same kind of land, not of battlefields.
   The event "timeline" from world.js gives the place of each year, so the picture moves with the timeline. (The moving soldiers were removed: Paul, 2026-12-31.) */
(function () {
  'use strict';
  var tl = document.getElementById('tl'), bg = document.getElementById('land'), cb = document.getElementById('scene-on'); if (!tl || !bg || !cb) return;
  var base = tl.dataset.scene, wrap = bg.parentNode, B = bg.getContext('2d');
  var LAND = [[2000, 2027, 5750, 2000], [1900, 2000, 0, 1900], [1800, 1900, 0, 1800], [-9e4, 1800, 0, 'early']], HOR = 682, STRIP = 8192;     // newest first: from, to, the first column that shows, the picture. HOR: the row of the horizon in the strips
  var X = null, side = 0, W = 0, H = 0, K = 1, hor = 0, img = {}, dark = false;
  var store = function (k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } };
  var on = store('buller-scene') !== 'off';

  function pic(n) { var p = img[n]; if (!p) { p = img[n] = new Image(); p.decoding = 'async'; p.onload = function () { p.ok = true; paint(); }; p.src = base + n + '.webp'; } return p.ok ? p : null; }
  function size() {
    W = wrap.clientWidth; H = wrap.clientHeight; K = W < 700 || H < 480 ? .72 : 1; hor = Math.round(158 * K); wrap.classList.toggle('noscene', !on); if (!on) return;
    bg.width = W; bg.height = H; bg.style.width = W + 'px'; bg.style.height = H + 'px';
    var c = getComputedStyle(document.documentElement).colorScheme; dark = matchMedia('(prefers-color-scheme: dark)').matches && c !== 'light';
  }
  var at = function (x) { return x + side - tl.scrollLeft; };                              // place on the timeline to place on the screen
  var place = function (y) { return y >= 2027 ? -5000 : y < 0 ? 1e6 : X[y - 1]; };    // the edge at the old side of year y - 1 is the edge at the new side of y: newer is to the left. The first and the last land go on past the ends

  // ---- the landscape
  function strip(G, L, a, b) {                                                            // draw one land from screen place a to b
    var p = pic('land-' + L[3]); if (!p) return;
    var z = Math.max(K, (H - hor) / HOR), o = (a - at(L[1] > 2026 ? 0 : X[L[1] - 1])) / z + L[2]; o = ((o % STRIP) + STRIP) % STRIP;
    while (a < b) { var w = Math.min((b - a), (STRIP - o) * z); G.drawImage(p, o, 0, w / z, p.height, a, H - hor - HOR * z, w, p.height * z); a += w; o = 0; }
  }
  var off = document.createElement('canvas');
  function land() {
    B.clearRect(0, 0, W, H); var F = 240;
    LAND.forEach(function (L, i) {
      var a = at(place(L[1])), b = at(place(L[0])); if (b + F < 0 || a - F > W) return;
      if (i && a + F > 0) {                                                               // it comes in slowly over the land before it
        if (off.width !== W || off.height !== H) { off.width = W; off.height = H; }
        var G = off.getContext('2d'); G.globalCompositeOperation = 'source-over'; G.clearRect(0, 0, W, H); strip(G, L, Math.max(0, a - F), Math.min(W, b + F));
        var g = G.createLinearGradient(a - F, 0, a + F, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); G.globalCompositeOperation = 'destination-in'; G.fillStyle = g; G.fillRect(0, 0, W, H); B.drawImage(off, 0, 0);
      } else strip(B, L, Math.max(0, a), Math.min(W, b + F));
    });
    if (dark) { B.fillStyle = 'rgba(8,13,30,.58)'; B.fillRect(0, 0, W, H); }
  }

  function paint() { if (on && X && W) land(); }
  document.addEventListener('timeline', function (e) { X = e.detail.x; side = e.detail.side; size(); paint(); });
  var tick = false; tl.addEventListener('scroll', function () { if (tick || !on) return; tick = true; requestAnimationFrame(function () { tick = false; paint(); }); }, { passive: true });
  var again = function () { size(); paint(); };
  if (window.ResizeObserver) new ResizeObserver(again).observe(wrap); else addEventListener('resize', again);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', again);
  cb.checked = on; cb.addEventListener('change', function () { on = cb.checked; store('buller-scene', on ? 'on' : 'off'); again(); });
  size();
})();
