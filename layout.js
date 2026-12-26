/* Arranges large webs in the background, so the page stays responsive. Started by viz.js. */
'use strict';
var S = null, timer = null;
onmessage = function (e) {
  var m = e.data; clearTimeout(timer);
  if (m.pos) { var n = m.pos.length / 3; S = { id: m.id, n: n, p: m.pos, v: new Float32Array(n * 3), e: m.edges, deg: new Float32Array(n), rest: m.rest, alpha: m.alpha, sent: 0 }; for (var i = 0; i < m.edges.length; i++) S.deg[m.edges[i]]++; grow(n * 2 + 64); }
  if (S && m.go !== false) loop();
};
function loop() {
  tick(); var done = S.alpha < 0.012, now = Date.now();
  if (done || now - S.sent > 90) { S.sent = now; var c = S.p.slice(); postMessage({ id: S.id, pos: c, done: done }, [c.buffer]); }
  if (!done) timer = setTimeout(loop, 0);
}
/* Octree: a far-off group of songs pushes like one heavy song, instead of comparing every pair. */
var kids, mass, cx, cy, cz, body, count, stack = new Int32Array(2048), sizes = new Float64Array(2048), cap = 0;
function grow(c) {
  if (c <= cap) return; var old = [kids, mass, cx, cy, cz, body]; cap = c;
  kids = new Int32Array(c * 8); mass = new Float32Array(c); cx = new Float64Array(c); cy = new Float64Array(c); cz = new Float64Array(c); body = new Int32Array(c);
  if (old[0]) [kids, mass, cx, cy, cz, body].forEach(function (a, i) { a.set(old[i]); });
}
function cell() { if (count + 1 >= cap) grow(cap * 2); var k = count++; kids.fill(0, k * 8, k * 8 + 8); mass[k] = cx[k] = cy[k] = cz[k] = 0; body[k] = -1; return k; }
function build() {
  var p = S.p, n = S.n, half = 1, i; for (i = 0; i < n * 3; i++) { var a = Math.abs(p[i]); if (a > half) half = a; }
  count = 0; cell();
  for (i = 0; i < n; i++) {
    var x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], k = 0, h = half, ox = 0, oy = 0, oz = 0, depth = 0, hold = i;
    for (;;) {
      if (!mass[k]) { mass[k] = 1; cx[k] = x; cy[k] = y; cz[k] = z; body[k] = hold; break; }
      if (depth > 26) { cx[k] = (cx[k] * mass[k] + x) / (mass[k] + 1); cy[k] = (cy[k] * mass[k] + y) / (mass[k] + 1); cz[k] = (cz[k] * mass[k] + z) / (mass[k] + 1); mass[k]++; body[k] = -1; break; }
      if (body[k] >= 0) { // A single song lives here: move it one level down.
        var b = body[k], q = (p[b * 3] > ox ? 1 : 0) | (p[b * 3 + 1] > oy ? 2 : 0) | (p[b * 3 + 2] > oz ? 4 : 0), c = cell(); kids[k * 8 + q] = c; mass[c] = 1; cx[c] = p[b * 3]; cy[c] = p[b * 3 + 1]; cz[c] = p[b * 3 + 2]; body[c] = b; body[k] = -1;
      }
      var M = mass[k]; cx[k] = (cx[k] * M + x) / (M + 1); cy[k] = (cy[k] * M + y) / (M + 1); cz[k] = (cz[k] * M + z) / (M + 1); mass[k] = M + 1;
      var o = (x > ox ? 1 : 0) | (y > oy ? 2 : 0) | (z > oz ? 4 : 0); h /= 2; ox += o & 1 ? h : -h; oy += o & 2 ? h : -h; oz += o & 4 ? h : -h; depth++;
      var next = kids[k * 8 + o]; if (!next) { next = cell(); kids[k * 8 + o] = next; } k = next;
    }
  }
  return half * 2;
}
function tick() {
  var p = S.p, v = S.v, n = S.n, al = S.alpha, wide = build(), i, j;
  for (i = 0; i < n; i++) {
    var x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], fx = 0, fy = 0, fz = 0, top = 1; stack[0] = 0; sizes[0] = wide;
    while (top) {
      var k = stack[--top], s = sizes[top]; if (body[k] === i) continue;
      var dx = x - cx[k], dy = y - cy[k], dz = z - cz[k], d2 = dx * dx + dy * dy + dz * dz + 20;
      if (body[k] >= 0 || s * s < d2 * 1.1) { var f = 2600 * al * mass[k] / (d2 * Math.sqrt(d2)); if (f > 1) f = 1; fx += dx * f; fy += dy * f; fz += dz * f; }
      else for (j = 0; j < 8; j++) { var c = kids[k * 8 + j]; if (c) { stack[top] = c; sizes[top++] = s / 2; } }
    }
    v[i * 3] += fx; v[i * 3 + 1] += fy; v[i * 3 + 2] += fz;
  }
  for (i = 0; i < S.e.length; i += 2) {
    var a = S.e[i] * 3, b = S.e[i + 1] * 3; if (a === b) continue;
    var ex = p[b] - p[a], ey = p[b + 1] - p[a + 1], ez = p[b + 2] - p[a + 2], d = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, m = (d - S.rest) / d * 0.35 * al, ka = m / Math.sqrt(S.deg[S.e[i]]), kb = m / Math.sqrt(S.deg[S.e[i + 1]]);
    v[a] += ex * ka; v[a + 1] += ey * ka; v[a + 2] += ez * ka; v[b] -= ex * kb; v[b + 1] -= ey * kb; v[b + 2] -= ez * kb;
  }
  for (i = 0; i < n * 3; i++) { v[i] = (v[i] - p[i] * 0.025 * al) * 0.72; p[i] += v[i]; }
  S.alpha *= 0.97;
}
