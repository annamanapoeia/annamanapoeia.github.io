/* Shared webs: the screens and saved settings around net.js. Always starts offline. */
(function () {
  'use strict';
  var C = window.Core, N = window.Net, SITE = window.SITE, cfg = SITE.online || {}, relays = cfg.relays || [];
  var KEY = 'orions-belt:online', names = Object.keys(cfg.people || {}), colors = names.map(function (n) { return cfg.people[n]; });
  var enabled = relays.length > 0 && colors.length > 0 && !!window.indexedDB && !!(window.crypto && crypto.subtle);
  var site = String(cfg.directory || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+$/, ''), listed = enabled && !!site; // Where public listings are filed
  var A = null, el = null, db = N.store(), saved = load(), room = null, link = null, sure = new Map(), turn = 0, cache = null, vizRef = null, incoming = '';

  // An invite link holds a key, so it leaves the address bar before anything else reads the address.
  function takeLink() {
    if (!/^#join=/.test(location.hash)) return;
    incoming = location.hash; history.replaceState(null, '', location.pathname + location.search);
    if (A) { A.unlink(); openLink(); }
  }
  takeLink(); window.addEventListener('hashchange', takeLink);

  /* ---------- saved on this device ---------- */
  function load() {
    var s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* start fresh */ }
    s = s && typeof s === 'object' ? s : {};
    s.webs = (Array.isArray(s.webs) ? s.webs : []).filter(function (r) { return r && /^[0-9a-f]{64}$/.test(r.id) && /^[0-9a-f]{64}$/.test(r.read); });
    s.webs.forEach(function (r) { r.hidden = r.hidden || []; r.draft = r.draft || []; });
    s.known = Array.isArray(s.known) && s.known.length ? s.known : undefined;
    // Keys: { key, label } plus "room" for a web key, or "webs" (where it's been used) for a personal one.
    s.keys = Array.isArray(s.keys) ? s.keys : [];
    if (s.me && s.me.key) { // Before the Keys screen, there was one key for everything.
      if (!s.keys.some(function (k) { return k.key === s.me.key; })) s.keys.unshift({ key: s.me.key, label: 'Personal key', webs: s.webs.map(function (r) { return r.id; }) });
      s.webs.forEach(function (r) { r.as = r.as || s.me.key; }); delete s.me.key;
    }
    return s;
  }
  function save() { if (!enabled || (!saved.me && !saved.webs.length && !saved.keys.length && !saved.known && !saved.check && !saved.browse)) return; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { A.notice('This browser isn’t saving your shared webs. Keep their invite links.'); } }
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return; var now = load();
    // The web that's open here keeps its own unfinished path.
    if (room) now.webs = now.webs.filter(function (r) { return r.id !== room.id; }).concat(room);
    saved = now; if (A) A.refresh();
  });
  function color(i) { return colors[Math.abs(i | 0) % colors.length]; }
  // Each shared web remembers which key is used in it.
  function keyFor(r) { return saved.keys.find(function (k) { return k.key === r.as && (!k.room || k.room === r.id); }); }
  // Someone who opened a link and hasn't joined is only looking: they have no name or key there, and nobody sees them.
  function looking(r) { return !!r.look && !(saved.me && saved.me.name && keyFor(r)); }
  function me(r) { return looking(r) ? { key: N.newKey(), name: 'Guest', color: 0 } : { key: keyFor(r).key, name: saved.me.name, color: saved.me.color }; }
  function on() { return !!link; }
  function view() { if (!cache) cache = C.roomWeb(link.messages(), room.name, room.hidden); return cache; }
  function dot(c) { var d = el('span', { className: 'dot' }); d.style.background = c; return d; }

  /* ---------- going online and offline ---------- */
  async function tune(r) {
    if (link) await stop(); var mine = ++turn, was = true;
    A.notice('Opening ' + r.name + '…'); var k = keyFor(r), quiet = looking(r); if (!quiet && !k.room && k.webs.indexOf(r.id) < 0) { k.webs.push(r.id); save(); }
    var l = await N.tune(r, me(r), relays, db, {
      quiet: quiet,
      change: function (list) { if (mine === turn && link) changed(list); },
      people: function () { if (mine === turn && link) peopleSoon(); },
      status: function () { if (mine !== turn || !link) return; drawStatus(); var now = loading(); if (was && !now) A.refresh(); was = now; }
    });
    if (mine !== turn) { l.leave(); return false; }
    room = r; link = l; cache = null; here(quiet ? r.id : ''); document.getElementById('vizLive').replaceChildren(); spot = want = ''; sure = new Map(); A.done(); A.commit();
    freshen().then(function () { if (link === l) A.commit(); }).catch(function () {}); return true;
  }
  async function stop() { var l = link; turn++; link = room = cache = null; A.commit(); if (l) await l.leave(); }
  // Reloading the page reopens a web someone was only looking at, because the link is no longer in the address bar.
  function here(id) { try { if (id) sessionStorage.setItem(KEY, id); else sessionStorage.removeItem(KEY); } catch (e) { /* a reload starts offline */ } }
  function goOffline() { var n = room.name; here(''); stop(); A.notice('You’re offline. ' + n + ' is kept in Webs.'); }
  function changed(list) {
    var before = new Set(C.graph(view()).edges.map(function (e) { return JSON.stringify(e); }));
    cache = null; A.refresh();
    var news = list.filter(function (x) { return x.live && x.msg.type === 'push' && x.msg.by !== link.id; }), ids = new Set(list.filter(function (x) { return x.live; }).map(function (x) { return x.msg.id; }));
    var paths = view().paths.filter(function (p) { return [p].concat(p.again).some(function (x) { return ids.has(x.id.split(':')[0]); }); });
    if (vizRef && !document.getElementById('vizView').hidden) paths.slice(0, 3).forEach(function (p) { play(p, before); });
    if (news.length) A.hint(news.length === 1 ? news[0].msg.name + ' pushed ' + A.plural(news[0].msg.paths.length, 'path') + '.' : A.plural(news.length, 'new push').replace('pushs', 'pushes') + ' from others.');
  }
  function play(p, before) {
    var fresh = []; if (before) for (var i = 1; i < p.songs.length; i++) { var e = [p.songs[i - 1], p.songs[i]]; if (!before.has(JSON.stringify(e))) fresh.push(e); }
    vizRef.play(p.songs, color(p.color), fresh);
  }
  async function push() {
    if (link && looking(room)) return join();
    var v = view(), d = room.draft, r = room, back = snapshot(); if (d.length < 2 || !room.add) return;
    v.draft = d; var n = C.draftSteps(v).filter(Boolean).length, marks = C.logMarks(v), logged = marks.filter(Boolean).length, undo = function () { back(); A.commit(); };
    r.draft = []; A.commit();
    if (!n && !logged) return A.notice('Every step already exists, so nothing was saved.', 'Undo', undo);
    try {
      var l = link, sent = await l.push([d.map(function (s, i) { return Object.assign({}, s, { log: marks[i] }); })]), ids = sent.map(function (m) { return m.id + ':0'; });
      A.notice('Pushed to ' + r.name + '. ' + (n ? A.plural(n, 'new step') : 'No new steps') + '.' + (logged ? ' ' + A.plural(logged, 'song') + ' logged.' : '') + (l.status().open ? '' : ' It will be sent when you’re connected.'), 'Undo', function () { if (link === l) l.remove(ids).catch(failed); undo(); });
    } catch (e) { undo(); failed(e); }
  }
  function failed(e) { A.notice(e && e.message || 'That didn’t work. Try again.'); }
  function snapshot() { if (!room) return function () {}; var r = room, s = JSON.stringify(r.draft); return function () { r.draft = JSON.parse(s); }; }

  /* ---------- names and colors ---------- */
  function person() {
    var f = A.field('Your name in shared webs', saved.me ? saved.me.name : '', 24), pick = saved.me ? saved.me.color : Math.floor(Math.random() * colors.length);
    var set = el('div', { className: 'swatches', role: 'radiogroup', 'aria-label': 'Your color' }, ...names.map(function (n, i) {
      var r = el('input', { type: 'radio', name: 'color', checked: i === pick, 'aria-label': n }); r.style.setProperty('--c', colors[i]); r.onchange = function () { pick = i; }; return r;
    }));
    return { node: el('div', { className: 'who' }, f.node, el('div', {}, el('span', { textContent: 'Your color' }), set)), input: f.input, use: function () {
      var n = N.line(f.input.value, 24); if (!n) return 'Enter a name.';
      saved.me = { name: n, color: pick }; save();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); // Ask the browser not to clear this.
      if (link && !looking(room)) link.introduce(me(room));
      return '';
    } };
  }
  function note(t) { return { node: el('p', { textContent: t }) }; }
  function editMe() { var p = person(); A.form('Your name and color', [p], 'Save', function () { var m = p.use(); if (m) return m; A.close(); A.commit(); }); }
  /* ---------- identity ----------
     A key is the whole identity. Checking one is always between the two people, and each device keeps its own list of who it has checked. */
  function copyRow(label, text, button) { return el('div', { className: 'invite' }, el('label', {}, label, el('input', { type: 'text', readOnly: true, value: text })), el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: button, 'aria-label': button + ', ' + label, on: function () { A.copy(text); } }))); }
  // The keys checked on this device that could be in the open web: key to label.
  async function freshen() {
    var m = new Map(), r = room; if (r) for (var k of saved.known || []) { var w = await N.readId(k.id); if (w && await N.inWeb(w, r.id)) m.set(w.key, k.label); }
    if (r === room) sure = m;
  }
  function addKey(r, key, label) {
    var same = saved.keys.filter(function (k) { return r ? k.room === r.id : !k.room; }), base = r ? 'Web key for ' + r.name : 'Personal key', n = same.length + 1, taken = function (t) { return saved.keys.some(function (k) { return k.label === t; }); };
    var name = label || base; if (!label && taken(name)) { while (taken(base + ' ' + n)) n++; name = base + ' ' + n; }
    var k = r ? { key: key || N.newKey(), label: name, room: r.id } : { key: key || N.newKey(), label: name, webs: [] };
    saved.keys.push(k); return k;
  }
  function idFor(k) { return N.idOf(N.pubOf(k.key), k.room); }
  // Chooses a saved key or makes one. "r" is missing while a web is being started.
  function keyPick(r, first) {
    var mine = saved.keys.filter(function (k) { return !k.room || (r && k.room === r.id); }), now = first || (r && keyFor(r));
    var s = el('select', {}, ...mine.map(function (k, i) { return el('option', { value: String(i), textContent: k.label, selected: k === now }); }),
      el('option', { value: 'new', textContent: mine.length ? 'A new personal key' : 'A personal key, for any web' }), el('option', { value: 'web', textContent: 'A new key only for this web' }));
    return { node: el('label', {}, 'Your key here', s), use: function (room) { var k = mine[+s.value] || addKey(s.value === 'web' ? room : null); room.as = k.key; save(); return k; } };
  }
  async function useKey(r, k) {
    var live = room === r; if (live) await stop();
    r.as = k.key; save(); A.close(); if (live) await tune(r); else A.commit();
    A.notice('You now use ' + k.label + ' in ' + r.name + '.');
  }
  // Goes online in a web, asking first for whatever is missing. "k" is a key to use there, and "ask" always asks.
  function enter(r, k, ask, see) {
    var p = saved.me && saved.me.name ? null : person(), pick = k || keyFor(r) ? null : keyPick(r), go = function () { if (k) r.as = k.key; save(); A.close(); return tune(r).then(function (ok) { if (ok && (ask || see)) A.show('viz'); }).catch(failed); };
    if (!k && looking(r)) { A.close(); return look(r); }
    if (!p && !pick && !ask) return go();
    A.form('Go online in ' + r.name + '?', [note(k ? 'You’ll use ' + k.label + '.' + (room && room !== r ? ' You’ll leave ' + room.name + '.' : '') : 'Choose how you’ll appear in this web.')].concat(p || [], pick || [], note(PRIVACY)), 'Go online', function () { var m = p && p.use(); if (m) return m; if (pick) pick.use(r); go(); }, ask ? back : null);
  }
  // Where a key leads: a web key to its own web, a personal key to every web it's been used in.
  function leads(k) { return saved.webs.filter(function (r) { return k.room ? r.id === k.room : k.webs.indexOf(r.id) >= 0 || r.as === k.key; }); }
  function travel(k) {
    if (room && keyFor(room) === k && leads(k).length === 1) { A.close(); A.show('viz'); return A.notice('You’re already in ' + room.name + ' with this key.'); }
    var to = leads(k), any = !to.length; if (to.length === 1) return enter(to[0], k, true);
    if (any) to = saved.webs;
    A.open('Go to a web', [el('p', { textContent: any ? k.label + ' hasn’t been used in a shared web on this device yet.' + (to.length ? ' Choose one to use it in, or start or join another.' : ' Start or join one to use it.') : k.label + ' has been used in ' + to.length + ' webs. Choose one.' }),
      to.length ? el('ul', { className: 'items' }, ...to.map(function (r) { return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: r.name }), el('span', { textContent: r === room ? 'You’re online here' + (keyFor(r) === k ? '' : ' with another key') : r.add ? 'You can push' : 'View only' })), el('button', { className: 'text', textContent: 'Go', 'aria-label': 'Go to ' + r.name, on: function () { if (r === room && keyFor(r) === k) { A.close(); A.show('viz'); } else enter(r, k, true); } })); })) : null,
      any ? el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'Start a shared web', on: function () { start(k).catch(failed); } }), el('button', { className: 'sec', textContent: 'Join with a link', on: function () { joinBox(k); } })) : null], back);
  }
  async function copyKey(k) {
    var r = k.room && saved.webs.find(function (x) { return x.id === k.room; }), id = await idFor(k), code = r ? await N.webCode(k.key, r) : await N.backupCode(k.key);
    A.open('Copy ' + k.label, [el('p', { textContent: 'The ID is safe to share. People see it when you prove who you are.' }), copyRow('ID', id, 'Copy ID'),
      el('p', { textContent: 'The backup code is the key itself. Keep it private, like a password. ' + (r ? 'It also opens ' + r.name + ' on another device.' : 'It lets you use this key on another device. It doesn’t include your webs or invite links.') }), copyRow('Backup code', code, 'Copy backup code')], back);
  }
  function removeKey(k) {
    var used = saved.webs.filter(function (r) { return r.as === k.key; });
    A.confirmBox('Remove ' + k.label + '?', 'This deletes the key from this device. Without its backup code, you can’t get it back, prove you’re its owner, or remove paths you pushed with it.' + (used.length ? ' You’ll choose another key the next time you go online in ' + (used.length === 1 ? used[0].name : 'the ' + used.length + ' webs that use it') + '.' : '') + (room && keyFor(room) === k ? ' You’ll go offline now.' : ''), 'Remove key', function () {
      if (room && keyFor(room) === k) stop();
      saved.keys = saved.keys.filter(function (x) { return x !== k; }); used.forEach(function (r) { delete r.as; });
      try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { failed(e); }
    }, back, back);
  }
  function newKeyBox() {
    var f = A.field('Name, seen only by you', '', 40), s = el('select', {}, el('option', { value: '', textContent: 'Personal, for any web' }), ...saved.webs.map(function (r, i) { return el('option', { value: String(i + 1), textContent: 'Only for ' + r.name }); }));
    A.form('New key', [f, { node: el('label', {}, 'Kind', s) }], 'Create key', function () { addKey(saved.webs[s.value - 1], null, N.line(f.input.value, 40)); keep(); back(); }, back);
  }
  function keep() { save(); A.commit(); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); }
  function restoreBox() {
    var f = A.field('Backup code', '', 1000), err = el('p', { className: 'err', role: 'alert' });
    A.open('Restore a key', [el('p', { textContent: 'Paste the backup code of a personal key or a web key. It’s added to your list.' }), f.node, err, el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: 'Restore', on: async function () {
      var w = await N.readWebCode(f.input.value), key = w ? w.key : await N.readBackup(f.input.value); if (!key) { err.textContent = 'That isn’t a complete backup code.'; return; }
      if (saved.keys.some(function (k) { return k.key === key && (k.room || '') === (w ? w.room.id : ''); })) { err.textContent = 'That key is already in your list.'; return; }
      var r = null; if (w) { r = saved.webs.find(function (x) { return x.id === w.room.id; }); if (r) r.add = r.add || w.room.add; else { r = Object.assign(w.room, { hidden: [], draft: [] }); saved.webs.push(r); } }
      var k = addKey(r, key); if (r && !keyFor(r)) r.as = k.key; keep(); await keys(); A.notice(k.label + ' restored. Select Go to use it.');
    } }))], back);
  }
  async function keys() {
    await N.ready(); var ids = await Promise.all(saved.keys.map(idFor)), known = saved.known || [];
    var list = function (web) {
      var some = saved.keys.filter(function (k) { return !!k.room === web; });
      return [el('h3', { textContent: web ? 'Web keys' : 'Personal keys' }), el('p', { textContent: web ? 'Each works in one shared web.' : 'Each works in any shared web.' }), some.length ? el('ul', { className: 'items keys' }, ...some.map(function (k) {
        var to = leads(k), here = room && keyFor(room) === k;
        return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: k.label }), el('span', { className: 'code', textContent: ids[saved.keys.indexOf(k)].slice(0, 14) + '…' }), el('span', { textContent: here ? 'In use now in ' + room.name : to.length === 1 ? 'Leads to ' + to[0].name : to.length ? 'Leads to ' + to.length + ' webs' : 'Not used yet' })),
          el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'Go', 'aria-label': 'Go where ' + k.label + ' leads', on: function () { travel(k); } }), el('button', { className: 'text', textContent: 'Copy', 'aria-label': 'Copy ' + k.label, on: function () { copyKey(k).catch(failed); } }), el('button', { className: 'text danger', textContent: 'Remove', 'aria-label': 'Remove ' + k.label, on: function () { removeKey(k); } })));
      })) : el('p', { textContent: 'None yet.' })];
    };
    A.open('Keys', [
      el('p', { textContent: 'Each key is a random identity with no account behind it. Whoever holds a key is that person.' }),
      ...list(false), ...list(true),
      el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'New key', on: newKeyBox }), el('button', { className: 'sec', textContent: 'Restore a key', on: restoreBox })),
      el('h3', { textContent: 'Prove identity' }), el('p', { textContent: 'Check that someone holds the key you know them by, or prove you hold yours.' }),
      el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'Check someone', on: function () { checkBox().catch(failed); } }), el('button', { className: 'sec', textContent: 'Answer a check', disabled: !saved.keys.length, on: answerBox })),
      known.length ? el('h3', { textContent: 'Checked by you' }) : null,
      known.length ? el('ul', { className: 'items' }, ...known.map(function (k) { return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: k.label }), el('span', { className: 'code', textContent: k.id })), el('button', { className: 'text danger', textContent: 'Remove', 'aria-label': 'Remove ' + k.label + ' from checked people', on: async function () { saved.known = known.filter(function (x) { return x !== k; }); if (!saved.known.length) delete saved.known; save(); await freshen(); A.commit(); back(); } })); })) : null
    ]);
  }
  function back() { keys().catch(failed); }
  async function checkBox() {
    // The code stays the same until it's used, so the page can close while waiting for an answer.
    saved.check = saved.check || await N.newCheck(); save();
    var f = A.field('Their proof', '', 2000), err = el('p', { className: 'err', role: 'alert' });
    A.open('Check someone', [
      el('p', { textContent: '1. Send this code to the person, somewhere you already know them. They paste it under Keys, Answer a check. Each code works for one person.' }), copyRow('Check code', saved.check, 'Copy code'),
      el('p', { textContent: '2. Paste the proof they send back.' }), f.node, err,
      el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: 'Check proof', on: async function () {
        try { var who = await N.checkProof(f.input.value, saved.check); if (!who) { err.textContent = 'This proof isn’t valid for this code. Check that all of it was copied, and that they used the code above.'; return; } await result(who); } catch (e) { failed(e); }
      } }))
    ], back);
  }
  async function result(who) {
    delete saved.check; save();
    var webs = []; for (var r of saved.webs) if (await N.inWeb(who, r.id)) webs.push(r);
    var here = link && webs.indexOf(room) >= 0 ? link.messages().concat(link.people(), [{ by: link.id, name: saved.me.name, at: Infinity }]).filter(function (m) { return m.by === who.key; }).sort(function (a, b) { return b.at - a.at; })[0] : null, started = webs.filter(function (r) { return r.owner === who.id; });
    var old = (saved.known || []).find(function (k) { return k.id === who.id; }), f = A.field('Save them as', old ? old.label : here ? here.name : '', 40);
    A.form('See whose key this is', [
      { node: el('div', { className: 'intro' }, el('p', { textContent: 'The proof is valid for this ' + who.kind + ' key. Make sure it’s the person you expected.' }), el('p', { className: 'code', textContent: who.id }),
        who.kind === 'web' && !webs.length ? el('p', { textContent: 'It belongs to a shared web that isn’t on this device.' }) : null,
        here ? el('p', { textContent: 'In ' + room.name + ', this is ' + here.name + '.' }) : link ? el('p', { textContent: 'Nobody seen in ' + room.name + ' uses this key.' }) : null,
        started.length ? el('p', { textContent: 'It matches the starter named in your invite to ' + started.map(function (r) { return r.name; }).join(', ') + '.' }) : null,
        el('p', { textContent: 'This doesn’t prove a real name, or that they didn’t pass your code to someone else.' })) }, f
    ], 'Save', function () {
      var n = N.line(f.input.value, 40); if (!n) return 'Enter a name.';
      saved.known = (saved.known || []).filter(function (k) { return k.id !== who.id; }).concat({ id: who.id, label: n, at: new Date().toISOString() }); save(); freshen().then(function () { A.commit(); return keys(); }).catch(failed);
    }, back);
  }
  function answerBox() {
    var f = A.field('Check code they sent you', '', 500), s = el('select', {}, ...saved.keys.map(function (k, i) { return el('option', { value: String(i), textContent: k.label }); })), err = el('p', { className: 'err', role: 'alert' }), out = el('div', { role: 'status' });
    f.input.oninput = s.onchange = function () { out.replaceChildren(); err.textContent = ''; };
    A.open('Answer a check', [el('p', { textContent: 'Only answer a check from the person you’re talking to. The proof shows them the ID of the key you choose, never the key itself.' }), f.node, el('label', {}, 'Answer with', s), err,
      el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: 'Make proof', on: async function () {
        try { var k = saved.keys[+s.value], p = await N.prove(k.key, k.room, f.input.value); if (!p) { err.textContent = 'That isn’t a complete check code. It starts with obc1_.'; return; } err.textContent = ''; out.replaceChildren(copyRow('Your proof, to send back', p, 'Copy proof')); } catch (e) { failed(e); }
      } })), out], back);
  }
  function starter(r) { var k = r.owner && (saved.known || []).find(function (x) { return x.id === r.owner; }); return r.owner ? el('div', { className: 'intro' }, el('p', { textContent: k ? 'The invite says ' + k.label + ' started this web. You’ve checked that key.' : 'The invite says the person with this ID started this web. To check that, use Keys in the Webs tab.' }), k ? null : el('p', { className: 'code', textContent: r.owner })) : null; }

  /* ---------- starting, joining, inviting ---------- */
  var PRIVACY = 'While you’re online, people in this web see your name, your color, and the song you’re on. Relays pass on encrypted messages they can’t read, but the companies and people running them can see your IP address. Other people in the web can’t.';
  var OPEN = 'Anyone can join a public web, so anyone may see these while you’re in it, and the paths you push stay visible.';
  async function start(key) {
    await N.ready();
    var f = A.field('Name', '', 80), p = person(), own = A.webs().filter(function (w) { return w.paths.length; });
    var s = el('select', {}, el('option', { value: '', textContent: 'An empty web' }), ...own.map(function (w) { return el('option', { value: w.id, textContent: 'A copy of ' + w.name }); })), k = keyPick(null, key), o = el('input', { type: 'checkbox' });
    A.form('Start a shared web', [f, { node: el('label', {}, 'Begin with', s) }, p, k, { node: el('label', { className: 'tick' }, o, el('span', { textContent: 'Include my key’s ID in invites, so people can check that I started this web' })) }, note(PRIVACY)], 'Start and go online', function () {
      var base = own.find(function (w) { return w.id === s.value; }), name = N.line(f.input.value, 80) || (base ? base.name : ''); if (!name) return 'Enter a name for the web.';
      var paths = base ? base.paths.map(function (x) { return x.songs.map(function (id) { return base.songs[id]; }); }) : [];
      try { N.batches(paths); } catch (e) { return e.message; }
      var m = p.use(); if (m) return m;
      var r = Object.assign(N.newRoom(name), { hidden: [], draft: [] }); var used = k.use(r); saved.webs.push(r); save(); A.close();
      Promise.resolve(o.checked ? idFor(used) : '').then(function (id) { if (id) { r.owner = id; save(); } return tune(r); }).then(async function (ok) { if (!ok) return; if (paths.length) await link.push(paths); inviteBox(r); }).catch(failed);
    });
  }
  var joinAs = null;
  function joinBox(key) {
    joinAs = saved.keys.indexOf(key) >= 0 ? key : null;
    var f = A.field('Invite link', '', 3000);
    A.form('Join a shared web', [f, note('Paste a link someone sent you. You’ll see what it is before going online.')], 'Continue', function () { if (!/#join=/.test(f.input.value)) return 'That isn’t an invite link.'; incoming = f.input.value.trim(); openInvite(); });
  }
  async function readLink() {
    var text = incoming, r; incoming = ''; if (!text) return null; if (!document.getElementById('dlg').open) joinAs = null;
    if (!enabled) { A.notice('Shared webs aren’t available here.'); return null; }
    try { await N.ready(); r = N.readInvite(text); } catch (e) { A.notice('The invite couldn’t be opened. Check your connection and open the link again.'); return null; }
    if (!r) A.notice('This invite link is incomplete. Ask for it again.'); return r;
  }
  function look(r) { return tune(r).then(function (ok) { if (ok) A.show('viz'); }).catch(failed); }
  // An opened link goes straight to the web in Visualization, with nothing to fill in. Joining comes later, if they want to.
  async function openLink() {
    var r = await readLink(); if (!r) return; var have = saved.webs.find(function (x) { return x.id === r.id; });
    if (have) { have.add = r.add || have.add; have.read = r.read; have.owner = have.owner || r.owner; } else { have = Object.assign(r, { hidden: [], draft: [] }); saved.webs.push(have); }
    if (!saved.me || !saved.me.name || !keyFor(have)) have.look = true;
    save(); A.close(); if (room === have) { A.commit(); A.show('viz'); } else await look(have);
  }
  // A web opened by link is read only until its viewer joins, which asks for a name and key.
  function join() { incoming = '#join=' + N.invite(room, !!room.add); return openInvite().catch(failed); }
  // "open" is true for a web from the Public tab.
  async function openInvite(open) {
    var r = await readLink(); if (!r) return; var seen = room && room.id === r.id && looking(room);
    var have = saved.webs.find(function (x) { return x.id === r.id; }), p = person(), k = have && keyFor(have) ? null : keyPick(have, joinAs), from = starter(have || r), can = !!(r.add || (have && have.add));
    var isNew = !saved.me || !saved.me.name, steps = isNew ? [
      { node: el('div', { className: 'intro' }, el('h3', { textContent: open ? 'A public shared web' : seen ? 'Join this shared web' : 'You’ve been invited to a shared web' }), el('p', { textContent: document.title.replace(/'/g, '’') + ' maps how songs lead to other songs. In a shared web, a group builds one map together. ' + (can ? 'You can explore this one and push paths to it.' : 'This link lets you explore it, but not push to it.') }), from) },
      { node: el('div', { className: 'intro' }, el('h3', { textContent: 'Create your identity' }), el('p', { textContent: 'Choose a name and color. There’s no account, email, or password.' + (open ? ' ' + OPEN : '') })) }, p, ...(k ? [k] : []),
      { node: el('div', { className: 'intro' }, el('h3', { textContent: 'Privacy and security' }), el('p', { textContent: 'People in this web see your name, color, current song, and the paths you push. They can’t see your IP address. Messages are encrypted, but whoever runs the relays that carry them can see your IP address.' }),
        el('p', { textContent: 'Your identity is a random secret key kept only in this browser. To keep it if you change devices, save its backup code from Keys in the Webs tab. A key only for this web can’t be matched to you in other webs, though your name might be.' }),
        seen ? null : el('p', { textContent: 'Nothing connects until you select the button below.' })) }
    ] : null;
    A.form(have ? have.name : r.name, steps || [note(can ? 'This is a shared web. You can explore it and push paths to it.' : 'This is a shared web. This link lets you explore it, but not push to it.'), ...(from ? [{ node: from }] : []), p, ...(k ? [k] : []), ...(open ? [note(OPEN)] : []), note(PRIVACY)], seen ? 'Join Web' : isNew ? 'Create identity and go online' : 'Go online', function () {
      var m = p.use(); if (m) return m;
      if (have) { if (r.add) have.add = r.add; if (!open) have.read = r.read; have.owner = have.owner || r.owner; } else { have = Object.assign(r, { hidden: [], draft: [] }); saved.webs.push(have); }
      if (k) k.use(have); delete have.look;
      save(); A.close(); tune(have).then(function (ok) { if (ok) A.show('viz'); }).catch(failed);
    });
  }
  function inviteBox(r) {
    var row = function (title, text, canAdd) {
      var url = location.origin + location.pathname + '#join=' + N.invite(r, canAdd);
      return el('div', { className: 'invite' }, el('h3', { textContent: title }), el('p', { textContent: text }), el('div', { className: 'btns' },
        navigator.share ? el('button', { className: 'primary', textContent: 'Share', 'aria-label': 'Share link: ' + title, on: function () { navigator.share({ title: r.name, url: url }).catch(function (e) { if (e.name !== 'AbortError') A.copy(url); }); } }) : null,
        el('button', { className: navigator.share ? 'sec' : 'primary', textContent: 'Copy link', 'aria-label': 'Copy link: ' + title, on: function () { A.copy(url); } })));
    };
    A.open('Invite to ' + r.name, [row('View link', 'Opens the web in Visualization right away. People can explore it without a name or any setup.', false), r.add ? row('Adding link', 'Opens the same way. People who choose Join Web can also push paths.', true) : null,
      el('p', { textContent: 'Anyone who gets a link can use it or pass it on, and links can’t be taken back. To shut someone out, start a new shared web.' + (r.add ? '' : ' You have a view link, so that’s the one you can share.') })]);
  }
  function manage(r) {
    A.open(r.name, [el('p', { textContent: looking(r) ? 'You’re looking at this web without joining, so nobody sees you there.' : r.add ? 'You can push to this web.' : 'You joined with a view link. Open an adding link to push.' }), starter(r), keyFor(r) ? el('p', { textContent: 'Your key here is ' + keyFor(r).label + '.' }) : null, el('div', { className: 'btns' },
      el('button', { className: 'sec', textContent: 'Invite', on: async function () { await N.ready(); inviteBox(r); } }),
      looking(r) ? (room === r ? el('button', { className: 'sec', textContent: 'Join Web', on: join }) : null) : el('button', { className: 'sec', textContent: 'Change key', on: function () {
        N.ready().then(function () { var k = keyPick(r); A.form('Change your key in ' + r.name, [note('With another key, you’re a different person to everyone else. You can’t remove paths you pushed with the old one unless you change back.'), k], 'Use this key', function () { var was = r.as, x = k.use(r); r.as = was; if (x.key === was) return 'You already use this key here.'; useKey(r, x).catch(failed); }, function () { manage(r); }); }).catch(failed);
      } }),
      listed && r.add ? el('button', { className: 'sec', textContent: isUp(r) ? 'Edit public listing' : 'List publicly', on: function () { N.ready().then(function () { listBox(r, function () { manage(r); }); }).catch(failed); } }) : null,
      room === r && view().log.length ? el('button', { className: 'sec', textContent: 'Push log, ' + view().log.length.toLocaleString(), on: function () { A.logDialog(view(), function () { manage(r); }); } }) : null,
      r.hidden.length ? el('button', { className: 'sec', textContent: 'Show ' + A.plural(r.hidden.length, 'hidden path'), on: function () { r.hidden = []; cache = null; A.commit(); A.close(); } }) : null,
      el('button', { className: 'sec danger', textContent: 'Leave web', on: function () {
        A.confirmBox('Leave ' + r.name + '?', 'This removes the web and any keys made only for it from this device. What you pushed stays for everyone else. ' + (isUp(r) ? 'So does its public listing, unless you remove that first. ' : '') + 'You’ll need an invite link to come back.', 'Leave web', function () {
          if (room === r) stop(); saved.webs = saved.webs.filter(function (x) { return x.id !== r.id; }); saved.keys = saved.keys.filter(function (k) { if (k.webs) k.webs = k.webs.filter(function (x) { return x !== r.id; }); return k.room !== r.id; }); if (!saved.webs.length) save(); db.clear(r.id).catch(function () {});
          try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* reported by save */ }
        }, function () { manage(r); }, A.close);
      } }))]);
  }

  /* ---------- Webs tab ---------- */
  function websTab() {
    if (!enabled) return [];
    var kids = [], others = saved.webs.filter(function (r) { return r !== room; });
    if (link) kids.push(el('div', { className: 'tuned' }, el('p', {}, el('span', { className: 'dot live' }), el('b', { textContent: room.name }), el('span', { className: 'muted net-status', textContent: statusText() })),
      el('p', { className: 'muted', textContent: 'This web has ' + A.plural(Object.keys(view().songs).length, 'song') + '. Explore and Visualization show it, and Push saves only here. Your own webs haven’t changed and come back when you go offline.' }),
      el('div', { className: 'btns' }, el('button', { id: 'o-invite', className: 'primary', textContent: 'Invite', on: function () { inviteBox(room); } }), el('button', { id: 'o-off', className: 'sec', textContent: 'Go offline', on: goOffline }), el('button', { id: 'o-man', className: 'text', textContent: 'Manage', on: function () { manage(room); } }))));
    kids.push(el('h3', { textContent: 'Shared webs' }),
      el('p', { className: 'muted', textContent: 'A shared web works like a group chat, with paths as the messages.' + (link ? '' : ' You’re offline until you choose to go online.') }),
      el('div', { className: 'btns' }, el('button', { id: 'o-new', className: 'sec', textContent: 'Start a shared web', on: function () { start().catch(failed); } }), el('button', { id: 'o-join', className: 'sec', textContent: 'Join with a link', on: joinBox })));
    if (others.length) kids.push(el('ul', { className: 'items' }, ...others.map(function (r) {
      return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: r.name }), el('span', { textContent: r.add ? 'You can push' : 'View only' })),
        el('button', { id: 't-' + r.id, className: 'text', textContent: 'Go online', 'aria-label': 'Go online in ' + r.name, on: function () { N.ready().then(function () { enter(r); }).catch(failed); } }),
        el('button', { id: 'n-' + r.id, className: 'text', textContent: 'Manage', 'aria-label': 'Manage ' + r.name, on: function () { manage(r); } }));
    })));
    kids.push(el('div', { className: 'btns me' }, saved.me ? el('span', {}, dot(color(saved.me.color)), saved.me.name) : null, saved.me ? el('button', { id: 'o-me', className: 'text', textContent: 'Change', 'aria-label': 'Change your name and color', on: function () { N.ready().then(editMe); } }) : null, el('button', { id: 'o-keys', className: 'text', textContent: 'Keys', on: back })));
    return kids;
  }

  /* ---------- Public tab: webs anyone can find and join ----------
     Listings live on the relays, filed under this site's directory name. The tab connects only after it's asked to, and disconnects when it's left. */
  var board = null, pub = null, SHOW = 30, shown = SHOW, opening = 0;
  function isUp(r) { return !!(r.listing && r.listing.ev && r.listing.ev.content); }
  function mineOf(l) { return saved.webs.find(function (r) { return r.id === l.web && r.listing && r.listing.pub === l.pub; }); }
  async function openPublic() {
    if (!listed || board || !saved.browse) return publicTab(); var turn = ++opening; publicTab();
    try { await N.ready(); } catch (e) { return failed(e); }
    // A key restored on another device can manage the listings it made.
    var could = new Map(); for (var r of saved.webs) if (r.add && !r.listing) for (var k of saved.keys) { var s = await N.listingKey(site, r.id, k.key); could.set(N.pubOf(s) + ':' + r.id, { r: r, key: s }); }
    if (turn !== opening || board) return; var wait = 0;
    var b = board = N.board(site, relays, saved.webs.map(function (r) { return r.listing && r.listing.ev; }).filter(Boolean), function () {
      if (board !== b || wait) return; wait = setTimeout(function () {
        wait = 0; if (board !== b) return;
        b.items().forEach(function (l) { var m = could.get(l.id), r = mineOf(l); if (m && !m.r.listing) { m.r.listing = { key: m.key, pub: l.pub, ev: l.ev }; save(); } else if (r && r.listing.ev.created_at < l.ev.created_at) { r.listing.ev = l.ev; save(); } });
        publicTab();
      }, 150);
    });
    publicTab();
  }
  function closePublic() { opening++; if (board) { board.close(); board = null; } }
  function publicTab() {
    var body = document.getElementById('publicBody'); if (!listed || !body || !el) return;
    if (!saved.browse) {
      pub = null; body.replaceChildren(el('h2', { textContent: 'Public webs' }), el('p', { textContent: 'Shared webs that anyone can find and join. You can search them, or list one of yours.' }),
        el('p', { className: 'muted', textContent: 'The list is kept on public relays, filed under ' + site + '. Opening it connects you to those relays, and whoever runs them can see your IP address. The people who listed the webs can’t.' }),
        el('div', { className: 'btns' }, el('button', { id: 'p-open', className: 'primary', textContent: 'Show public webs', on: function () { saved.browse = true; save(); openPublic(); } })));
      return;
    }
    if (!pub) {
      pub = { q: el('input', { type: 'search', id: 'p-q', placeholder: 'Name or tag', autocomplete: 'off', enterKeyHint: 'search' }), can: el('select', { id: 'p-can' }, el('option', { value: '', textContent: 'All webs' }), el('option', { value: 'a', textContent: 'Anyone can push' }), el('option', { value: 'v', textContent: 'View only' })),
        say: el('p', { className: 'muted', role: 'status' }), list: el('ul', { className: 'items listings' }), end: el('div', { className: 'btns' }) };
      pub.q.oninput = pub.can.onchange = function () { shown = SHOW; publicTab(); };
      body.replaceChildren(el('h2', { textContent: 'Public webs' }), el('p', { className: 'muted', textContent: 'Shared webs that anyone can find and join. Anyone can list one, and nobody reviews them.' }),
        el('div', { className: 'finder' }, el('label', {}, 'Search', pub.q), el('label', {}, 'Show', pub.can)), el('div', { className: 'btns' }, el('button', { id: 'p-list', className: 'sec', textContent: 'List a web', on: function () { N.ready().then(function () { chooseWeb(); }).catch(failed); } })), pub.say, pub.list, pub.end);
    }
    var hide = saved.hide || [], ban = cfg.blocked || [], every = board ? board.items().filter(function (l) { return ban.indexOf(l.web) < 0; }) : [], all = every.filter(function (l) { return hide.indexOf(l.id) < 0; });
    var hits = C.searchListings(all.filter(function (l) { return !pub.can.value || l.canAdd === (pub.can.value === 'a'); }), pub.q.value), s = board ? board.status() : { loading: true, working: 1 };
    pub.say.textContent = hits.length ? (hits.length === all.length ? A.plural(all.length, 'public web') : hits.length + ' of ' + all.length + ' public webs') + (s.loading ? ', still loading…' : '') : s.loading ? 'Loading…' : !s.working ? 'The relays can’t be reached right now.' : all.length ? 'No public webs match.' : 'No public webs yet.';
    // Rows that haven't changed stay in place, so a tap still lands while others load.
    var old = new Map(Array.from(pub.list.children).map(function (n) { return [n.dataset.id, n]; }));
    hits.slice(0, shown).forEach(function (l, i) {
      var have = saved.webs.find(function (r) { return r.id === l.web; }), state = [l.ev.id, have ? (have.add ? 2 : 1) : 0, have && have === room, !!mineOf(l), who(l)].join('|'), n = old.get(l.id); old.delete(l.id);
      if (!n || n.dataset.state !== state) { var x = card(l, have); x.dataset.id = l.id; x.dataset.state = state; if (n) n.replaceWith(x); n = x; }
      if (pub.list.children[i] !== n) pub.list.insertBefore(n, pub.list.children[i] || null);
    });
    old.forEach(function (n) { n.remove(); });
    var away = every.length - all.length;
    pub.end.replaceChildren(...[hits.length > shown ? el('button', { className: 'sec', textContent: 'Show more, ' + (hits.length - shown) + ' left', on: function () { shown += SHOW; publicTab(); } }) : null,
      !s.loading && !s.working ? el('button', { className: 'sec', textContent: 'Try again', on: function () { closePublic(); openPublic(); } }) : null,
      away ? el('button', { className: 'text', textContent: 'Show ' + A.plural(away, 'hidden listing'), on: function () { delete saved.hide; save(); publicTab(); } }) : null].filter(Boolean));
  }
  function who(l) {
    if (mineOf(l)) return 'Listed by you' + (l.by ? ', showing your key' : ''); if (!l.by) return 'Listed without a key';
    var k = (saved.known || []).find(function (x) { return x.id === l.by; }); return k ? 'Listed by ' + k.label + ' ✓' : 'Listed by ' + l.by.slice(0, 14) + '…';
  }
  function card(l, have) {
    return el('li', {}, el('div', { className: 'listing' }, el('h3', { textContent: l.name }), el('p', { className: 'muted small', textContent: (l.canAdd ? 'Anyone can push' : 'View only') + ' · ' + who(l) }),
      l.about ? el('p', { className: 'about', textContent: l.about }) : null,
      l.tags.length ? el('div', { className: 'tags' }, ...l.tags.map(function (t) { return el('button', { className: 'tagged', textContent: '#' + t, 'aria-label': 'Search for the tag ' + t, on: function () { pub.q.value = '#' + t; shown = SHOW; publicTab(); document.getElementById('publicView').scrollTop = 0; } }); })) : null,
      el('div', { className: 'btns' }, ...joins(l, have), mineOf(l) ? el('button', { className: 'sec', textContent: 'Edit listing', 'aria-label': 'Edit listing for ' + l.name, on: function () { N.ready().then(function () { listBox(mineOf(l)); }).catch(failed); } }) : null, el('button', { className: 'text', textContent: 'Details', 'aria-label': 'Details of ' + l.name, on: function () { details(l); } }))));
  }
  // A web you're already in just opens. Otherwise each way in gets its own button.
  function joins(l, have) {
    var go = function (text, cls, canAdd) { return el('button', { className: cls, textContent: text, 'aria-label': text + ', ' + l.name, on: function () { incoming = '#join=' + N.invite(l.room, canAdd); openInvite(true).catch(failed); } }); };
    if (have && (have.add || !l.canAdd)) return [el('button', { className: 'primary', textContent: have === room ? 'Open' : 'Go online', 'aria-label': (have === room ? 'Open ' : 'Go online in ') + l.name, on: function () { if (have === room) { A.close(); return A.show('viz'); } N.ready().then(function () { enter(have, null, false, true); }).catch(failed); } })];
    return [l.canAdd ? go('Join to push', 'primary', true) : null, have ? null : go(l.canAdd ? 'View only' : 'Join to view', l.canAdd ? 'sec' : 'primary', false)].filter(Boolean);
  }
  function details(l) {
    A.open(l.name, [el('p', { textContent: (l.canAdd ? 'Anyone can push to this web.' : 'This listing lets people view the web, but not push.') + ' Listed ' + A.stamp(l.at) + '.' }), l.about ? el('p', { className: 'about', textContent: l.about }) : null,
      l.by ? copyRow('Listed by this key', l.by, 'Copy ID') : el('p', { textContent: 'Whoever listed this chose not to show a key.' }),
      l.by ? el('p', { textContent: 'The listing is signed by this key. That doesn’t say who holds it. To find out, send them a check code from Keys in the Webs tab.' }) : null, copyRow('Web ID', l.web, 'Copy ID'),
      el('div', { className: 'btns' }, ...joins(l, saved.webs.find(function (r) { return r.id === l.web; })), mineOf(l) ? null : el('button', { className: 'sec', textContent: 'Hide on this device', on: function () { saved.hide = (saved.hide || []).concat(l.id); save(); A.close(); publicTab(); } }))]);
  }
  function chooseWeb() {
    var can = saved.webs.filter(function (r) { return r.add; });
    A.open('List a web', [el('p', { textContent: can.length ? 'Choose a shared web you can push to.' : 'Only shared webs you can push to can be listed. Start one first, empty or from a copy of one of your webs.' }),
      can.length ? el('ul', { className: 'items' }, ...can.map(function (r) { return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: r.name }), el('span', { textContent: isUp(r) ? 'Listed' : 'Not listed by you' })), el('button', { className: 'text', textContent: isUp(r) ? 'Edit' : 'Choose', 'aria-label': (isUp(r) ? 'Edit ' : 'Choose ') + r.name, on: function () { listBox(r, chooseWeb); } })); })) : null,
      el('div', { className: 'btns' }, el('button', { className: can.length ? 'sec' : 'primary', textContent: 'Start a shared web', on: function () { start().catch(failed); } }))]);
  }
  async function listBox(r, back) {
    var was = isUp(r) ? await N.readListing(site, r.listing.ev) : null, f = A.field('Name', was ? was.name : r.name, 80), about = el('textarea', { className: 'about-in', rows: 4, maxLength: 300, value: was ? was.about : '' }), tags = A.field('Tags, separated by commas', was ? was.tags.join(', ') : '', 220);
    var can = el('select', {}, el('option', { value: 'v', textContent: 'View only' }), el('option', { value: 'a', textContent: 'View and push', selected: !!(was && was.canAdd) }));
    var keys = saved.keys.filter(function (k) { return !k.room || k.room === r.id; }), ids = await Promise.all(keys.map(idFor)), as = el('select', {}, el('option', { value: '', textContent: 'Don’t show a key' }), ...keys.map(function (k, i) { return el('option', { value: String(i), textContent: k.label, selected: !!(was && was.by === ids[i]) }); }));
    A.form(was ? 'Edit public listing' : 'List ' + r.name + ' publicly', [f, { node: el('label', {}, 'Description', about) }, tags, { node: el('label', {}, 'What anyone can do', can) }, { node: el('label', {}, 'Show who listed it', as) },
      note('A shown key lets people check that it’s yours. A personal key is the same everywhere you use it, so it can connect this listing to you in other webs. A web key can’t.'),
      note('Listing publishes the web’s link. Anyone can then see its songs, its paths, and who’s online. With “View and push,” strangers can add anything, up to the web’s limit. You can remove the listing, but not take back the link from people who already have it.'),
      ...(was ? [{ node: el('div', { className: 'btns' }, el('button', { type: 'button', className: 'sec danger', textContent: 'Remove listing', on: function () { A.confirmBox('Remove this listing?', r.name + ' leaves the Public tab. The web itself stays, and people who already have its link can still use it.', 'Remove listing', function () { send(r, r.listing.key, null).catch(failed); }, function () { listBox(r, back); }, A.close); } })) }] : [])],
    was ? 'Save listing' : 'List publicly', function () {
      if (!N.line(f.input.value, 80)) return 'Enter a name.'; var k = as.value === '' ? null : keys[+as.value], mine = keyFor(r), info = { name: f.input.value, about: about.value, tags: N.tagList(tags.input.value), canAdd: can.value === 'a' };
      A.close(); (async function () { await send(r, r.listing ? r.listing.key : mine ? await N.listingKey(site, r.id, mine.key) : N.newKey(), info, k); })().catch(failed);
    }, back);
  }
  // Publishes a listing, or removes it when "info" is null. Saved here only once a relay has taken it.
  async function send(r, key, info, as) {
    A.notice(info ? 'Listing ' + r.name + '…' : 'Removing the listing…'); var old = r.listing && r.listing.ev;
    var ev = info ? await N.makeListing(site, r, info, key, as && { key: as.key, room: as.room }, old) : await N.dropListing(site, r.id, key, old);
    var n = await N.post(relays, ev); if (!n) return A.notice('No relay accepted that, so nothing changed. Check your connection and try again.');
    r.listing = { key: key, pub: ev.pubkey, ev: ev }; saved.browse = true; save();
    A.show('public'); if (board) await board.add(ev); publicTab(); A.notice(info ? N.line(info.name, 80) + ' is listed. Anyone can find it in Public.' : 'The listing was removed.');
  }

  /* ---------- Visualization, only while online ---------- */
  function statusText() {
    var s = link.status(); if (s.full) return 'This web is full';
    if (!s.open) return navigator.onLine === false ? 'No connection' + (s.waiting ? ', ' + s.waiting + ' waiting to send' : '') : 'Connecting…';
    if (!s.synced) return 'Loading…';
    if (looking(room)) return link.people().length ? A.plural(link.people().length, 'person').replace('persons', 'people') + ' here' : 'Just looking';
    return (s.waiting ? s.waiting + ' waiting to send' : (link.people().length ? count(link.people().length + 1) + ' people' : '1 person') + ' online');
  }
  function everyone() { return (looking(room) ? [] : [{ by: link.id, name: saved.me.name + ' (you)', color: saved.me.color, song: spot }]).concat(link.people().sort(function (a, b) { return a.name.localeCompare(b.name); })); }
  var spot = '', want = '', warned = false;
  // Announces where this person is. Someone with an unfinished branch stays at the song it started from until they push,
  // and only songs already in the web are announced, so nobody learns about an unfinished path.
  function place() {
    var v = view(), from; v.draft = room.draft; from = C.branchStart(v);
    var id = from !== null ? from : v.songs[want] ? want : ''; if (id === spot) return false;
    spot = id; link.move(id); return true;
  }
  function loading() { return !!link && !link.status().synced; }
  function drawStatus() {
    document.querySelectorAll('.net-status').forEach(function (n) { n.textContent = statusText(); });
    if (link.status().saveFailed && !warned) { warned = true; A.notice('This browser can’t keep a copy of shared webs. They’ll load from relays instead.'); }
  }
  /* Who's here: a row of the first few, and a searchable list of everyone. Choosing someone goes to the song they're on.
     Rows are updated in place, so a tap still lands while other people come, go, and move. */
  var FEW = 6, crowd = null, soon = 0;
  function peopleSoon() { if (!soon) soon = setTimeout(function () { soon = 0; if (link) drawPeople(); }, 250); }
  function visit(by) {
    var p = everyone().find(function (x) { return x.by === by; }), s = p && view().songs[p.song]; if (!s) return;
    if (crowd) A.close();
    if (!vizRef.travel(s.id)) A.notice(s.title + ' isn’t drawn, because this web is too large to show whole.', 'Open in Explore', function () { A.explore(s.id); });
  }
  function fill(box, list, chip) {
    var v = view(), old = new Map(Array.from(box.children).map(function (n) { return [n.dataset.by, n]; }));
    list.forEach(function (p, i) {
      var n = old.get(p.by), s = v.songs[p.song], checked = sure.has(p.by); old.delete(p.by);
      if (!n) {
        n = el('button', { className: chip ? 'chip' : 'person', on: function () { visit(p.by); } }, dot(''), el('span', {}, el('b'), el('span')), chip ? null : el('span', { className: 'go', textContent: 'Go' }));
        n.dataset.by = p.by;
      }
      if (box.children[i] !== n) box.insertBefore(n, box.children[i] || null);
      var say = (s ? 'Go to ' : '') + p.name + (checked ? ', checked by you as ' + sure.get(p.by) : '') + (s ? ', on ' + s.title : ', looking around');
      n.disabled = !s; n.firstChild.style.background = color(p.color); if (n.getAttribute('aria-label') !== say) n.setAttribute('aria-label', say);
      n.children[1].firstChild.textContent = p.name + (checked ? ' ✓' : ''); n.children[1].lastChild.textContent = s ? s.title : 'Looking around';
    });
    old.forEach(function (n) { n.remove(); });
  }
  function drawPeople() {
    drawStatus(); var bar = document.getElementById('vizPeople'); if (!bar || !vizRef) return;
    var all = everyone(), more = document.getElementById('vizAll');
    fill(bar, all.slice(0, FEW), true); more.hidden = all.length <= FEW; more.textContent = 'All ' + count(all.length);
    if (crowd) crowd();
    tellViz();
  }
  function count(n) { return n > N.MAX_PEOPLE ? N.MAX_PEOPLE + '+' : n; }
  function peopleBox() {
    var f = A.field('Find a person or song', '', 80), list = el('div', { className: 'crowd' }), none = el('p', { role: 'status' }), draw = function () {
      if (!list.isConnected) { crowd = null; return; }
      var q = C.norm(f.input.value), v = view(), all = everyone(), hit = all.filter(function (p) { var s = v.songs[p.song]; return !q || C.norm(p.name + ' ' + (s ? s.title + ' ' + s.artist : '')).indexOf(q) >= 0; });
      fill(list, hit); none.textContent = q ? (hit.length ? hit.length + ' of ' + count(all.length) : 'Nobody matches.') : 'Choose someone to go to the song they’re on.';
    };
    f.node.className = 'find'; f.input.oninput = draw;
    A.open('People here', [f.node, none, list]); crowd = draw; draw();
  }
  function tellViz() {
    var tints = view().tints; if (!tints) { tints = view().tints = new Map(); view().paths.forEach(function (p) { for (var i = 1; i < p.songs.length; i++) { var k = JSON.stringify([p.songs[i - 1], p.songs[i]]); if (!tints.has(k)) tints.set(k, color(p.color)); } }); }
    vizRef.setLive(tints, everyone().map(function (p) { return { id: p.by, name: p.name, color: color(p.color), song: p.song }; }));
  }
  function drawViz(viz) {
    vizRef = viz; var top = document.getElementById('vizLive'); top.hidden = !link;
    if (!link) { top.replaceChildren(); viz.setLive(null, null); return; }
    if (!top.firstChild) top.append(el('div', { className: 'live-head' }, el('span', { className: 'dot live' }), el('b', { id: 'vizName' }), el('span', { className: 'muted net-status', role: 'status' }), el('button', { className: 'text', textContent: 'Invite', on: function () { inviteBox(room); } }), el('button', { className: 'text', textContent: 'Go offline', on: goOffline })), el('div', { className: 'here' }, el('div', { id: 'vizPeople', className: 'people', role: 'group', 'aria-label': 'People here' }), el('button', { id: 'vizAll', className: 'text', hidden: true, 'aria-haspopup': 'dialog', on: peopleBox })),
      looking(room) ? el('div', { className: 'guest' }, el('p', { textContent: 'Each star is a song. Each arrow points to the next song it brought to mind. Tap a star to explore.' }), el('button', { id: 'vizJoin', className: 'sec', textContent: 'Join Web', on: join })) : '');
    document.getElementById('vizName').textContent = room.name; place(); drawPeople();
  }
  // Extra rows under the 3D view: who added the chosen song, the unfinished path, and recent pushes.
  function vizPanel(s) {
    if (!link) return [];
    var v = view(), out = [], d = room.draft, from; v.draft = d; from = C.branchStart(v);
    if (s) { var by = new Map(); v.paths.forEach(function (p) { if (p.songs.indexOf(s.id) >= 0 && !by.has(p.by)) by.set(p.by, p); }); if (by.size) out.push(el('p', { className: 'muted' }, 'In paths from ', ...Array.from(by.values()).slice(0, 6).flatMap(function (p, i) { return [i ? ', ' : '', dot(color(p.color)), p.who]; }), by.size > 6 ? ', and others' : '')); }
    if (d.length && !(s && d.length === 1 && d[0].id === s.id)) out.push(el('div', { className: 'viz-draft' }, el('span', { className: 'song' }, el('b', { textContent: 'Your unfinished path' }), el('span', { className: 'seen' }, d.length > 6 ? '… → ' : null, ...d.slice(-6).flatMap(function (x, i) { return [i ? ' → ' : null, v.songs[x.id] ? A.songLink(v.songs[x.id]) : x.title]; })), from === null || looking(room) ? null : from ? el('span', { className: 'seen' }, 'Others see you at ', A.songLink(v.songs[from]), ' until you push or clear it.') : el('span', { className: 'seen', textContent: 'Others can’t see it.' })), room.add && !looking(room) ? el('button', { className: 'primary', textContent: 'Push', disabled: d.length < 2, on: A.push }) : null));
    if (!s && v.paths.length) out.push(el('p', { className: 'muted', textContent: 'Recent pushes' }), pathList(v.paths.slice(-4).reverse(), v), v.paths.length > 4 ? el('button', { className: 'text', textContent: 'See all ' + v.paths.length, on: function () { A.open('Pushes', [pathList(v.paths.slice(-300).reverse(), v, true), v.paths.length > 300 ? el('p', { textContent: 'Showing the latest 300.' }) : null]); } }) : null);
    return out.filter(Boolean);
  }
  function pathList(paths, v, inBox) {
    return el('ul', { className: 'items pushes' }, ...paths.map(function (p) {
      var again = p.again.filter(function (x) { return x.by === link.id; }), mine = p.by === link.id || again.length > 0, times = p.again.filter(function (x) { return !x.part; }).length + 1, first = v.songs[p.songs[0]].title, last = v.songs[p.songs[p.songs.length - 1]].title;
      return el('li', {}, el('button', { className: 'push-row', 'aria-label': 'Show the path ' + p.who + ' pushed, ' + first + ' to ' + last, on: function () { if (inBox) A.close(); vizRef.select(null); vizRef.reset(); play(p); } }, dot(color(p.color)), el('span', { className: 'song' }, el('b', { textContent: first + ' → ' + last }), el('span', { textContent: (p.by === link.id ? 'You' : p.who + (sure.has(p.by) ? ' ✓' : '')) + ', ' + A.plural(p.songs.length, 'song') + ', ' + (inBox ? A.stamp(p.createdAt) : ago(p.createdAt)) + (times > 1 ? ', pushed ' + times + ' times' : '') }))),
        mine ? el('button', { className: 'text danger', textContent: p.by === link.id ? 'Remove' : 'Remove mine', 'aria-label': 'Remove your path ' + first + ' to ' + last, on: function () { A.confirmBox('Remove this path?', 'It disappears for everyone, along with its push log entries. This can’t be undone.', 'Remove path', function () { link.remove((p.by === link.id ? [p.id] : []).concat(again.map(function (x) { return x.id; }))).then(function () { A.notice('Removed for everyone.'); }).catch(failed); }, A.close, A.close); } })
          : el('button', { className: 'text', textContent: 'Hide', 'aria-label': 'Hide ' + p.who + '’s path ' + first + ' to ' + last, on: function () { var r = room; if (inBox) A.close(); var all = [p.id].concat(p.again.map(function (x) { return x.id; })); r.hidden = r.hidden.concat(all); cache = null; A.commit(); A.notice('Hidden on this device.', 'Undo', function () { r.hidden = r.hidden.filter(function (x) { return all.indexOf(x) < 0; }); cache = null; A.commit(); }); } }));
    }));
  }
  function ago(t) { var m = Math.round((Date.now() - Date.parse(t)) / 60000); return !(m >= 1) ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : new Date(t).toLocaleDateString(); }

  ['online', 'pageshow', 'visibilitychange'].forEach(function (n) { (n === 'visibilitychange' ? document : window).addEventListener(n, function () { if (link && !document.hidden) { link.wake(); drawStatus(); } }); });
  window.addEventListener('offline', function () { if (link) drawStatus(); });

  window.Online = {
    listed: listed, publicTab: publicTab, openPublic: openPublic, closePublic: closePublic,
    init: function (app) { A = app; el = app.el; document.querySelectorAll('[data-online]').forEach(function (n) { n.hidden = !enabled; }); if (incoming) return setTimeout(openLink, 0);
      var id = ''; try { id = sessionStorage.getItem(KEY); } catch (e) { /* start offline */ } var r = enabled && id && saved.webs.find(function (x) { return x.id === id; }); if (r && looking(r)) N.ready().then(function () { return look(r); }).catch(failed); },
    on: on, view: view, save: save, snapshot: snapshot, push: push, websTab: websTab, drawViz: drawViz, vizPanel: vizPanel,
    draft: function () { return room.draft; }, setDraft: function (d) { room.draft = d; }, canAdd: function () { return !!room.add && !looking(room); }, looking: function () { return !!link && looking(room); }, loading: loading, short: function () { return 'Online'; },
    move: function (id) { if (!link) return; want = id; if (place() && vizRef && !document.getElementById('vizView').hidden) drawPeople(); }
  };
})();
