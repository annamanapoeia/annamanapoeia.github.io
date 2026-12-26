/* 3D view of a web: force layout, camera, and drawing on a plain canvas. No libraries.
   Webs over BIG songs or steps are drawn by the graphics chip and arranged by layout.js. */
(function () {
  'use strict';
  var BIG = 600, MAX = 50000, MAX_STEPS = 150000, MAX_PLAIN = 4000; // MAX_PLAIN: without WebGL2.
  var REST = 70, TAU = Math.PI * 2;
  var still = window.matchMedia('(prefers-reduced-motion: reduce)');

  function create(canvas, onSelect) {
    var ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = 1;
    var nodes = [], edges = [], byId = new Map(), sig = '', selected = null, near = new Set();
    var alpha = 0, radius = REST, rot = [1, 0, 0, 0, 1, 0, 0, 0, 1], at = { x: 0, y: 0, z: 0 }, dist = 300, goal = 0;
    var spin = true, vx = 0, vy = 0, running = false, frame = 0, labels = [];

    var tint = null, people = [], plays = []; // Shared webs only. Empty while offline.

    var gpu = null, big = false, worker = null, job = 0, settling = false, total = 0;

    /* ---------- layout ---------- */
    function setData(g) {
      var s = JSON.stringify([g.nodes.map(function (n) { return n.id; }), g.edges]);
      if (s === sig) return;
      sig = s; total = g.nodes.length;
      var large = g.nodes.length > BIG || g.edges.length > BIG * 2;
      if (large && !gpu) gpu = makeGpu();
      if (large) g = trim(g, gpu ? MAX : MAX_PLAIN);
      big = large && !!gpu; if (gpu) gpu.canvas.hidden = !big;
      if (!large && worker) { worker.terminate(); worker = null; } settling = false; job++;
      var old = byId, n = g.nodes.length, size = REST * Math.cbrt(n + 1) * 0.8;
      byId = new Map();
      nodes = g.nodes.map(function (o, i) {
        var was = old.get(o.id), y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996;
        var p = was || { x: Math.cos(a) * r * size, y: y * size, z: Math.sin(a) * r * size };
        var node = { id: o.id, title: o.title, x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, degree: 0, sx: 0, sy: 0, s: 0, d: 0 };
        byId.set(o.id, node); return node;
      });
      edges = g.edges.map(function (e) { var a = byId.get(e[0]), b = byId.get(e[1]); a.degree++; b.degree++; return { a: a, b: b, tint: tint && tint.get(JSON.stringify(e)) }; });
      if (selected && !byId.has(selected.id)) { selected = null; goal = 0; onSelect(null); }
      else if (selected) selected = byId.get(selected.id);
      neighbours();
      if (large && arrange(old)) { measure(); if (big) gpu.load(); if (!selected) { goal = 0; follow = true; if (!old.size) center(); } wake(); return; }
      alpha = 1;
      // Settle most of the layout before the first frame so it opens in a readable state.
      var pre = still.matches ? 260 : n > 600 ? 20 : 120;
      for (var i = 0; i < pre && alpha > 0.01; i++) tick();
      if (still.matches) alpha = 0;
      measure();
      // A changed web is shown whole again, unless a song is selected.
      if (!selected) { goal = 0; follow = true; if (!old.size) center(); }
      wake();
    }
    // Past the limit, the songs with the most steps are kept.
    function trim(g, max) {
      var keep = null, list = g.nodes;
      if (list.length > max) {
        var deg = new Map(); g.edges.forEach(function (e) { deg.set(e[0], (deg.get(e[0]) || 0) + 1); deg.set(e[1], (deg.get(e[1]) || 0) + 1); });
        list = list.slice().sort(function (a, b) { return (deg.get(b.id) || 0) - (deg.get(a.id) || 0); }).slice(0, max); keep = new Set(list.map(function (n) { return n.id; }));
      }
      var steps = keep ? g.edges.filter(function (e) { return keep.has(e[0]) && keep.has(e[1]); }) : g.edges;
      return { nodes: list, edges: steps.slice(0, MAX_STEPS) };
    }
    // Hands the web to layout.js. New songs start beside a song they connect to, or along a folded line that keeps neighbors close.
    function arrange(old) {
      if (!window.Worker) return false;
      var n = nodes.length, next = nodes.map(function () { return []; }); nodes.forEach(function (o, i) { o.i = i; });
      var pairs = new Uint32Array(edges.length * 2); edges.forEach(function (e, i) { pairs[i * 2] = e.a.i; pairs[i * 2 + 1] = e.b.i; next[e.a.i].push(e.b.i); next[e.b.i].push(e.a.i); });
      var kept = nodes.filter(function (o) { return old.has(o.id); }).length;
      if (kept > n / 2) nodes.forEach(function (o) { if (old.has(o.id)) return; var m = next[o.i].find(function (j) { return old.has(nodes[j].id); }), at = m === undefined ? o : nodes[m]; o.x = at.x + (Math.random() - 0.5) * REST; o.y = at.y + (Math.random() - 0.5) * REST; o.z = at.z + (Math.random() - 0.5) * REST; });
      else {
        var seen = new Uint8Array(n), order = [], bits = Math.max(1, Math.ceil(Math.log2(Math.cbrt(n)))), gap = REST * 0.75;
        for (var i = 0; i < n; i++) { var stack = [i]; while (stack.length) { var j = stack.pop(); if (seen[j]) continue; seen[j] = 1; order.push(j); for (var k = 0; k < next[j].length; k++) if (!seen[next[j][k]]) stack.push(next[j][k]); } }
        var pts = order.map(function (_, i) { return curve(i, bits); }), mid = [0, 1, 2].map(function (a) { return pts.reduce(function (s, p) { return s + p[a]; }, 0) / n; });
        order.forEach(function (j, i) { var o = nodes[j]; o.x = (pts[i][0] - mid[0]) * gap + Math.sin(i * 7) * 9; o.y = (pts[i][1] - mid[1]) * gap + Math.sin(i * 11) * 9; o.z = (pts[i][2] - mid[2]) * gap + Math.sin(i * 13) * 9; });
      }
      var pos = new Float32Array(n * 3); nodes.forEach(function (o, i) { o.tx = pos[i * 3] = o.x; o.ty = pos[i * 3 + 1] = o.y; o.tz = pos[i * 3 + 2] = o.z; });
      try { if (!worker) worker = new Worker('./layout.js'); } catch (e) { return false; }
      var id = job; settling = true; alpha = 0;
      worker.onmessage = function (e) {
        var m = e.data; if (m.id !== job || (still.matches && !m.done)) return;
        nodes.forEach(function (o, i) { o.tx = m.pos[i * 3]; o.ty = m.pos[i * 3 + 1]; o.tz = m.pos[i * 3 + 2]; if (still.matches) { o.x = o.tx; o.y = o.ty; o.z = o.tz; } });
        settling = true; last = m.done; wake();
      };
      last = false; worker.postMessage({ id: id, pos: pos, edges: pairs, rest: REST, alpha: kept > n / 2 ? 0.25 : 1, go: running }, [pos.buffer, pairs.buffer]);
      return true;
    }
    var last = false;
    // Moves songs toward the newest arrangement. Returns true while there is more to come.
    function glide() {
      var most = 0; nodes.forEach(function (o) { var x = o.tx - o.x, y = o.ty - o.y, z = o.tz - o.z, m = Math.abs(x) + Math.abs(y) + Math.abs(z); if (m > most) most = m; o.x += x * 0.18; o.y += y * 0.18; o.z += z * 0.18; });
      measure(); if (gpu) gpu.moved(); if (last && most < 0.5) settling = false; return most > 0.05;
    }
    // Hilbert curve in 3D (Skilling's method): numbers that are close become points that are close.
    function curve(h, b) {
      var X = [0, 0, 0], i, j, t, P, Q; for (i = 0; i < b * 3; i++) if (h / Math.pow(2, b * 3 - 1 - i) & 1) X[i % 3] |= 1 << (b - 1 - (i / 3 | 0));
      t = X[2] >> 1; for (i = 2; i > 0; i--) X[i] ^= X[i - 1]; X[0] ^= t;
      for (Q = 2; Q !== 1 << b; Q <<= 1) { P = Q - 1; for (j = 2; j >= 0; j--) if (X[j] & Q) X[0] ^= P; else { t = (X[0] ^ X[j]) & P; X[0] ^= t; X[j] ^= t; } }
      return X;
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
    /* ---------- shared webs: who is where, and pushes being drawn ---------- */
    function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    // tints: Map of step to color. list: [{ id, name, color, song }]. Null turns all of it off.
    function setLive(tints, list) {
      if (tint !== tints) { tint = tints; edges.forEach(function (e) { e.tint = tint && tint.get(JSON.stringify([e.a.id, e.b.id])); }); if (big) gpu.paint(); }
      var old = new Map(people.map(function (p) { return [p.id, p]; })), now = performance.now();
      people = (list || []).map(function (p) {
        var was = old.get(p.id), o = { id: p.id, name: p.name, color: p.color, song: p.song, from: null, t0: 0 };
        if (was) { if (was.song === p.song) { o.from = was.from; o.t0 = was.t0; } else if (!still.matches) { o.from = was.song; o.t0 = now; } }
        return o;
      });
      if (!tints) plays = [];
      wake();
    }
    // Lights up a path one step at a time. "fresh" steps stay hidden until the light reaches them.
    function play(ids, color, fresh) {
      if (plays.length > 3) return;
      var hide = new Set((fresh || []).map(function (e) { return JSON.stringify(e); }));
      plays.push({ ids: ids, color: color, hide: still.matches ? new Set() : hide, ms: Math.max(110, Math.min(650, 7000 / ids.length)), t0: 0 });
      if (still.matches) setTimeout(function () { plays.shift(); wake(); }, 3000);
      wake();
    }
    function hidden(e, now) { return plays.some(function (p) { var k = JSON.stringify([e.a.id, e.b.id]); if (!p.hide.has(k)) return false; for (var i = 1; i < p.ids.length; i++) if (p.ids[i - 1] === e.a.id && p.ids[i] === e.b.id) return !p.t0 || (now - p.t0) / p.ms < i; return false; }); }
    function light(x, y, r, color) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r * 3); g.addColorStop(0, rgba(color, 0.9)); g.addColorStop(0.35, rgba(color, 0.35)); g.addColorStop(1, rgba(color, 0));
      ctx.fillStyle = g; ctx.fillRect(x - r * 3, y - r * 3, r * 6, r * 6); ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = color; ctx.fill();
    }
    function drawPlay(now) {
      var p = plays[0]; if (!p) return; if (!p.t0) p.t0 = now;
      var at = still.matches ? p.ids.length : (now - p.t0) / p.ms, end = p.ids.length - 1;
      ctx.lineWidth = 3; ctx.strokeStyle = rgba(p.color, at > end ? Math.max(0, 1 - (still.matches ? 0 : (at - end) / 3)) : 0.95);
      for (var i = 1; i <= end && i - 1 < at; i++) {
        var a = byId.get(p.ids[i - 1]), b = byId.get(p.ids[i]); if (!a || !b || !a.s || !b.s) continue;
        var t = Math.min(1, at - i + 1), x = a.sx + (b.sx - a.sx) * t, y = a.sy + (b.sy - a.sy) * t;
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(x, y); ctx.stroke(); if (t < 1) light(x, y, 4, p.color);
      }
      if (!still.matches && at > end + 3) plays.shift();
    }
    // Up to three names are written at one song. A larger group is shown as one name and a count.
    function drawPeople(now) {
      var here = new Map(), tags = []; ctx.font = '600 12px "Hanken Grotesk", system-ui, sans-serif'; ctx.textBaseline = 'middle';
      people.forEach(function (p) { var o = byId.get(p.song); if (!o || !o.s) return; if (!here.has(o)) here.set(o, []); here.get(o).push(p); });
      // Names at the chosen song come first, then this person's own, then the nearest. The rest are skipped when there's no room, but their lights stay.
      var mine = people.length && byId.get(people[0].song), room = Math.max(4, W / 70);
      Array.from(here.keys()).sort(function (a, b) { return (b === selected) - (a === selected) || (b === mine) - (a === mine) || a.d - b.d; }).forEach(function (o) {
        var all = here.get(o), crowded = all.length > 3;
        all.slice(0, 8).forEach(function (p, k) {
          var from = p.from && byId.get(p.from), t = Math.min(1, (now - p.t0) / 900);
          var ang = -Math.PI / 2 + k * (crowded ? TAU / Math.min(8, all.length) : 2.4), r = size(o) + (o === selected ? 11 : 8), x = o.sx + Math.cos(ang) * r, y = o.sy + Math.sin(ang) * r;
          if (from && from.s && t < 1) { t = ease(t); x = from.sx + (x - from.sx) * t; y = from.sy + (y - from.sy) * t; }
          ctx.globalAlpha = 1; light(x, y, 4.5, p.color); if (crowded && k) return;
          var name = crowded ? p.name + ' +' + (all.length - 1) : p.name, w = ctx.measureText(name).width, tx = Math.max(6, Math.min(W - w - 18, x - w / 2 - 6)), ty = Math.max(12, y - 18 - k * 22);
          var over = function (b) { return tx < b.x + b.w && b.x < tx + w + 12 && Math.abs(ty - b.y) < 19; };
          tags.forEach(function (b) { if (b.o === o && over(b)) ty = b.y - 20; }); // Stacks names at the same song.
          if (tags.length >= room || ty < 10 || tags.some(over)) return;
          tags.push({ x: tx, y: ty, w: w + 12, o: o });
          ctx.fillStyle = rgba(col.background, 0.88); ctx.strokeStyle = p.color; ctx.lineWidth = 1; ctx.beginPath(); ctx.rect(tx, ty - 9, w + 12, 18); ctx.fill(); ctx.stroke();
          ctx.fillStyle = p.color; ctx.fillText(name, tx + 6, ty + 0.5);
        });
      });
    }
    /* ---------- large webs: WebGL2 for the songs and steps, the plain canvas for titles and the chosen song ---------- */
    function makeGpu() {
      var c = document.createElement('canvas'), gl = c.getContext('webgl2', { antialias: true, premultipliedAlpha: true, powerPreference: 'high-performance' }); if (!gl || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 1) return null;
      c.setAttribute('aria-hidden', 'true'); canvas.before(c);
      var WIDE = 1024, G = null, P = null, dirty = true, lost = false, data = null;
      var rgb = function (h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); };
      var HEAD = '#version 300 es\nprecision highp float;precision highp int;', CAM = 'uniform highp sampler2D pos;uniform mat3 rot;uniform vec3 at;uniform vec2 view;uniform float dist,F,radius,dpr;vec3 cam(int i){return rot*(texelFetch(pos,ivec2(i%' + WIDE + ',i/' + WIDE + '),0).xyz-at)+vec3(0,0,dist);}float fade(float d){return clamp(.68-(d-dist)/radius*.45,.16,1.)*clamp((d-12.)/(dist*.25),0.,1.);}vec4 put(vec3 c){return vec4(c.x*F*2./view.x,-c.y*F*2./view.y,c.z-24.,c.z);}';
      function program(vs, fs) { var p = gl.createProgram(); [[gl.VERTEX_SHADER, HEAD + CAM + vs], [gl.FRAGMENT_SHADER, HEAD + fs]].forEach(function (x) { var s = gl.createShader(x[0]); gl.shaderSource(s, x[1]); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(p, s); }); gl.linkProgram(p); var u = {}; return { p: p, u: function (n) { return n in u ? u[n] : u[n] = gl.getUniformLocation(p, n); } }; }
      function setup() {
        P = { line: program('layout(location=0)in uvec2 ab;layout(location=1)in vec4 tint;uniform float thin;uniform int sel;out vec4 c;void main(){bool end=(gl_VertexID&1)==1;vec3 p=cam(int(end?ab.y:ab.x));gl_Position=put(p);float f=fade(max(p.z,13.))*thin*(sel<0?1.:.45);c=vec4(tint.rgb,1.)*f*(end?1.:.4);}', 'in vec4 c;out vec4 o;void main(){o=c;}'),
          dot: program('layout(location=0)in float deg;uniform float least;uniform int sel;out float a,r;void main(){vec3 p=cam(gl_VertexID);gl_Position=put(p);float s=F/max(p.z,1.);r=clamp(s*(3.+min(deg,8.)*.35),least,11.);a=fade(p.z)*(sel<0?1.:.55);r=max(r*dpr,.8);gl_PointSize=r*6.8;}', 'in float a,r;uniform vec3 core,mid,glow;out vec4 o;void main(){float d=length(gl_PointCoord-.5)*2.;if(d>1.)discard;float g=d<.25?mix(.95,.55,d*4.):.55*(1.-(d-.25)/.75);vec3 k=mix(mid,glow,smoothstep(.1,.8,d));float e=1./r,i=1.-smoothstep(.294-e*.15,.294+e*.15,d);float t=mix(g*g*1.4,1.,i);o=vec4(mix(k,core,i),1.)*min(t,1.)*a;}') };
        G = { tex: gl.createTexture(), lines: gl.createVertexArray(), dots: gl.createVertexArray(), ab: gl.createBuffer(), tint: gl.createBuffer(), deg: gl.createBuffer() };
        gl.bindTexture(gl.TEXTURE_2D, G.tex); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(function (x) { gl.texParameteri(gl.TEXTURE_2D, x, gl.NEAREST); });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      function load() {
        if (lost) return; var m = edges.length, ab = new Uint32Array(m * 4), n = nodes.length;
        nodes.forEach(function (o, i) { o.i = i; }); edges.forEach(function (e, i) { ab[i * 4] = ab[i * 4 + 2] = e.a.i; ab[i * 4 + 1] = ab[i * 4 + 3] = e.b.i; });
        gl.bindVertexArray(G.lines); gl.bindBuffer(gl.ARRAY_BUFFER, G.ab); gl.bufferData(gl.ARRAY_BUFFER, ab, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribIPointer(0, 2, gl.UNSIGNED_INT, 0, 0); gl.bindVertexArray(null);
        gl.bindVertexArray(G.dots); gl.bindBuffer(gl.ARRAY_BUFFER, G.deg); gl.bufferData(gl.ARRAY_BUFFER, Float32Array.from(nodes, function (o) { return o.degree; }), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
        data = new Float32Array(WIDE * Math.ceil(n / WIDE) * 4); dirty = true; paint();
      }
      function paint() {
        if (lost) return; var t = new Uint8Array(edges.length * 8), seen = new Map(), get = function (h) { if (!seen.has(h)) seen.set(h, rgb(h).map(function (v) { return Math.round(v * 255); })); return seen.get(h); };
        edges.forEach(function (e, i) { var c = get(e.tint || col.accent); t.set(c, i * 8); t.set(c, i * 8 + 4); });
        gl.bindVertexArray(G.lines); gl.bindBuffer(gl.ARRAY_BUFFER, G.tint); gl.bufferData(gl.ARRAY_BUFFER, t, gl.STATIC_DRAW); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, 0, 0); gl.bindVertexArray(null);
      }
      function render() {
        if (lost || !data || !W) return; var pw = canvas.width, ph = canvas.height, n = nodes.length; if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
        gl.viewport(0, 0, pw, ph); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.bindTexture(gl.TEXTURE_2D, G.tex);
        if (dirty) { nodes.forEach(function (o, i) { data[i * 4] = o.x; data[i * 4 + 1] = o.y; data[i * 4 + 2] = o.z; }); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE, data.length / 4 / WIDE, 0, gl.RGBA, gl.FLOAT, data); dirty = false; }
        [P.line, P.dot].forEach(function (q) {
          gl.useProgram(q.p); gl.uniform1i(q.u('pos'), 0); gl.uniformMatrix3fv(q.u('rot'), true, rot); gl.uniform3f(q.u('at'), at.x, at.y, at.z); gl.uniform2f(q.u('view'), W, H); gl.uniform1f(q.u('dist'), dist); gl.uniform1f(q.u('F'), Math.min(W, H) * 1.05); gl.uniform1f(q.u('radius'), radius || 1); gl.uniform1f(q.u('dpr'), dpr); gl.uniform1i(q.u('sel'), selected ? selected.i : -1);
          if (q === P.line) { gl.uniform1f(q.u('thin'), Math.min(0.9, Math.max(0.1, Math.sqrt(300 / (edges.length || 1))) * Math.max(1, whole() / dist))); gl.bindVertexArray(G.lines); gl.drawArrays(gl.LINES, 0, edges.length * 2); }
          else { gl.uniform1f(q.u('least'), least()); gl.uniform3fv(q.u('core'), rgb(col.highlight)); gl.uniform3fv(q.u('mid'), rgb(col.accent)); gl.uniform3fv(q.u('glow'), rgb(col.glow)); gl.bindVertexArray(G.dots); gl.drawArrays(gl.POINTS, 0, n); }
        }); gl.bindVertexArray(null);
      }
      c.addEventListener('webglcontextlost', function (e) { e.preventDefault(); lost = true; });
      c.addEventListener('webglcontextrestored', function () { lost = false; setup(); if (big) { load(); wake(); } });
      try { setup(); } catch (e) { c.remove(); return null; }
      return { canvas: c, load: load, paint: paint, render: render, moved: function () { dirty = true; } };
    }
    // The smallest a song is drawn. Crowded webs use finer points.
    function least() { return big ? Math.max(0.6, 2.5 * Math.sqrt(1500 / Math.max(1500, nodes.length))) : 2.5; }
    // One title candidate per patch of screen, so large webs don't sort every song on every frame.
    function candidates() {
      var cells = new Map(), was = new Set(labels.map(function (b) { return b.o; })), rank = function (o) { return o.d - o.degree * 4 - (was.has(o) ? radius * 0.15 : 0); };
      nodes.forEach(function (o) { if (!o.s || o.sx < 0 || o.sx > W || o.sy < 0 || o.sy > H) return; var k = (o.sx / 110 | 0) * 1000 + (o.sy / 40 | 0), b = cells.get(k); if (!b || rank(o) < rank(b)) cells.set(k, o); });
      var out = Array.from(cells.values()); if (selected) out = out.concat(selected, Array.from(near, function (id) { return byId.get(id); })); return Array.from(new Set(out)).filter(function (o) { return o.s; });
    }
    function draw() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      if (!nodes.length || !W) return;
      project(); ctx.lineCap = 'round';
      // Many lines: thinner and fainter, so songs stay readable and drawing stays quick.
      var thin = Math.max(0.3, Math.min(1, Math.sqrt(120 / (edges.length || 1)))), busy = edges.length > 400;
      var now = performance.now();
      if (big) gpu.render();
      (big ? leaving : edges).forEach(function (e) {
        var a = e.a, b = e.b; if (!a.s || !b.s || a === b || (plays.length && hidden(e, now))) return;
        var out = a === selected, f = fade((a.d + b.d) / 2) * (out ? 1 : (selected ? 0.45 : 1) * thin);
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy);
        ctx.strokeStyle = rgba(col.glow, f * 0.35); ctx.lineWidth = out ? 7 : 4.5; if (out || !busy) ctx.stroke();
        ctx.strokeStyle = out ? rgba(col.highlight, Math.max(f, 0.75)) : rgba(e.tint || col.accent, f * 0.9); ctx.lineWidth = out ? 2 : 1.2; ctx.stroke();
        // Arrowhead: steps only run one way.
        var dx = b.sx - a.sx, dy = b.sy - a.sy, l = Math.hypot(dx, dy); if (l < 30 || (busy && !out && l < 90)) return;
        var ux = dx / l, uy = dy / l, k = out ? 6 : 4.5, px = a.sx + dx * 0.62, py = a.sy + dy * 0.62;
        ctx.beginPath(); ctx.moveTo(px - ux * k - uy * k * 0.8, py - uy * k + ux * k * 0.8); ctx.lineTo(px + ux * k * 0.6, py + uy * k * 0.6); ctx.lineTo(px - ux * k + uy * k * 0.8, py - uy * k - ux * k * 0.8); ctx.stroke();
      });
      var order = (big ? (selected ? [selected].concat(Array.from(near, function (id) { return byId.get(id); })) : []) : nodes).filter(function (o) { return o.s > 0; }).sort(function (a, b) { return b.d - a.d; });
      order.forEach(function (o) {
        var on = o === selected, f = fade(o.d) * (selected && !on && !near.has(o.id) ? 0.55 : 1), r = size(o);
        ctx.globalAlpha = on ? 1 : f; ctx.drawImage(glow, o.sx - r * 3.4, o.sy - r * 3.4, r * 6.8, r * 6.8);
        ctx.beginPath(); ctx.arc(o.sx, o.sy, r, 0, TAU); ctx.fillStyle = on ? '#fff' : col.highlight; ctx.fill();
        if (on) { ctx.beginPath(); ctx.arc(o.sx, o.sy, r + 6, 0, TAU); ctx.strokeStyle = col.accent; ctx.lineWidth = 1.5; ctx.stroke(); }
      });
      ctx.globalAlpha = 1; drawPlay(now);
      // Titles: selected first, then its next songs, then the nearest. Overlapping ones are skipped.
      if (big) order = candidates();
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
      drawPeople(now);
      ctx.globalAlpha = 1;
    }
    function size(o) { return Math.max(least(), Math.min(11, o.s * (3 + Math.min(o.degree, 8) * 0.35))) * (o === selected ? 1.25 : 1); }

    /* ---------- loop: runs only while something is moving ---------- */
    function step() {
      frame = 0; if (!running) return;
      var moving = false;
      if (alpha) { tick(); measure(); moving = true; if (!goal && !selected) dist += (whole() - dist) * 0.1; }
      if (settling) { if (glide() || !last) moving = true; if (!goal && !selected) dist += (whole() - dist) * 0.1; }
      if (spin && !still.matches && nodes.length) { turn(0.0022, 0); moving = true; }
      else if (Math.abs(vx) + Math.abs(vy) > 0.0004 && !pointers.size) { turn(vx, vy); vx *= 0.94; vy *= 0.94; moving = true; }
      var to = selected || { x: 0, y: 0, z: 0 }, k = still.matches ? 1 : 0.13;
      if (follow) { at.x += (to.x - at.x) * k; at.y += (to.y - at.y) * k; at.z += (to.z - at.z) * k; if (Math.hypot(to.x - at.x, to.y - at.y, to.z - at.z) > 0.2) moving = true; }
      if (goal && Math.abs(goal - dist) > 0.3) { dist += (goal - dist) * (still.matches ? 1 : 0.16); moving = true; }
      draw(); if (moving || (!still.matches && (plays.length || people.some(function (p) { return p.from && performance.now() - p.t0 < 950; })))) wake();
    }
    function wake() { if (running && !frame) frame = requestAnimationFrame(step); }

    /* ---------- choosing ---------- */
    var follow = true;
    var leaving = [];
    function neighbours() { leaving = edges.filter(function (e) { return e.a === selected; }); near = new Set(leaving.map(function (e) { return e.b.id; })); }
    function select(id) {
      var o = byId.get(id) || null; if (o === selected) return;
      selected = o; neighbours(); spin = false; vx = vy = 0; follow = !!o || follow;
      if (o) goal = Math.min(goal || dist, Math.max(REST * 3.4, Math.min(whole(), REST * 4.2)));
      else follow = false;
      onSelect(o && o.id); wake();
    }
    // Goes to a song even if it's already chosen and the view has moved away. False if the song isn't drawn.
    function travel(id) {
      if (!byId.has(id)) return false;
      select(id); spin = false; vx = vy = 0; follow = true; goal = Math.min(whole(), REST * 4.2); wake(); return true;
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
      setData: setData, setLive: setLive, play: play, select: select, travel: travel, zoom: zoom,
      reset: function () { select(null); follow = true; goal = whole(); wake(); },
      start: function () { running = true; resize(); if (worker && settling && !last) worker.postMessage({ go: true }); wake(); },
      stop: function () { running = false; if (worker) worker.postMessage({ go: false }); pointers.clear(); if (frame) cancelAnimationFrame(frame); frame = 0; },
      where: function (id) { var o = byId.get(id); return o && { x: o.sx, y: o.sy, depth: o.d }; },
      info: function () { return { shown: nodes.length, total: total, big: big, settling: settling }; }
    };
  }
  window.Viz = { create: create };
})();
