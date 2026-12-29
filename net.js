/* Shared webs: keys, encryption, checking, and public Nostr relays. No page code here.
   Every message is signed twice and encrypted once:
   - inside, by the person who wrote it, so nobody else can pose as them
   - outside, by the shared web's adding key, so only people with an adding link can push
   - with the shared web's reading key, so relays can't read it */
(function (root) {
  'use strict';
  var LOG = 8463, LIVE = 28463; // Kept by relays, and passed along without being kept.
  var MAX_EVENT = 90000, MAX_LOG = 3000, MAX_PEOPLE = 200, COLORS = 8;
  var secp = null, enc = new TextEncoder(), dec = new TextDecoder();

  async function ready() { if (!secp) secp = await import('./secp256k1.js'); return secp; }

  /* ---------- bytes ---------- */
  function hex(b) { return Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  function unhex(s) { return new Uint8Array((s.match(/../g) || []).map(function (x) { return parseInt(x, 16); })); }
  function b64(b) { var s = ''; for (var i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), function (c) { return c.charCodeAt(0); }); }
  function b64u(b) { return b64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(s) { return unb64(s.replace(/-/g, '+').replace(/_/g, '/')); }
  function join(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
  function random(n) { return crypto.getRandomValues(new Uint8Array(n)); }
  async function sha(b) { return new Uint8Array(await crypto.subtle.digest('SHA-256', typeof b === 'string' ? enc.encode(b) : b)); }
  function newKey() { return hex(secp.utils.randomSecretKey()); }
  function pubOf(k) { return hex(secp.schnorr.getPublicKey(unhex(k))); }
  async function sign(hash, k) { return hex(await secp.schnorr.signAsync(hash, unhex(k))); }
  async function verify(sig, hash, pub) { try { return await secp.schnorr.verifyAsync(unhex(sig), hash, unhex(pub)); } catch (e) { return false; } }

  /* ---------- invite links and backup codes ---------- */
  function newRoom(name) { var add = newKey(); return { id: pubOf(add), read: hex(random(32)), add: add, name: name }; }
  // canAdd: include the adding key. Otherwise only the reading key and the web's public id.
  // The ID of whoever started the web can follow the name, so people can check it.
  function invite(room, canAdd) { return (canAdd ? 'a' : 'v') + b64u(join(unhex(room.read), unhex(canAdd ? room.add : room.id))) + '.' + encodeURIComponent(room.name) + (room.owner ? '&o=' + room.owner : ''); }
  function readInvite(text) {
    var m = /(?:#join=|^\s*)([av])([\w-]{86})(?:\.([^\s#&]*))?(?:&o=(ob[pw]1_[\w-]{48,59}))?\s*$/.exec(String(text)), name = '';
    if (!m) return null;
    try {
      var b = unb64u(m[2]), key = hex(b.subarray(32)), r = { read: hex(b.subarray(0, 32)) };
      try { name = decodeURIComponent(m[3] || ''); } catch (e) { /* cut-off name */ }
      r.name = line(name, 80) || 'Shared web';
      if (m[4]) r.owner = m[4];
      if (m[1] === 'a') { r.add = key; r.id = pubOf(key); } else r.id = key;
      return r;
    } catch (e) { return null; }
  }
  async function backupCode(k) { var b = unhex(k); return 'OB-' + b64u(join(b, (await sha(join(enc.encode('backup'), b))).subarray(0, 4))); }
  async function readBackup(text) {
    var m = /^\s*OB-([\w-]{48})\s*$/.exec(text); if (!m) return null;
    try { var b = unb64u(m[1]), k = hex(b.subarray(0, 32)); pubOf(k); return (await backupCode(k)) === text.trim() ? k : null; } catch (e) { return null; }
  }

  /* ---------- identity ----------
     An identity is a random key and nothing else. There are two kinds, and their formats can't be mixed up:
       personal key   ID obp1_…   backup code OB-…    the same person in any web
       web key        ID obw1_…   backup code OBW-…   one person in one web
     To check someone, send them a new code (obc1_…). They answer with a proof (obs1_…) signed by either kind of key.
     This works between people or programs, over any channel, with no server. */
  async function pack(prefix, bytes) { return prefix + b64u(join(bytes, (await sha(join(enc.encode(prefix), bytes))).subarray(0, 4))); }
  async function unpack(prefix, size, text) {
    var n = Math.ceil((size + 4) * 4 / 3), m = new RegExp('(?:^|[^\\w-])' + prefix + '([\\w-]{' + n + '})(?![\\w-])').exec(String(text)); if (!m) return null;
    try { var b = unb64u(m[1]).subarray(0, size); return await pack(prefix, b) === prefix + m[1] ? b : null; } catch (e) { return null; }
  }
  // Which web a web key belongs to, without revealing the web's public id.
  async function webTag(room) { return (await sha('orions-belt:web:' + room)).subarray(0, 8); }
  async function idOf(pub, room) { return room ? pack('obw1_', join(unhex(pub), await webTag(room))) : pack('obp1_', unhex(pub)); }
  // { id, kind: 'personal' or 'web', key, tag }, or null
  async function readId(text) {
    var b = await unpack('obp1_', 32, text); if (b) return { id: await pack('obp1_', b), kind: 'personal', key: hex(b), tag: '' };
    b = await unpack('obw1_', 40, text); return b && { id: await pack('obw1_', b), kind: 'web', key: hex(b.subarray(0, 32)), tag: hex(b.subarray(32)) };
  }
  // Could this ID's owner be using it in this web? Personal keys work anywhere.
  async function inWeb(who, room) { return who.kind === 'personal' || who.tag === hex(await webTag(room)); }
  function newCheck() { return pack('obc1_', random(16)); }
  async function readCheck(text) { var b = await unpack('obc1_', 16, text); return b && pack('obc1_', b); }
  function claim(id, check) { return sha('orions-belt:identity:v1:' + id + ':' + check); }
  // Answers a check with a personal key, or with a web key when room is given.
  async function prove(key, room, check) {
    await ready(); var c = await readCheck(check); if (!c) return null;
    var id = await idOf(pubOf(key), room);
    return 'obs1_' + id + '.' + c + '.' + b64u(unhex(await sign(await claim(id, c), key)));
  }
  // The ID that answered this exact check, or null.
  async function checkProof(proof, check) {
    await ready(); var m = /obs1_(ob[pw]1_[\w-]+)\.(obc1_[\w-]+)\.([\w-]{86})(?![\w-])/.exec(String(proof)); if (!m || !check || m[2] !== check) return null;
    var who = await readId(m[1]); if (!who || who.id !== m[1]) return null;
    try { return await verify(hex(unb64u(m[3])), await claim(who.id, check), who.key) ? who : null; } catch (e) { return null; }
  }
  // A web key's code also holds the web's invite, so it opens that web on another device.
  async function webCode(key, room) { return await pack('OBW-', join(unhex(key), unhex(room.id))) + '.' + invite(room, !!room.add); }
  async function readWebCode(text) { var m = /^\s*(OBW-[\w-]+)\.(\S+)\s*$/.exec(text), b = m && await unpack('OBW-', 64, m[1]), r = b && readInvite('#join=' + m[2]); if (!r || r.id !== hex(b.subarray(32))) return null; try { var k = hex(b.subarray(0, 32)); pubOf(k); return { key: k, room: r }; } catch (e) { return null; } }

  /* ---------- messages ---------- */
  // One line of plain text: no control, invisible, or direction-changing characters.
  function line(s, max) { return typeof s === 'string' ? s.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''; }
  function aes(k) { return crypto.subtle.importKey('raw', unhex(k), 'AES-GCM', false, ['encrypt', 'decrypt']); }
  async function seal(room, me, body, kind, outerKey) {
    var m = JSON.stringify(Object.assign({ v: 1, room: room.id, by: pubOf(me.key), at: Date.now(), name: me.name, color: me.color }, body));
    var hash = await sha('orions-belt:' + m), iv = random(12);
    var data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: unhex(room.id) }, await aes(room.read), enc.encode(JSON.stringify({ m: m, s: await sign(hash, me.key) })));
    var ev = await outer(outerKey, kind, kind === LIVE ? [['t', room.id]] : [], b64(join(iv, new Uint8Array(data))));
    return { ev: ev, msg: check(room, JSON.parse(m), hex(hash), ev) };
  }
  async function outer(k, kind, tags, content, after) {
    var ev = { pubkey: pubOf(k), created_at: Math.max(Math.floor(Date.now() / 1000), (after || 0) + 1), kind: kind, tags: tags, content: content }, h = await eventHash(ev);
    ev.id = hex(h); ev.sig = await sign(h, k); return ev;
  }
  function eventHash(e) { return sha(JSON.stringify([0, e.pubkey, e.created_at, e.kind, e.tags, e.content])); }
  // Everything from a relay is treated as untrusted. Returns null for anything that isn't exactly right.
  async function unseal(room, ev) {
    try {
      if (!ev || typeof ev.content !== 'string' || ev.content.length > MAX_EVENT || !/^[0-9a-f]{64}$/.test(ev.pubkey) || !/^[0-9a-f]{128}$/.test(ev.sig)) return null;
      if (ev.kind === LOG ? ev.pubkey !== room.id : ev.kind !== LIVE) return null;
      var h = await eventHash(ev);
      if (hex(h) !== ev.id || !await verify(ev.sig, h, ev.pubkey)) return null;
      var b = unb64(ev.content), plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(0, 12), additionalData: unhex(room.id) }, await aes(room.read), b.subarray(12));
      var x = JSON.parse(dec.decode(plain)), m = JSON.parse(x.m), hash = await sha('orions-belt:' + x.m);
      if (m.v !== 1 || m.room !== room.id || !/^[0-9a-f]{64}$/.test(m.by) || !/^[0-9a-f]{128}$/.test(x.s) || !await verify(x.s, hash, m.by)) return null;
      return check(room, m, hex(hash), ev);
    } catch (e) { return null; }
  }
  // Copies only the expected fields, with limits, into a new object.
  function check(room, m, id, ev) {
    var o = { id: id, room: room.id, type: m.type, by: m.by, at: Number.isFinite(m.at) ? m.at : 0, name: line(m.name, 24) || 'Someone', color: Number.isInteger(m.color) ? Math.abs(m.color) % COLORS : 0 };
    if ((ev.kind === LIVE) !== (m.type === 'here')) return null;
    if (m.type === 'push') {
      if (!Array.isArray(m.paths) || !m.paths.length || m.paths.length > 300) return null;
      o.paths = m.paths.map(function (p) {
        if (!Array.isArray(p) || p.length < 2 || p.length > 1000) throw new Error('path');
        return p.map(function (s) {
          var t = line(s.title, 300), a = line(s.artist, 300); if (!t || !a) throw new Error('song');
          return { title: t, artist: a, album: line(s.album, 300), mbid: /^[0-9a-f-]{36}$/.test(s.mbid) ? s.mbid : '', log: s.log === 'searched' || s.log === 'branch' ? s.log : '' };
        });
      });
    } else if (m.type === 'remove') {
      if (!Array.isArray(m.ids) || m.ids.length > 300 || !m.ids.every(function (x) { return /^[0-9a-f]{64}:\d{1,3}$/.test(x); })) return null;
      o.ids = m.ids.slice();
    } else if (m.type === 'here') {
      o.song = typeof m.song === 'string' ? m.song.slice(0, 700) : ''; o.canAdd = m.canAdd === true; o.gone = m.gone === true; o.hello = m.hello === true;
    } else return null;
    return o;
  }
  // Splits paths into messages small enough for relays.
  function batches(paths) {
    var out = [], cur = [], size = 0;
    paths.forEach(function (p) {
      var list = p.map(function (s) { return Object.assign({ title: s.title, artist: s.artist, album: s.album || '', mbid: s.mbid || '' }, s.log ? { log: s.log } : {}); }), n = enc.encode(JSON.stringify(list)).length;
      if (n > 48000 || p.length > 1000) throw new Error('One path is too long to share. Split it into shorter paths.');
      if (cur.length && (size + n > 48000 || cur.length >= 300)) { out.push(cur); cur = []; size = 0; }
      cur.push(list); size += n;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  /* ---------- public listings ----------
     A listing is a public, unencrypted entry on the relays, filed under one site's directory name (its address).
     It holds a shared web's link, so anyone can open that web. Relays keep only the newest version of each.
     - "proof" is signed with the web's adding key, so only someone who can push to a web can list it
     - "by" and "sig" are optional, and show which personal or web key listed it
     - the entry itself is signed with a listing key made from the lister's key, so only they can change or remove it */
  var LISTING = 38463, MAX_LISTINGS = 2000;
  function boardTag(site) { return 'ob-hypnosphere:' + site; }
  function listingHash(what, site, web, pub, id) { return sha('orions-belt:' + what + ':v1:' + [site, web, pub].concat(id || []).join(':')); }
  async function listingKey(site, web, key) { return hex(await sha('orions-belt:listing-key:v1:' + site + ':' + web + ':' + key)); }
  function tagList(x) {
    var seen = new Set();
    return (Array.isArray(x) ? x : String(x || '').split(/[,\n]/)).map(function (t) { return line(t, 60).replace(/^#+\s*/, '').slice(0, 24).trim().toLowerCase(); }).filter(function (t) { return t && !seen.has(t) && seen.add(t); }).slice(0, 8);
  }
  // info: { name, about, tags, canAdd }. as: { key, room } to show who listed it, or null. old: the version this replaces.
  async function makeListing(site, room, info, key, as, old) {
    await ready(); var pub = pubOf(key), name = line(info.name, 80), c = { v: 1, name: name, about: line(info.about, 300), tags: tagList(info.tags), link: invite(Object.assign({}, room, { name: name }), !!info.canAdd) };
    c.proof = await sign(await listingHash('listing', site, room.id, pub), room.add);
    if (as) { c.by = await idOf(pubOf(as.key), as.room); c.sig = await sign(await listingHash('listed-by', site, room.id, pub, c.by), as.key); }
    return outer(key, LISTING, [['d', room.id], ['t', boardTag(site)]], JSON.stringify(c), old && old.created_at);
  }
  // An empty entry replaces the old one, so it's gone from every relay that gets it.
  async function dropListing(site, web, key, old) { await ready(); return outer(key, LISTING, [['d', web], ['t', boardTag(site)]], '', old && old.created_at); }
  function tagOf(ev, n) { var t = ev.tags.find(function (x) { return Array.isArray(x) && x[0] === n; }); return t && typeof t[1] === 'string' ? t[1] : ''; }
  function listingAt(ev) { return ev.pubkey + ':' + tagOf(ev, 'd'); }
  // Everything is checked, and only the expected fields are kept. Null for anything that isn't exactly right.
  async function readListing(site, ev) {
    try {
      var web = tagOf(ev, 'd');
      if (ev.kind !== LISTING || typeof ev.content !== 'string' || ev.content.length > 6000 || !/^[0-9a-f]{64}$/.test(ev.pubkey) || !/^[0-9a-f]{128}$/.test(ev.sig) || !/^[0-9a-f]{64}$/.test(web) || !Number.isInteger(ev.created_at) || ev.created_at > Date.now() / 1000 + 900) return null;
      if (!ev.tags.some(function (t) { return t[0] === 't' && t[1] === boardTag(site); })) return null;
      var h = await eventHash(ev); if (hex(h) !== ev.id || !await verify(ev.sig, h, ev.pubkey)) return null;
      var o = { id: listingAt(ev), pub: ev.pubkey, web: web, at: ev.created_at * 1000 }; if (!ev.content) return Object.assign(o, { gone: true });
      var c = JSON.parse(ev.content), r = c.v === 1 && typeof c.link === 'string' && readInvite('#join=' + c.link);
      if (!r || r.id !== web || !await verify(c.proof, await listingHash('listing', site, web, ev.pubkey), web)) return null;
      Object.assign(o, { name: line(c.name, 80), about: line(c.about, 300), tags: tagList(Array.isArray(c.tags) ? c.tags : []), canAdd: !!r.add, room: r, by: '' }); if (!o.name) return null; r.name = o.name;
      if (c.by) { var who = await readId(c.by); if (who && who.id === c.by && await inWeb(who, web) && await verify(c.sig, await listingHash('listed-by', site, web, ev.pubkey, c.by), who.key)) o.by = who.id; }
      return o;
    } catch (e) { return null; }
  }
  // Sends one entry and disconnects. Resolves to how many relays took it.
  function post(relays, ev) {
    return Promise.all(relays.map(function (url) {
      return new Promise(function (ok) {
        var ws, t = setTimeout(end, 9000, 0); function end(n) { clearTimeout(t); try { ws.close(); } catch (e) { /* never opened */ } ok(n); }
        try { ws = new WebSocket(url); } catch (e) { return end(0); }
        ws.onopen = function () { ws.send(JSON.stringify(['EVENT', ev])); }; ws.onerror = ws.onclose = function () { end(0); };
        ws.onmessage = function (e) { try { var m = JSON.parse(e.data); if (m[0] === 'OK' && m[1] === ev.id) end(m[2] === true || /^duplicate/.test(m[3]) ? 1 : 0); } catch (x) { /* not a relay message */ } };
      });
    })).then(function (n) { return n.reduce(function (a, b) { return a + b; }, 0); });
  }
  // Reads a site's listings and keeps watching for changes until close(). "own" is this device's entries, sent again to relays that lost them.
  function board(site, relays, own, changed) {
    var items = new Map(), best = new Map(), closed = false, queue = Promise.resolve(), links = relays.map(function (url) {
      var r = { done: false, failed: false }, have = new Map(), n = 0, count = 0, fresh = 0, oldest = Infinity, ws;
      function ask() { count = fresh = 0; var f = { kinds: [LISTING], '#t': [boardTag(site)], limit: 500 }; if (n) f.until = oldest; ws.send(JSON.stringify(['REQ', 'list' + n, f])); }
      function finish(bad) { if (r.done) return; r.done = true; r.failed = !!bad; queue = queue.then(changed); }
      try { ws = new WebSocket(url); } catch (e) { r.done = r.failed = true; return r; }
      var late = setTimeout(finish, 12000, true);
      ws.onopen = ask; ws.onclose = function () { clearTimeout(late); if (!closed) finish(true); };
      ws.onmessage = function (e) {
        if (closed || typeof e.data !== 'string' || e.data.length > 12000) return; var m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m[0] === 'EVENT' && m[2] && Array.isArray(m[2].tags)) {
          var ev = m[2], k = listingAt(ev); count++; oldest = Math.min(oldest, ev.created_at); if (!have.has(k)) fresh++;
          have.set(k, Math.max(have.get(k) || 0, ev.created_at)); queue = queue.then(function () { return take(ev, k); });
        } else if (m[0] === 'EOSE' && m[1] === 'list' + n) {
          if (count >= 100 && fresh && n < 4) { if (n) ws.send(JSON.stringify(['CLOSE', 'list' + n])); n++; return ask(); }
          clearTimeout(late); r.done = true; r.failed = false; queue = queue.then(changed);
          own.forEach(function (x) { if ((have.get(listingAt(x)) || 0) < x.created_at) ws.send(JSON.stringify(['EVENT', x])); });
        } else if (m[0] === 'CLOSED') { clearTimeout(late); finish(true); }
      };
      r.close = function () { clearTimeout(late); ws.close(); }; return r;
    });
    // Newest version wins, whichever relay it came from.
    async function take(ev, k) {
      if (closed || (best.get(k) || 0) >= ev.created_at || (!best.has(k) && best.size >= MAX_LISTINGS)) return;
      var o = await readListing(site, ev); if (!o || closed) return; best.set(k, ev.created_at); o.ev = ev;
      if (o.gone) items.delete(k); else items.set(k, o); changed();
    }
    return {
      items: function () { return Array.from(items.values()); }, add: function (ev) { queue = queue.then(function () { return take(ev, listingAt(ev)); }); return queue; },
      status: function () { return { loading: links.some(function (l) { return !l.done; }), working: links.filter(function (l) { return !l.failed; }).length }; },
      close: function () { closed = true; links.forEach(function (l) { if (l.close) l.close(); }); }
    };
  }

  /* ---------- this device's copy ---------- */
  function store() {
    var db = null;
    function open() {
      return db = db || new Promise(function (ok, no) {
        var r = indexedDB.open('orions-belt', 1);
        r.onupgradeneeded = function () { r.result.createObjectStore('log', { keyPath: 'id' }).createIndex('room', 'room'); };
        r.onsuccess = function () { ok(r.result); }; r.onerror = function () { no(r.error); };
      });
    }
    function run(mode, fn) { return open().then(function (d) { return new Promise(function (ok, no) { var t = d.transaction('log', mode), r = fn(t.objectStore('log')); t.oncomplete = function () { ok(r && r.result); }; t.onerror = t.onabort = function () { no(t.error); }; }); }); }
    return {
      all: function (room) { return run('readonly', function (s) { return s.index('room').getAll(room); }); },
      put: function (x) { return run('readwrite', function (s) { s.put(x); }); },
      clear: function (room) { return run('readwrite', function (s) { s.index('room').openKeyCursor(room).onsuccess = function (e) { var c = e.target.result; if (c) { s.delete(c.primaryKey); c.continue(); } }; }); }
    };
  }

  /* ---------- one tuned-in web ---------- */
  // on: { change(newMessages, live), people(), status() }. Nothing is sent until tune() is called.
  // With on.quiet, this person only looks: nothing says they're here.
  async function tune(room, me, relays, db, on) {
    await ready();
    var log = new Map(), people = new Map(), links = [], closed = false, session = newKey(), queue = Promise.resolve(), full = false, saveFailed = false;
    var began = Date.now(), myId = pubOf(me.key), spot = '', lastSent = 0, spotTimer = null, arrived = [], arriveTimer = null, seen = new Set();
    try { (await db.all(room.id)).forEach(function (x) { log.set(x.id, x); }); } catch (e) { saveFailed = true; }

    function dropped() { var s = new Set(); log.forEach(function (x) { if (x.msg.type === 'remove') x.msg.ids.forEach(function (i) { s.add(x.msg.by + i); }); }); return s; }
    function gone(x, d) { return x.msg.type === 'push' && x.msg.paths.every(function (p, i) { return d.has(x.msg.by + x.id + ':' + i); }); }
    async function keep(msg, ev, live) {
      if (log.has(msg.id)) return;
      if (log.size >= MAX_LOG + (msg.type === 'remove' ? 500 : 0)) { if (!full) { full = true; on.status(); } return; }
      var x = { id: msg.id, room: room.id, msg: msg, ev: ev }; log.set(msg.id, x);
      try { await db.put(x); } catch (e) { saveFailed = true; }
      if (closed) return;
      arrived.push({ msg: msg, live: live }); clearTimeout(arriveTimer);
      arriveTimer = setTimeout(function () { var a = arrived; arrived = []; if (!closed) on.change(a); }, 60);
    }
    async function take(ev, live) {
      if (closed || seen.has(ev.id)) return; // The same message arrives from several relays.
      var msg = await unseal(room, ev); if (!msg || closed) return;
      if (seen.size > 5000) seen.clear();
      seen.add(ev.id);
      if (msg.type !== 'here') return keep(msg, ev, live);
      var was = people.get(msg.by); if (msg.by === myId || (was && was.at >= msg.at)) return;
      if (msg.gone) { people.delete(msg.by); return on.people(); }
      if (!was && people.size >= MAX_PEOPLE) return;
      msg.seen = Date.now(); people.set(msg.by, msg); on.people();
      if (!was || msg.hello) setTimeout(function () { here(); }, Math.random() * Math.max(800, people.size * 40)); // Let someone who just arrived or reloaded see this person too.
    }

    function relay(url) {
      var r = { url: url, open: false, synced: false }, ws = null, tries = 0, timer = null, has = new Set(), pages, count, oldest, fresh, sending = [], pump = null, waitTo = 0;
      function send(x) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(x)); }
      function connect() {
        if (closed) return; clearTimeout(timer);
        try { ws = new WebSocket(url); } catch (e) { return; }
        var mine = ws;
        ws.onopen = function () { if (mine !== ws) return; tries = 0; r.open = true; has = new Set(); pages = 0; page(); send(['REQ', 'live', { kinds: [LIVE], '#t': [room.id], limit: 0 }]); on.status(); here(true); };
        ws.onmessage = function (e) { if (mine === ws && typeof e.data === 'string' && e.data.length < MAX_EVENT + 5000) try { got(JSON.parse(e.data)); } catch (x) { /* not a relay message */ } };
        ws.onerror = function () { /* onclose follows */ };
        ws.onclose = function () { if (mine !== ws) return; r.open = r.synced = false; sending = []; if (closed) return; on.status(); timer = setTimeout(connect, Math.min(60000, 1500 * Math.pow(2, tries++)) * (0.7 + Math.random() * 0.6)); };
      }
      function page() { count = fresh = 0; var f = { kinds: [LOG], authors: [room.id], limit: 500 }; if (pages) f.until = oldest; send(['REQ', 'log' + pages, f]); }
      function got(m) {
        if (m[0] === 'EVENT' && m[2]) {
          var ev = m[2], old = m[1] === 'log' + pages && !r.synced;
          if (ev.kind === LOG) {
            if (old) { count++; oldest = Math.min(count === 1 ? Infinity : oldest, ev.created_at); }
            if (has.has(ev.id) || typeof ev.id !== 'string') return; has.add(ev.id); if (old) fresh++;
            var known = false; log.forEach(function (x) { if (x.ev.id === ev.id) known = true; });
            if (known) return;
          }
          queue = queue.then(function () { return take(ev, r.synced || ev.kind === LIVE); });
        } else if (m[0] === 'EOSE' && m[1] === 'log' + pages) {
          if (count >= 100 && fresh && pages < 15) { send(['CLOSE', 'log' + pages]); pages++; page(); return; }
          if (pages) { send(['CLOSE', 'log' + pages]); send(['REQ', 'new', { kinds: [LOG], authors: [room.id], since: Math.floor(Date.now() / 1000) - 900 }]); }
          queue = queue.then(function () { r.synced = true; on.status(); catchUp(); });
        } else if (m[0] === 'OK') {
          if (m[2] === true || /^duplicate/.test(m[3])) { if (sent(m[1])) on.status(); }
          else if (/rate|slow|too (many|fast)/i.test(m[3] || '')) { waitTo = Date.now() + 8000; var x = Array.from(log.values()).find(function (y) { return y.ev.id === m[1]; }); if (x) publish(x.ev); }
        } else if (m[0] === 'CLOSED' && /^log/.test(m[1])) { r.synced = false; on.status(); }
      }
      function sent(id) { has.add(id); return true; }
      // Gives the relay anything it's missing, including what was pushed without a connection.
      function catchUp() { var d = dropped(); log.forEach(function (x) { if (!has.has(x.ev.id) && !gone(x, d)) publish(x.ev); }); }
      function publish(ev) { sending.push(ev); if (!pump) step(); }
      function step() {
        pump = null; if (!sending.length || !r.open) return;
        if (Date.now() >= waitTo) send(['EVENT', sending.shift()]);
        pump = setTimeout(step, 120);
      }
      r.publish = publish; r.send = send; r.has = function (id) { return has.has(id); };
      r.wake = function () { if (!closed && (!ws || ws.readyState > 1)) { tries = 0; connect(); } };
      r.close = function () { clearTimeout(timer); clearTimeout(pump); if (ws) ws.close(); };
      connect(); return r;
    }

    async function write(body) {
      if (!room.add) throw new Error('This link can view the shared web, but not add to it.');
      if (body.type === 'push' && log.size >= MAX_LOG) throw new Error('This shared web is full, so nothing was pushed. Export it, then start a new shared web with the copy.');
      var s = await seal(room, me, body, LOG, room.add);
      await keep(s.msg, s.ev, true); links.forEach(function (l) { l.publish(s.ev); }); on.status();
      return s.msg;
    }
    // Where this person is. Sent at most about once a second, and every 30 seconds while nothing changes.
    async function here(soon) {
      if (closed || on.quiet) return; clearTimeout(spotTimer);
      var due = lastSent + (soon ? 300 : 1200) - Date.now();
      if (due > 0) { spotTimer = setTimeout(here, due); return; }
      lastSent = Date.now(); await live({ song: spot, hello: lastSent - began < 5000 });
    }
    async function live(body) { if (on.quiet) return; var s = await seal(room, me, Object.assign({ type: 'here', canAdd: !!room.add }, body), LIVE, session); links.forEach(function (l) { l.send(['EVENT', s.ev]); }); }
    var beat = setInterval(function () {
      if (typeof document !== 'undefined' && document.hidden) return;
      here(); var n = people.size; people.forEach(function (p, k) { if (Date.now() - p.seen > 80000) people.delete(k); }); if (n !== people.size) on.people();
    }, 30000);

    links = relays.map(relay);
    return {
      id: myId,
      push: async function (paths) { var out = []; for (var b of batches(paths)) out.push(await write({ type: 'push', paths: b })); return out; },
      remove: async function (ids) {
        var out = await write({ type: 'remove', ids: ids }), d = dropped();
        // Also ask relays to delete the original when nothing in it is left.
        var evs = Array.from(log.values()).filter(function (x) { return x.msg.by === myId && gone(x, d) && ids.some(function (i) { return i.indexOf(x.id) === 0; }); });
        if (evs.length) { var del = await outer(room.add, 5, evs.map(function (x) { return ['e', x.ev.id]; }).concat([['k', String(LOG)]]), ''); links.forEach(function (l) { l.publish(del); }); }
        return out;
      },
      move: function (song) { if (spot !== (song || '')) { spot = song || ''; here(); } },
      introduce: function (who) { me = who; here(true); },
      messages: function () { return Array.from(log.values()).map(function (x) { return x.msg; }); },
      people: function () { return Array.from(people.values()); },
      status: function () {
        var d = dropped(), waiting = 0; log.forEach(function (x) { if (x.msg.by === myId && !gone(x, d) && !links.some(function (l) { return l.has(x.ev.id); })) waiting++; });
        return { open: links.filter(function (l) { return l.open; }).length, synced: links.filter(function (l) { return l.synced; }).length, total: links.length, waiting: waiting, full: full, saveFailed: saveFailed };
      },
      wake: function () { links.forEach(function (l) { l.wake(); }); here(); },
      leave: async function () { if (closed) return; clearInterval(beat); clearTimeout(spotTimer); try { await live({ song: '', gone: true }); } catch (e) { /* already offline */ } closed = true; clearTimeout(arriveTimer); links.forEach(function (l) { l.close(); }); }
    };
  }

  var api = { LISTING: LISTING, listingKey: listingKey, makeListing: makeListing, dropListing: dropListing, readListing: readListing, tagList: tagList, post: post, board: board, idOf: idOf, readId: readId, inWeb: inWeb, newCheck: newCheck, readCheck: readCheck, prove: prove, checkProof: checkProof, webCode: webCode, readWebCode: readWebCode, ready: ready, COLORS: COLORS, MAX_PEOPLE: MAX_PEOPLE, LOG: LOG, LIVE: LIVE, newKey: newKey, pubOf: pubOf, newRoom: newRoom, invite: invite, readInvite: readInvite, backupCode: backupCode, readBackup: readBackup, line: line, seal: seal, unseal: unseal, batches: batches, store: store, tune: tune };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Net = api;
})(typeof self !== 'undefined' ? self : this);
