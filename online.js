/* Shared webs: the screens and saved settings around net.js. Always starts offline. */
(function () {
  'use strict';
  var C = window.Core, N = window.Net, SITE = window.SITE, cfg = SITE.online || {}, relays = cfg.relays || [];
  var KEY = 'orions-belt:online', names = Object.keys(cfg.people || {}), colors = names.map(function (n) { return cfg.people[n]; });
  var enabled = relays.length > 0 && colors.length > 0 && !!window.indexedDB && !!(window.crypto && crypto.subtle);
  var A = null, el = null, db = N.store(), saved = load(), room = null, link = null, turn = 0, cache = null, vizRef = null, incoming = '';

  // An invite link holds a key, so it leaves the address bar before anything else reads the address.
  function takeLink() {
    if (!/^#join=/.test(location.hash)) return;
    incoming = location.hash; history.replaceState(null, '', location.pathname + location.search);
    if (A) { A.unlink(); openInvite(); }
  }
  takeLink(); window.addEventListener('hashchange', takeLink);

  /* ---------- saved on this device ---------- */
  function load() {
    var s = null; try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* start fresh */ }
    s = s && typeof s === 'object' ? s : {};
    s.webs = (Array.isArray(s.webs) ? s.webs : []).filter(function (r) { return r && /^[0-9a-f]{64}$/.test(r.id) && /^[0-9a-f]{64}$/.test(r.read); });
    s.webs.forEach(function (r) { r.hidden = r.hidden || []; r.draft = r.draft || []; });
    return s;
  }
  function save() { if (!enabled || (!saved.me && !saved.webs.length)) return; try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { A.notice('This browser isn’t saving your shared webs. Keep their invite links.'); } }
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return; var now = load();
    // The web that's open here keeps its own unfinished path.
    if (room) now.webs = now.webs.filter(function (r) { return r.id !== room.id; }).concat(room);
    saved = now; if (A) A.refresh();
  });
  function color(i) { return colors[Math.abs(i | 0) % colors.length]; }
  function me() { return { key: saved.me.key, name: saved.me.name, color: saved.me.color }; }
  function on() { return !!link; }
  function view() { if (!cache) cache = C.roomWeb(link.messages(), room.name, room.hidden); return cache; }
  function dot(c) { var d = el('span', { className: 'dot' }); d.style.background = c; return d; }

  /* ---------- going online and offline ---------- */
  async function tune(r) {
    if (link) await stop(); var mine = ++turn;
    A.notice('Opening ' + r.name + '…');
    var l = await N.tune(r, me(), relays, db, {
      change: function (list) { if (mine === turn && link) changed(list); },
      people: function () { if (mine === turn && link) drawPeople(); },
      status: function () { if (mine === turn && link) drawStatus(); }
    });
    if (mine !== turn) { l.leave(); return false; }
    room = r; link = l; cache = null; spot = ''; A.done(); A.commit(); return true;
  }
  async function stop() { var l = link; turn++; link = room = cache = null; A.commit(); if (l) await l.leave(); }
  function goOffline() { var n = room.name; stop(); A.notice('You’re offline. ' + n + ' is kept in Webs.'); }
  function changed(list) {
    var before = new Set(C.graph(view()).edges.map(function (e) { return JSON.stringify(e); }));
    cache = null; A.refresh();
    var news = list.filter(function (x) { return x.live && x.msg.type === 'push' && x.msg.by !== link.id; }), ids = new Set(list.filter(function (x) { return x.live; }).map(function (x) { return x.msg.id; }));
    var paths = view().paths.filter(function (p) { return ids.has(p.id.split(':')[0]); });
    if (vizRef && !document.getElementById('vizView').hidden) paths.slice(0, 3).forEach(function (p) { play(p, before); });
    if (news.length) A.hint(news.length === 1 ? news[0].msg.name + ' pushed ' + A.plural(news[0].msg.paths.length, 'path') + '.' : A.plural(news.length, 'new push').replace('pushs', 'pushes') + ' from others.');
  }
  function play(p, before) {
    var fresh = []; if (before) for (var i = 1; i < p.songs.length; i++) { var e = [p.songs[i - 1], p.songs[i]]; if (!before.has(JSON.stringify(e))) fresh.push(e); }
    vizRef.play(p.songs, color(p.color), fresh);
  }
  async function push() {
    var v = view(), d = room.draft, r = room, back = snapshot(); if (d.length < 2 || !room.add) return;
    v.draft = d; var n = C.draftSteps(v).filter(Boolean).length, undo = function () { back(); A.commit(); };
    r.draft = []; A.commit();
    if (!n) return A.notice('Every step already exists, so nothing was saved.', 'Undo', undo);
    try {
      var l = link, sent = await l.push([d]), ids = sent.map(function (m) { return m.id + ':0'; });
      A.notice('Pushed to ' + r.name + '. ' + A.plural(n, 'new step') + '.' + (l.status().open ? '' : ' It will be sent when you’re connected.'), 'Undo', function () { if (link === l) l.remove(ids).catch(failed); undo(); });
    } catch (e) { undo(); failed(e); }
  }
  function failed(e) { A.notice(e && e.message || 'That didn’t work. Try again.'); }
  function snapshot() { if (!room) return function () {}; var r = room, s = JSON.stringify(r.draft); return function () { r.draft = JSON.parse(s); }; }

  /* ---------- names, colors, and backup codes ---------- */
  function person() {
    var f = A.field('Your name in shared webs', saved.me ? saved.me.name : '', 24), pick = saved.me ? saved.me.color : Math.floor(Math.random() * colors.length);
    var set = el('div', { className: 'swatches', role: 'radiogroup', 'aria-label': 'Your color' }, ...names.map(function (n, i) {
      var r = el('input', { type: 'radio', name: 'color', checked: i === pick, 'aria-label': n }); r.style.setProperty('--c', colors[i]); r.onchange = function () { pick = i; }; return r;
    }));
    return { node: el('div', { className: 'who' }, f.node, el('div', {}, el('span', { textContent: 'Your color' }), set)), input: f.input, use: function () {
      var n = N.line(f.input.value, 24); if (!n) return 'Enter a name.';
      saved.me = Object.assign({ key: N.newKey() }, saved.me, { name: n, color: pick }); save();
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); // Ask the browser not to clear this.
      if (link) link.introduce(me());
      return '';
    } };
  }
  function note(t) { return { node: el('p', { textContent: t }) }; }
  function editMe() { var p = person(); A.form('Your name and color', [p], 'Save', function () { var m = p.use(); if (m) return m; A.close(); A.commit(); }); }
  async function backup() {
    await N.ready(); var f = A.field('Restore from a backup code', '', 80), err = el('p', { className: 'err', role: 'alert' });
    var code = saved.me ? await N.backupCode(saved.me.key) : '';
    A.open('Backup code', [
      code ? el('p', { textContent: 'This code proves your pushes are yours, so you can still remove them from another device. Keep it private, like a password. It doesn’t include your webs or invite links.' }) : null,
      code ? el('input', { type: 'text', readOnly: true, value: code, 'aria-label': 'Your backup code' }) : null,
      code ? el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: 'Copy code', on: function () { A.copy(code); } })) : null,
      f.node, err, el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'Restore', on: async function () {
        var k = await N.readBackup(f.input.value); if (!k) { err.textContent = 'That isn’t a complete backup code.'; return; }
        if (link) await stop();
        saved.me = Object.assign({ name: '', color: 0 }, saved.me, { key: k }); save(); A.close(); A.commit(); if (!saved.me.name) editMe(); else A.notice('Backup code restored on this device.');
      } })),
      code ? el('p', { textContent: 'Restoring replaces the code on this device. Copy the current one first if you might need it.' }) : null
    ]);
  }

  /* ---------- starting, joining, inviting ---------- */
  var PRIVACY = 'While you’re online, people in this web see your name, your color, and the song you’re on. Relays pass on encrypted messages they can’t read, but the companies and people running them can see your IP address. Other people in the web can’t.';
  async function start() {
    await N.ready();
    var f = A.field('Name', '', 80), p = person(), own = A.webs().filter(function (w) { return w.paths.length; });
    var s = el('select', {}, el('option', { value: '', textContent: 'An empty web' }), ...own.map(function (w) { return el('option', { value: w.id, textContent: 'A copy of ' + w.name }); }));
    A.form('Start a shared web', [f, { node: el('label', {}, 'Begin with', s) }, p, note(PRIVACY)], 'Start and go online', function () {
      var base = own.find(function (w) { return w.id === s.value; }), name = N.line(f.input.value, 80) || (base ? base.name : ''); if (!name) return 'Enter a name for the web.';
      var paths = base ? base.paths.map(function (x) { return x.songs.map(function (id) { return base.songs[id]; }); }) : [];
      try { N.batches(paths); } catch (e) { return e.message; }
      var m = p.use(); if (m) return m;
      var r = Object.assign(N.newRoom(name), { hidden: [], draft: [] }); saved.webs.push(r); save(); A.close();
      tune(r).then(async function (ok) { if (!ok) return; if (paths.length) await link.push(paths); inviteBox(r); }).catch(failed);
    });
  }
  function joinBox() {
    var f = A.field('Invite link', '', 3000);
    A.form('Join a shared web', [f, note('Paste a link someone sent you. You’ll see what it is before going online.')], 'Continue', function () { if (!/#join=/.test(f.input.value)) return 'That isn’t an invite link.'; incoming = f.input.value.trim(); openInvite(); });
  }
  async function openInvite() {
    var text = incoming; incoming = ''; if (!text) return;
    if (!enabled) return A.notice('Shared webs aren’t available here.');
    var r; try { await N.ready(); r = N.readInvite(text); } catch (e) { return A.notice('The invite couldn’t be opened. Check your connection and open the link again.'); }
    if (!r) return A.notice('This invite link is incomplete. Ask for it again.');
    var have = saved.webs.find(function (x) { return x.id === r.id; }), p = person(), can = !!(r.add || (have && have.add));
    var isNew = !saved.me || !saved.me.name, steps = isNew ? [
      { node: el('div', { className: 'intro' }, el('h3', { textContent: 'You’ve been invited to a shared web' }), el('p', { textContent: document.title.replace(/'/g, '’') + ' maps how songs lead to other songs. In a shared web, a group builds one map together. ' + (can ? 'You can explore this one and push paths to it.' : 'This link lets you explore it, but not push to it.') })) },
      { node: el('div', { className: 'intro' }, el('h3', { textContent: 'Create your identity' }), el('p', { textContent: 'Choose a name and color. There’s no account, email, or password.' })) }, p,
      { node: el('div', { className: 'intro' }, el('h3', { textContent: 'Privacy and security' }), el('p', { textContent: 'People in this web see your name, color, current song, and the paths you push. They can’t see your IP address. Messages are encrypted, but whoever runs the relays that carry them can see your IP address.' }),
        el('p', { textContent: 'Your identity is a secret key kept only in this browser. To keep it if you change devices, save your backup code from the Webs tab.' }),
        el('p', { textContent: 'Nothing connects until you select the button below.' })) }
    ] : null;
    A.form(have ? have.name : r.name, steps || [note(can ? 'This is a shared web. You can explore it and push paths to it.' : 'This is a shared web. This link lets you explore it, but not push to it.'), p, note(PRIVACY)], isNew ? 'Create identity and go online' : 'Go online', function () {
      var m = p.use(); if (m) return m;
      if (have) { if (r.add) have.add = r.add; have.read = r.read; } else { have = Object.assign(r, { hidden: [], draft: [] }); saved.webs.push(have); }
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
    A.open('Invite to ' + r.name, [row('View link', 'People can explore the web and be seen in it.', false), r.add ? row('Adding link', 'People can also push paths.', true) : null,
      el('p', { textContent: 'Anyone who gets a link can use it or pass it on, and links can’t be taken back. To shut someone out, start a new shared web.' + (r.add ? '' : ' You have a view link, so that’s the one you can share.') })]);
  }
  function manage(r) {
    A.open(r.name, [el('p', { textContent: r.add ? 'You can push to this web.' : 'You joined with a view link. Open an adding link to push.' }), el('div', { className: 'btns' },
      el('button', { className: 'sec', textContent: 'Invite', on: async function () { await N.ready(); inviteBox(r); } }),
      r.hidden.length ? el('button', { className: 'sec', textContent: 'Show ' + A.plural(r.hidden.length, 'hidden path'), on: function () { r.hidden = []; cache = null; A.commit(); A.close(); } }) : null,
      el('button', { className: 'sec danger', textContent: 'Leave web', on: function () {
        A.confirmBox('Leave ' + r.name + '?', 'This removes the web and its keys from this device. What you pushed stays for everyone else. You’ll need an invite link to come back.', 'Leave web', function () {
          if (room === r) stop(); saved.webs = saved.webs.filter(function (x) { return x.id !== r.id; }); if (!saved.webs.length) save(); db.clear(r.id).catch(function () {});
          try { localStorage.setItem(KEY, JSON.stringify(saved)); } catch (e) { /* reported by save */ }
        }, function () { manage(r); }, A.close);
      } }))]);
  }

  /* ---------- Webs tab ---------- */
  function websTab() {
    if (!enabled) return [];
    var kids = [], others = saved.webs.filter(function (r) { return r !== room; });
    if (link) kids.push(el('div', { className: 'tuned' }, el('p', {}, el('span', { className: 'dot live' }), el('b', { textContent: room.name }), el('span', { className: 'muted net-status', textContent: statusText() })),
      el('p', { className: 'muted', textContent: 'Explore and Visualization show this shared web, and Push saves only here. Your own webs haven’t changed and come back when you go offline.' }),
      el('div', { className: 'btns' }, el('button', { id: 'o-invite', className: 'primary', textContent: 'Invite', on: function () { inviteBox(room); } }), el('button', { id: 'o-off', className: 'sec', textContent: 'Go offline', on: goOffline }), el('button', { id: 'o-man', className: 'text', textContent: 'Manage', on: function () { manage(room); } }))));
    kids.push(el('h3', { textContent: 'Shared webs' }),
      el('p', { className: 'muted', textContent: 'A shared web works like a group chat, with paths as the messages.' + (link ? '' : ' You’re offline until you choose to go online.') }),
      el('div', { className: 'btns' }, el('button', { id: 'o-new', className: 'sec', textContent: 'Start a shared web', on: function () { start().catch(failed); } }), el('button', { id: 'o-join', className: 'sec', textContent: 'Join with a link', on: joinBox })));
    if (others.length) kids.push(el('ul', { className: 'items' }, ...others.map(function (r) {
      return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: r.name }), el('span', { textContent: r.add ? 'You can push' : 'View only' })),
        el('button', { id: 't-' + r.id, className: 'text', textContent: 'Go online', 'aria-label': 'Go online in ' + r.name, on: function () { if (!saved.me || !saved.me.name) { var p = person(); return A.form('Your name and color', [p, note(PRIVACY)], 'Go online', function () { var m = p.use(); if (m) return m; A.close(); tune(r).catch(failed); }); } tune(r).catch(failed); } }),
        el('button', { id: 'n-' + r.id, className: 'text', textContent: 'Manage', 'aria-label': 'Manage ' + r.name, on: function () { manage(r); } }));
    })));
    kids.push(el('div', { className: 'btns me' }, saved.me ? el('span', {}, dot(color(saved.me.color)), saved.me.name) : null, saved.me ? el('button', { id: 'o-me', className: 'text', textContent: 'Change', 'aria-label': 'Change your name and color', on: function () { N.ready().then(editMe); } }) : null, el('button', { id: 'o-code', className: 'text', textContent: 'Backup code', on: function () { backup().catch(failed); } })));
    return kids;
  }

  /* ---------- Visualization, only while online ---------- */
  function statusText() {
    var s = link.status(); if (s.full) return 'This web is full';
    if (!s.open) return navigator.onLine === false ? 'No connection' + (s.waiting ? ', ' + s.waiting + ' waiting to send' : '') : 'Connecting…';
    if (!s.synced) return 'Loading…';
    return (s.waiting ? s.waiting + ' waiting to send' : A.plural(link.people().length + 1, 'person').replace('persons', 'people') + ' online');
  }
  function everyone() { return [{ by: link.id, name: saved.me.name + ' (you)', color: saved.me.color, song: spot }].concat(link.people().sort(function (a, b) { return a.name.localeCompare(b.name); })); }
  var spot = '', warned = false;
  function drawStatus() {
    document.querySelectorAll('.net-status').forEach(function (n) { n.textContent = statusText(); });
    if (link.status().saveFailed && !warned) { warned = true; A.notice('This browser can’t keep a copy of shared webs. They’ll load from relays instead.'); }
  }
  function drawPeople() {
    drawStatus(); var bar = document.getElementById('vizPeople'); if (!bar || !vizRef) return;
    var v = view(), had = bar.contains(document.activeElement) ? document.activeElement.dataset.by : '', left = bar.scrollLeft;
    bar.replaceChildren(...everyone().map(function (p) {
      var s = v.songs[p.song], b = el('button', { className: 'chip', disabled: !s, 'aria-label': p.name + (s ? ', on ' + s.title : ', looking around'), on: function () { vizRef.select(s.id); } }, dot(color(p.color)), el('span', {}, el('b', { textContent: p.name }), el('span', { textContent: s ? s.title : 'Looking around' })));
      b.dataset.by = p.by; return b;
    }));
    bar.scrollLeft = left; if (had) { var f = bar.querySelector('[data-by="' + had + '"]'); if (f) f.focus({ preventScroll: true }); }
    tellViz();
  }
  function tellViz() {
    var tints = new Map(); view().paths.forEach(function (p) { for (var i = 1; i < p.songs.length; i++) { var k = JSON.stringify([p.songs[i - 1], p.songs[i]]); if (!tints.has(k)) tints.set(k, color(p.color)); } });
    vizRef.setLive(tints, everyone().map(function (p) { return { id: p.by, name: p.name, color: color(p.color), song: p.song }; }));
  }
  function drawViz(viz) {
    vizRef = viz; var top = document.getElementById('vizLive'); top.hidden = !link;
    if (!link) { top.replaceChildren(); viz.setLive(null, null); return; }
    if (!top.firstChild) top.append(el('div', { className: 'live-head' }, el('span', { className: 'dot live' }), el('b', { id: 'vizName' }), el('span', { className: 'muted net-status', role: 'status' }), el('button', { className: 'text', textContent: 'Invite', on: function () { inviteBox(room); } }), el('button', { className: 'text', textContent: 'Go offline', on: goOffline })), el('div', { id: 'vizPeople', className: 'people', role: 'group', 'aria-label': 'People here' }));
    document.getElementById('vizName').textContent = room.name; drawPeople();
  }
  // Extra rows under the 3D view: who added the chosen song, the unfinished path, and recent pushes.
  function vizPanel(s) {
    if (!link) return [];
    var v = view(), out = [], d = room.draft;
    if (s) { var by = new Map(); v.paths.forEach(function (p) { if (p.songs.indexOf(s.id) >= 0 && !by.has(p.by)) by.set(p.by, p); }); if (by.size) out.push(el('p', { className: 'muted' }, 'In paths from ', ...Array.from(by.values()).slice(0, 6).flatMap(function (p, i) { return [i ? ', ' : '', dot(color(p.color)), p.who]; }), by.size > 6 ? ', and others' : '')); }
    if (d.length) out.push(el('div', { className: 'viz-draft' }, el('span', { className: 'song' }, el('b', { textContent: 'Your unfinished path' }), el('span', { textContent: d.map(function (x) { return x.title; }).join(' → ') })), room.add ? el('button', { className: 'primary', textContent: 'Push', disabled: d.length < 2, on: A.push }) : null));
    if (!s && v.paths.length) out.push(el('p', { className: 'muted', textContent: 'Recent pushes' }), pathList(v.paths.slice(-4).reverse(), v), v.paths.length > 4 ? el('button', { className: 'text', textContent: 'See all ' + v.paths.length, on: function () { A.open('Pushes', [pathList(v.paths.slice(-300).reverse(), v, true), v.paths.length > 300 ? el('p', { textContent: 'Showing the latest 300.' }) : null]); } }) : null);
    return out.filter(Boolean);
  }
  function pathList(paths, v, inBox) {
    return el('ul', { className: 'items pushes' }, ...paths.map(function (p) {
      var mine = p.by === link.id, first = v.songs[p.songs[0]].title, last = v.songs[p.songs[p.songs.length - 1]].title;
      return el('li', {}, el('button', { className: 'push-row', 'aria-label': 'Show the path ' + p.who + ' pushed, ' + first + ' to ' + last, on: function () { if (inBox) A.close(); vizRef.select(null); vizRef.reset(); play(p); } }, dot(color(p.color)), el('span', { className: 'song' }, el('b', { textContent: first + ' → ' + last }), el('span', { textContent: (mine ? 'You' : p.who) + ', ' + A.plural(p.songs.length, 'song') + ', ' + (inBox ? A.stamp(p.createdAt) : ago(p.createdAt)) }))),
        mine ? el('button', { className: 'text danger', textContent: 'Remove', 'aria-label': 'Remove your path ' + first + ' to ' + last, on: function () { if (inBox) A.close(); link.remove([p.id]).then(function () { A.notice('Removed for everyone.'); }).catch(failed); } })
          : el('button', { className: 'text', textContent: 'Hide', 'aria-label': 'Hide ' + p.who + '’s path ' + first + ' to ' + last, on: function () { var r = room; if (inBox) A.close(); r.hidden.push(p.id); cache = null; A.commit(); A.notice('Hidden on this device.', 'Undo', function () { r.hidden = r.hidden.filter(function (x) { return x !== p.id; }); cache = null; A.commit(); }); } }));
    }));
  }
  function ago(t) { var m = Math.round((Date.now() - Date.parse(t)) / 60000); return !(m >= 1) ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' hr ago' : new Date(t).toLocaleDateString(); }

  ['online', 'pageshow', 'visibilitychange'].forEach(function (n) { (n === 'visibilitychange' ? document : window).addEventListener(n, function () { if (link && !document.hidden) { link.wake(); drawStatus(); } }); });
  window.addEventListener('offline', function () { if (link) drawStatus(); });

  window.Online = {
    init: function (app) { A = app; el = app.el; document.querySelectorAll('[data-online]').forEach(function (n) { n.hidden = !enabled; }); if (incoming) setTimeout(openInvite, 0); },
    on: on, view: view, save: save, snapshot: snapshot, push: push, websTab: websTab, drawViz: drawViz, vizPanel: vizPanel,
    draft: function () { return room.draft; }, setDraft: function (d) { room.draft = d; }, canAdd: function () { return !!room.add; }, short: function () { return 'Online'; },
    // Only songs already in the web are announced, so an unfinished path stays private.
    move: function (id) { if (!link) return; id = view().songs[id] ? id : ''; if (id === spot) return; spot = id; link.move(id); if (vizRef && !document.getElementById('vizView').hidden) drawPeople(); }
  };
})();
