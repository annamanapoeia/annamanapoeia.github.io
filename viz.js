/* 3D view of a web: force layout, camera, and drawing on a plain canvas. No libraries. */
(function () {
  'use strict';
  var REST = 70, TAU = Math.PI * 2;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  function create(canvas, onSelect) {
    var ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = 1;
    var nodes = [], edges = [], byId = new Map(), sig = '', selected = null, near = new Set();
    var alpha = 0, radius = REST, rot = [1, 0, 0, 0, 1, 0, 0, 0, 1], at = { x: 0, y: 0, z: 0 }, dist = 300, goal = 0;
    var spin = true, vx = 0, vy = 0, running = false, frame = 0, labels = [];

    /* ---------- layout ---------- */
    function setData(g) {
      var s = JSON.stringify([g.nodes.map(function (n) { return n.id; }), g.edges]);
      if (s === sig) return;
      sig = s;
      var old = byId, n = g.nodes.length, size = REST * Math.cbrt(n + 1) * 0.8;
      byId = new Map();
      nodes = g.nodes.map(function (o, i) {
        var was = old.get(o.id), y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        var p = was || { x: Math.cos(a) * r * size, y: y * size, z: Math.sin(a) * r * size };
        var node = { id: o.id, title: o.title, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, degree: 0, sx: 0, sy: 0, s: 0, d: 0 };
        byId.set(o.id, node); return node;
      });
      edges = g.edges.map(function (e) { var a = byId.get(e[0]), b = byId.get(e[1]); a.degree++; b.degree++; return { a: a, b: b }; });
      if (selected && !byId.has(selected.id)) { selected = null; goal = 0; onSelect(null); }
      else if (selected) selected = byId.get(selected.id);
      neighbours(); alpha = 1;
      // Settle most of the layout before the first frame so it opens in a readable state.
      var pre = still.matches ? 260 : n > 600 ? 20 : 120;
      for (var i = 0; i < pre && alpha > 0.01; i++) tick();
      if (still.matches) alpha = 0;
      measure();
      // A changed web is shown whole again, unless a song is selected.
      if (!selected) { goal = 0; follow = true; if (!old.size) center(); }
      wake();
    }
    function tick() {
      var n = nodes.length, i, j, a, b, dx, dy, dz, d2, f;
      // Large webs compare each song with a rotating sample instead of every other song.
      var step = Math.max(1, Math.ceil(n / 700)), off = step > 1 ? Math.floor(Math.random() * step) : 0;
      for (i = 0; i < n; i++) {
        a = nodes[i];
        for (j = i + 1 + (step > 1 ? (off + i) % step : 0); j < n; j += step) {
          b = nodes[j]; dx = a.x - b.x; dy = a.y - b.y; dz = a.z - b.z; d2 = dx * dx + dy * dy + dz * dz + 20;
          f = 2600 * step * alpha / (d2 * Math.sqrt(d2)); if (f > 1) f = 1;
          a.vx += dx * f; a.vy += dy * f; a.vz += dz * f; b.vx -= dx * f; b.vy -= dy * f; b.vz -= dz * f;
        }
      }
      edges.forEach(function (e) {
        if (e.a === e.b) return;
        var x = e.b.x - e.a.x, y = e.b.y - e.a.y, z = e.b.z - e.a.z, d = Math.sqrt(x * x + y * y + z * z) || 1;
        var k = (d - REST) / d * 0.35 * alpha, ka = k / Math.sqrt(e.a.degree), kb = k / Math.sqrt(e.b.degree);
        e.a.vx += x * ka; e.a.vy += y * ka; e.a.vz += z * ka; e.b.vx -= x * kb; e.b.vy -= y * kb; e.b.vz -= z * kb;
      });
      nodes.forEach(function (o) {
        var g = 0.025 * alpha;
        o.vx = (o.vx - o.x * g) * 0.72; o.vy = (o.vy - o.y * g) * 0.72; o.vz = (o.vz - o.z * g) * 0.72;
        o.x += o.vx; o.y += o.vy; o.z += o.vz;
      });
      alpha *= 0.982; if (alpha < 0.01) alpha = 0;
    }
    function measure() { radius = nodes.reduce(function (m, o) { return Math.max(m, Math.hypot(o.x, o.y, o.z)); }, REST * 0.7); }
    function whole() { return radius * 2.5 + 40; }
    function center() { at = { x: 0, y: 0, z: 0 }; goal = 0; dist = whole(); }

    /* ---------- camera ---------- */
    function turn(dx, dy) {
      var cy = Math.cos(dx), sy = Math.sin(dx), cx = Math.cos(dy), sx = Math.sin(dy), r = rot;
      var m = [cy, 0, sy, sx * sy, cx, -sx * cy, -cx * sy, sx, cx * cy], o = [];
      for (var i = 0; i < 3; i++) for (var j = 0; j < 3; j++) o.push(m[i * 3] * r[j] + m[i * 3 + 1] * r[3 + j] + m[i * 3 + 2] * r[6 + j]);
      // Remove rounding drift.
      var l = Math.hypot(o[0], o[1], o[2]); o[0] /= l; o[1] /= l; o[2] /= l;
      var d = o[0] * o[3] + o[1] * o[4] + o[2] * o[5]; o[3] -= d * o[0]; o[4] -= d * o[1]; o[5] -= d * o[2];
      l = Math.hypot(o[3], o[4], o[5]); o[3] /= l; o[4] /= l; o[5] /= l;
      o[6] = o[1] * o[5] - o[2] * o[4]; o[7] = o[2] * o[3] - o[0] * o[5]; o[8] = o[0] * o[4] - o[1] * o[3];
      rot = o;
    }
    function zoom(f) { goal = Math.min(Math.max((goal || dist) * f, 60), whole() * 2.5); if (still.matches) dist = goal; wake(); }
    function project() {
      var F = Math.min(W, H) * 1.05, r = rot;
      nodes.forEach(function (o) {
        var x = o.x - at.x, y = o.y - at.y, z = o.z - at.z;
        o.d = r[6] * x + r[7] * y + r[8] * z + dist;
        o.s = o.d > 12 ? F / o.d : 0;
        o.sx = W / 2 + (r[0] * x + r[1] * y + r[2] * z) * o.s; o.sy = H / 2 + (r[3] * x + r[4] * y + r[5] * z) * o.s;
      });
    }

    /* ---------- drawing ---------- */
    var col = window.SITE.colors;
    // Hex color with opacity, optionally mixed half and half with a second color.
    function rgba(hex, o, hex2) { var c = [1, 3, 5].map(function (i) { var v = parseInt(hex.substr(i, 2), 16); return hex2 ? (v + parseInt(hex2.substr(i, 2), 16)) >> 1 : v; }); return 'rgba(' + c.join() + ',' + o + ')'; }
    var glow = document.createElement('canvas'); glow.width = glow.height = 64;
    (function () { var g = glow.getContext('2d'), c = g.createRadialGradient(32, 32, 0, 32, 32, 32); c.addColorStop(0, rgba(col.accent, 0.95)); c.addColorStop(0.25, rgba(col.accent, 0.55, col.glow)); c.addColorStop(1, rgba(col.glow, 0)); g.fillStyle = c; g.fillRect(0, 0, 64, 64); })();
    function fade(d) { var t = (d - dist) / (radius || 1); return Math.max(0.16, Math.min(1, 0.68 - t * 0.45)) * Math.min(1, Math.max(0, (d - 12) / (dist * 0.25))); }
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      if (!nodes.length || !W) return;
      project(); ctx.lineCap = 'round';
      // Many lines: thinner and fainter, so songs stay readable and drawing stays quick.
      var thin = Math.max(0.3, Math.min(1, Math.sqrt(120 / (edges.length || 1)))), busy = edges.length > 400;
      edges.forEach(function (e) {
        var a = e.a, b = e.b; if (!a.s || !b.s || a === b) return;
        var out = a === selected, f = fade((a.d + b.d) / 2) * (out ? 1 : (selected ? 0.45 : 1) * thin);
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy);
        ctx.strokeStyle = rgba(col.glow, f * 0.35); ctx.lineWidth = out ? 7 : 4.5; if (out || !busy) ctx.stroke();
        ctx.strokeStyle = out ? rgba(col.highlight, Math.max(f, 0.75)) : rgba(col.accent, f * 0.9); ctx.lineWidth = out ? 2 : 1.2; ctx.stroke();
        // Arrowhead: steps only run one way.
        var dx = b.sx - a.sx, dy = b.sy - a.sy, l = Math.hypot(dx, dy); if (l < 30 || (busy && !out && l < 90)) return;
        var ux = dx / l, uy = dy / l, k = out ? 6 : 4.5, px = a.sx + dx * 0.62, py = a.sy + dy * 0.62;
        ctx.beginPath(); ctx.moveTo(px - ux * k - uy * k * 0.8, py - uy * k + ux * k * 0.8); ctx.lineTo(px + ux * k * 0.6, py + uy * k * 0.6); ctx.lineTo(px - ux * k + uy * k * 0.8, py - uy * k - ux * k * 0.8); ctx.stroke();
      });
      var order = nodes.filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.d - a.d; });
      order.forEach(function (o) {
        var on = o === selected, f = fade(o.d) * (selected && !on && !near.has(o.id) ? 0.55 : 1), r = size(o);
        ctx.globalAlpha = on ? 1 : f; ctx.drawImage(glow, o.sx - r * 3.4, o.sy - r * 3.4, r * 6.8, r * 6.8);
        ctx.beginPath(); ctx.arc(o.sx, o.sy, r, 0, TAU); ctx.fillStyle = on ? '#fff' : col.highlight; ctx.fill();
        if (on) { ctx.beginPath(); ctx.arc(o.sx, o.sy, r + 6, 0, TAU); ctx.strokeStyle = col.accent; ctx.lineWidth = 1.5; ctx.stroke(); }
      });
      ctx.globalAlpha = 1;
      // Titles: selected first, then its next songs, then the nearest. Overlapping ones are skipped.
      labels = []; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      var rank = function (o) { return o === selected ? -2e6 : near.has(o.id) ? -1e6 + o.d : o.d - o.degree * 4; };
      order.sort(function (a, b) { return rank(a) - rank(b); });
      for (var i = 0; i < order.length && labels.length < 70; i++) {
        var o = order[i], on = o === selected, px = on ? 16 : Math.max(12, Math.min(15, o.s * 9));
        if (o.sx < -20 || o.sx > W + 20 || o.sy < 0 || o.sy > H) continue;
        ctx.font = (on ? 600 : 500) + ' ' + px + 'px "Hanken Grotesk", system-ui, sans-serif';
        var t = o.title.length > 28 ? o.title.slice(0, 27).trim() + '…' : o.title, w = ctx.measureText(t).width, gap = size(o) + (on ? 11 : 6);
        var x = o.sx + gap; if (x + w > W - 6) x = o.sx - gap - w; if (x < 4) x = Math.max(4, Math.min(o.sx - w / 2, W - w - 4));
        var box = { x: x - 3, y: o.sy - px * 0.7, w: w + 6, h: px * 1.4, o: o };
        if (labels.some(function (b) { return box.x < b.x + b.w && b.x < box.x + box.w && box.y < b.y + b.h && b.y < box.y + box.h; })) continue;
        labels.push(box);
        ctx.globalAlpha = on || near.has(o.id) ? 1 : Math.max(0.5, fade(o.d)) * (selected ? 0.75 : 1);
        ctx.strokeStyle = col.background; ctx.lineWidth = 4; ctx.strokeText(t, x, o.sy); ctx.fillStyle = on ? '#fff' : col.text; ctx.fillText(t, x, o.sy);
      }
      ctx.globalAlpha = 1;
    }
    function size(o) { return Math.max(2.5, Math.min(11, o.s * (3 + Math.min(o.degree, 8) * 0.35))) * (o === selected ? 1.25 : 1); }

    /* ---------- loop: runs only while something is moving ---------- */
    function step() {
      frame = 0; if (!running) return;
      var moving = false;
      if (alpha) { tick(); measure(); moving = true; if (!goal && !selected) dist += (whole() - dist) * 0.1; }
      if (spin && !still.matches && nodes.length) { turn(0.0022, 0); moving = true; }
      else if (Math.abs(vx) + Math.abs(vy) > 0.0004 && !pointers.size) { turn(vx, vy); vx *= 0.94; vy *= 0.94; moving = true; }
      var to = selected || { x: 0, y: 0, z: 0 }, k = still.matches ? 1 : 0.13;
      if (follow) { at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k; at.z += (to.z - at.z) * k; if (Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) > 0.2) moving = true; }
      if (goal && Math.abs(goal - dist) > 0.3) { dist += (goal - dist) * (still.matches ? 1 : 0.16); moving = true; }
      draw(); if (moving) wake();
    }
    function wake() { if (running && !frame) frame = requestAnimationFrame(step); }

    /* ---------- choosing ---------- */
    var follow = true;
    function neighbours() { near = new Set(); edges.forEach(function (e) { if (e.a === selected) near.add(e.b.id); }); }
    function select(id) {
      var o = byId.get(id) || null; if (o === selected) return;
      selected = o; neighbours(); spin = false; vx = vy = 0; follow = !!o || follow;
      if (o) goal = Math.min(goal || dist, Math.max(REST * 3.4, Math.min(whole(), REST * 4.2)));
      else follow = false;
      onSelect(o && o.id); wake();
    }
    function pick(x, y) {
      var best = null, score = 26;
      nodes.forEach(function (o) { if (!o.s) return; var d = Math.hypot(o.sx - x, o.sy - y) - size(o) + (o.d / dist) * 2; if (d < score) { score = d; best = o; } });
      if (best && score < 8) return best;
      var l = labels.find(function (b) { return x >= b.x && x <= b.x + b.w && y >= b.y - 6 && y <= b.y + b.h + 6; });
      return l ? l.o : best;
    }

    /* ---------- input ---------- */
    var pointers = new Map(), moved = 0, gap = 0, lastMove = 0;
    function spot(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    function spread() { var p = Array.from(pointers.values()); return Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y); }
    canvas.addEventListener('pointerdown', function (e) {
      if (e.button) return;
      canvas.setPointerCapture(e.pointerId); if (!pointers.size) moved = 0;
      pointers.set(e.pointerId, spot(e)); spin = false; vx = vy = 0; if (pointers.size === 2) { gap = spread(); moved = 99; }
    });
    canvas.addEventListener('pointermove', function (e) {
      var was = pointers.get(e.pointerId); if (!was) return;
      var p = spot(e), dx = p.x - was.x, dy = p.y - was.y; pointers.set(e.pointerId, p); moved += Math.abs(dx) + Math.abs(dy);
      if (pointers.size === 2) { var g = spread(); if (gap && g) { zoom(gap / g); dist = goal; } gap = g; }
      else if (pointers.size === 1 && moved > 6) { var k = 4 / Math.min(W, H); vx = still.matches ? 0 : dx * k; vy = still.matches ? 0 : dy * k; turn(dx * k, dy * k); lastMove = e.timeStamp; }
      wake();
    });
    function up(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (e.timeStamp - lastMove > 80) vx = vy = 0;
      if (e.type === 'pointerup' && !pointers.size && moved <= 6) { var p = spot(e), o = pick(p.x, p.y); select(o ? o.id : null); }
      wake();
    }
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', function (e) { e.preventDefault(); spin = false; zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 20 : 1))) * 0.004)); }, { passive: false });
    canvas.addEventListener('keydown', function (e) {
      var k = { ArrowLeft: [-0.15, 0], ArrowRight: [0.15, 0], ArrowUp: [0, -0.15], ArrowDown: [0, 0.15] }[e.key];
      if (k) { spin = false; turn(k[0], k[1]); wake(); }
      else if (e.key === '+' || e.key === '=') zoom(0.8); else if (e.key === '-') zoom(1.25); else if (e.key === 'Escape') select(null);
      else if (e.key === 'Enter' || e.key === ' ') { var o = nodes.filter(function (n) { return n.s && n !== selected; }).sort(function (a, b) { return Math.hypot(a.sx - W / 2, a.sy - H / 2) - Math.hypot(b.sx - W / 2, b.sy - H / 2); })[0]; if (o) select(o.id); }
      else return;
      e.preventDefault();
    });
    function resize() {
      var w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      W = w; H = h; dpr = Math.min(window.devicePixelRatio || 1, 2); canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); draw();
    }
    new ResizeObserver(resize).observe(canvas);
    if (document.fonts) document.fonts.ready.then(wake);

    return {
      setData: setData, select: select, zoom: zoom,
      reset: function () { select(null); follow = true; goal = whole(); wake(); },
      start: function () { running = true; resize(); wake(); },
      stop: function () { running = false; pointers.clear(); if (frame) cancelAnimationFrame(frame); frame = 0; },
      where: function (id) { var o = byId.get(id); return o && { x: o.sx, y: o.sy, depth: o.d }; }
    };
  }
  window.Viz = { create: create };
})();
