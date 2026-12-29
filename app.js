(function () {
  'use strict';
  var SITE = window.SITE, C = window.Core, $ = function (id) { return document.getElementById(id); };
  // These keys keep the site's earlier names so webs already saved in a browser still load.
  var KEY = 'hypnosphere:v1', OLD = 'songpath:v1', saveFailed = false, opening = false, viewCache = null, net = window.Online, state = load();

  /* ---------- storage: this browser only ---------- */
  function valid(s) { return s && Array.isArray(s.webs) && s.webs.length && s.webs.every(function (w) { return w.id && w.songs && Array.isArray(w.paths) && Array.isArray(w.draft); }); }
  function fresh(empty) { var w = empty || !hasStarter() ? C.newWeb('My web') : C.starterWeb(SITE.songs); return { webs: [w], current: w.id, on: [w.id], draft: [], started: true }; }
  // Versions before the Webs tab had one open web, with the unfinished path stored inside it.
  function upgrade(s) {
    if (!Array.isArray(s.on)) {
      var w = s.webs.find(function (x) { return x.id === s.current; }) || s.webs[0];
      s.current = w.id; s.on = [w.id]; s.draft = w.draft.map(function (x) { return Object.assign({}, x, { id: C.songKey(x) }); }); w.draft = [];
    }
    if (!Array.isArray(s.draft)) s.draft = [];
    // Someone who opened an earlier version but never used it gets the starter web too.
    var only = s.webs[0];
    if (!s.started && s.webs.length === 1 && only.name === 'My web' && !Object.keys(only.songs).length && !s.draft.length) return fresh();
    s.started = true; s.webs.forEach(C.dateSongs);
    return s;
  }
  function load() {
    var raw = null;
    try { raw = localStorage.getItem(KEY) || localStorage.getItem(OLD); var s = JSON.parse(raw); if (s && s.big) { openBig(); return fresh(true); } if (valid(s)) return upgrade(s); } catch (e) { /* fall through */ }
    // Never overwrite data we couldn't read without keeping a copy.
    if (raw) try { localStorage.setItem(KEY + ':unreadable', raw); } catch (e) { /* storage unavailable */ }
    return fresh();
  }
  function save() {
    if (opening) return; // Never save over webs that haven't been read yet.
    var text = JSON.stringify(state);
    try { localStorage.setItem(KEY, text); saveFailed = false; unsaved = null; }
    catch (e) { saveBig(text); }
  }
  // Browsers cap that storage at about 5 MB. Larger collections go to IndexedDB, with a small marker left in the usual place.
  var unsaved = null, writing = false;
  function bigStore(mode, fn) {
    return new Promise(function (ok, no) {
      var r = indexedDB.open('orions-belt-webs', 1); r.onupgradeneeded = function () { r.result.createObjectStore('all'); }; r.onerror = function () { no(r.error); };
      r.onsuccess = function () { var d = r.result, t = d.transaction('all', mode), q = fn(t.objectStore('all')); t.oncomplete = function () { d.close(); ok(q.result); }; t.onerror = t.onabort = function () { d.close(); no(t.error); }; };
    });
  }
  async function saveBig(text) {
    unsaved = text; if (writing) return; writing = true;
    try { while (unsaved) { var t = unsaved; await bigStore('readwrite', function (s) { return s.put(t, 'webs'); }); if (unsaved === t) { localStorage.setItem(KEY, JSON.stringify({ big: Date.now() })); unsaved = null; saveFailed = false; } } }
    catch (e) { if (!saveFailed) { saveFailed = true; notice('This browser isn’t saving your webs. Export to keep them.'); } }
    writing = false;
  }
  function openBig() {
    opening = true;
    bigStore('readonly', function (s) { return s.get('webs'); }).then(function (text) { var s = JSON.parse(text); if (!valid(s)) throw new Error(); state = upgrade(s); opening = false; viewCache = null; render(); })
      .catch(function () { notice('Your saved webs couldn’t be opened. Reload the page before making changes, because changes won’t be saved.'); });
  }
  // Checked webs feed Explore. New paths are saved to just one of them.
  function checked() { return state.webs.filter(function (w) { return state.on.indexOf(w.id) >= 0; }); }
  function target() { var c = checked(); return c.find(function (w) { return w.id === state.current; }) || c[0] || null; }
  // What Explore and Visualization show: the checked webs, or the shared web while online.
  function sources() { return net.on() ? [net.view()] : checked(); }
  function web() { if (!viewCache) viewCache = net.on() ? net.view() : C.union(checked()); viewCache.draft = draft(); return viewCache; }
  function draft() { return net.on() ? net.draft() : state.draft; }
  function setDraft(d) { if (net.on()) net.setDraft(d); else state.draft = d; }

  /* ---------- helpers ---------- */
  function el(tag, props) {
    var n = document.createElement(tag), kids = [].slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'on') n.addEventListener('click', props.on);
      else if (k in n && k !== 'role') n[k] = props[k]; else n.setAttribute(k, props[k]);
    });
    kids.forEach(function (c) { if (c != null && c !== false) n.append(c); });
    return n;
  }
  function songEl(s, noAlbum) { return el('span', { className: 'song' }, el('b', { textContent: s.title }), el('span', { textContent: s.artist + (s.album && !noAlbum ? ' · ' + s.album : '') })); }
  // Dates use the visitor's own language and time zone.
  function stamp(t) { var d = new Date(t || NaN); return isNaN(d) ? '' : d.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }); }
  function dated(s) { var x = web().songs[s.id], t = x && stamp(x.addedAt); return t ? el('time', { dateTime: x.addedAt, className: 'when', textContent: 'First pushed ' + t }) : null; }
  function withDate(s) {
    var n = songEl(s), t = dated(s), w = web(), c = (w.counts = w.counts || C.logCounts(w)).get(s.id);
    if (t) n.append(t); if (c) n.append(el('span', { className: 'when', textContent: 'Logged pushes: ' + c }));
    return n;
  }
  /* Every pushed song on the site leads to its star in Visualization: a star button beside it, or its title as a link.
     This only moves the map. The path in Explore stays as it is. "w" is the web it was listed in, when that may not be checked. */
  function starBtn(s, w) {
    return (w || web()).songs[s.id] || C.findSong(w || web(), s) ? el('button', { type: 'button', className: 'star', title: 'Show in Visualization', 'aria-label': 'Show ' + s.title + ' in Visualization', innerHTML: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 2c.8 6.2 3.8 9.2 10 10-6.2.8-9.2 3.8-10 10-.8-6.2-3.8-9.2-10-10 6.2-.8 9.2-3.8 10-10z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>', on: function () { showStar(s, w); } }) : null;
  }
  function songLink(s, w) { return el('button', { type: 'button', className: 'to-star', textContent: s.title, 'aria-label': 'Show ' + s.title + ' in Visualization', on: function () { showStar(s, w); } }); }
  function showStar(s, w) {
    var x = C.findSong(web(), s), added = false;
    if (!x && net.on()) return notice('That song isn’t in this shared web. Go offline to see it.');
    if (!x && w && state.webs.indexOf(w) >= 0 && state.on.indexOf(w.id) < 0) { state.on.push(w.id); commit(); added = true; x = C.findSong(web(), s); }
    if (!x) return notice('That song isn’t in the webs you’re viewing.');
    if (dlg.open) dlg.close(); show('viz', true);
    if (!viz.travel(x.id)) notice(x.title + ' isn’t drawn, because this web is too large to show whole.');
    else if (added) notice(w.name + ' is now checked, so its songs show here.');
  }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  var noticeTimer;
  function notice(text, action, fn) {
    var n = $('notice'), host = $('dlg').open ? $('dlg') : document.body;
    host.append(n); n.replaceChildren(el('span', { textContent: text })); n.hidden = false;
    if (action) n.append(el('button', { textContent: action, on: function () { n.hidden = true; fn(); } }));
    clearTimeout(noticeTimer); noticeTimer = setTimeout(function () { n.hidden = true; }, action ? 9000 : 5000);
  }
  function snapshot() { var s = JSON.stringify(state), back = net.snapshot(); return function () { state = JSON.parse(s); back(); commit(); }; }
  function commit() { viewCache = null; save(); net.save(); render(); }
  // Someone else changed the shared web: redraw without losing this person's place.
  function refresh() { viewCache = null; var top = $('branchScroll').scrollTop; render(); $('branchScroll').scrollTop = top; }

  /* ---------- two windows ---------- */
  function render() {
    if (!$('websView').hidden) renderWebs();
    if (!$('vizView').hidden) renderViz();
    if (!$('publicView').hidden) net.publicTab();
    var w = web(), live = net.on(), on = sources(), to = live ? net.canAdd() && on[0] : target(), d = w.draft, isNew = C.draftSteps(w), pin = d[d.length - 1];
    $('webName').textContent = on.length === 1 ? on[0].name : on.length ? on.length + ' webs' : 'No webs checked';
    $('webCount').textContent = live ? net.short() : plural(Object.keys(w.songs).length, 'song');
    document.body.classList.toggle('online', live);
    $('pathEmpty').hidden = d.length > 0;
    $('clearBtn').disabled = !d.length; $('exportBtn').disabled = !w.paths.length;
    $('pathList').replaceChildren.apply($('pathList'), d.map(function (s, i) {
      var last = i === d.length - 1, side = el('span', {});
      if (isNew[i]) side.append(el('span', { className: 'tag', textContent: 'New step' }));
      var star = starBtn(s); if (star) side.append(star);
      if (last) side.append(el('button', { className: 'text', textContent: 'Remove', 'aria-label': 'Remove ' + s.title, on: function () { w.draft.pop(); commit(); } }));
      return el('li', {}, songEl(s, true), side);
    }));
    $('pathScroll').scrollTop = 1e7;
    var n = isNew.filter(Boolean).length, found = C.logMarks(w).filter(Boolean).length;
    var guest = net.looking(); $('pushBtn').textContent = guest ? 'Join Web' : 'Push'; $('pushBtn').disabled = !guest && (d.length < 2 || !to);
    $('pushHint').textContent = !guest && d.length < 2 ? (d.length ? 'Add one more song to push.' : '') : !to ? (live ? (net.looking() ? 'You’re only looking. Join the web to take part.' : 'You joined with a view link, so you can explore but not push.') : 'Check a web in Webs to save this path.') : n ? plural(n, 'new step') + (live || on.length > 1 ? ', saves to ' + to.name : '') : found ? 'No new steps. Push will log ' + plural(found, 'song') + '.' : on.length > 1 ? 'Already in these webs. Nothing to save.' : 'Already in this web. Nothing to save.';

    $('pinned').hidden = !pin;
    if (pin) $('pinned').replaceChildren(...[withDate(pin), lyricsBtn(pin), starBtn(pin)].filter(Boolean));
    var rows, list = $('branchList'), empty = $('branchEmpty'), label = $('branchLabel');
    empty.replaceChildren(); label.textContent = '';
    if (pin) {
      rows = C.branches(w, pin.id);
      if (rows.length) label.textContent = 'Leads to ' + plural(rows.length, 'song');
      else empty.append('Nothing follows this song yet. Search to choose what comes next.');
    } else {
      rows = Object.keys(w.songs).map(function (k) { return { song: w.songs[k], paths: [] }; }).sort(function (a, b) { return byTitle(a.song.title, b.song.title); });
      if (rows.length) label.textContent = on.length > 1 ? 'All songs in ' + on.length + ' webs' : 'All songs in this web';
      else if (!on.length) empty.append(el('p', { textContent: 'No webs are checked, so there’s nothing to explore.' }), el('button', { className: 'text', textContent: 'Choose webs', on: function () { show('webs'); } }));
      else empty.append(el('p', { textContent: (on.length > 1 ? 'These webs are empty.' : 'This web is empty.') + ' Search for a song, add the next one, then push the path.' }), hasStarter() && !live ? el('button', { className: 'text', textContent: 'Open the starter web', on: starter }) : '');
    }
    // Long lists are shown a part at a time.
    var place = (pin ? pin.id : '') + (live ? on[0].name : state.on.join()); if (place !== listed) { listed = place; rowsShown = PART; }
    var rest = rows.length - rowsShown; rows = rows.slice(0, rowsShown);
    list.replaceChildren.apply(list, rows.map(function (r) {
      return el('li', {}, el('button', { className: 'row', on: function () { choose(r.song); } }, songEl(r.song), r.paths.length ? el('span', { className: 'via', textContent: r.paths.length > 2 ? r.paths.length + ' paths' : r.paths.join(', '), title: r.paths.join(', ') }) : null), lyricsBtn(r.song), starBtn(r.song));
    }));
    if (rest > 0) list.append(el('li', {}, el('button', { className: 'row more', textContent: 'Show more, ' + rest.toLocaleString() + ' left', on: function () { rowsShown += PART; refresh(); } })));
    $('branchScroll').scrollTop = 0;
    if (live && !$('app').hidden) net.move(pin ? pin.id : '');
  }
  var PART = 200, rowsShown = PART, listed = '', byTitle = new Intl.Collator().compare;
  function choose(s, how) {
    if (!C.append(web(), s, how || 'clicked')) notice('That song is already the last step.');
    closeSearch(true); commit();
  }
  $('clearBtn').onclick = function () { var undo = snapshot(); setDraft([]); commit(); notice('Path cleared.', 'Undo', undo); };
  $('pushBtn').onclick = push;
  function push() {
    if (net.on()) return net.push();
    var to = target(); if (!to) return;
    var undo = snapshot(), r = C.pushTo(web(), to);
    if (r.status === 'short') return;
    state.draft = [];
    commit();
    if (r.status === 'redundant') notice('Every step already exists, so nothing was saved.', 'Undo', undo);
    else if (r.status === 'logged') notice('No new steps, so no path was added. ' + plural(r.logged, 'song') + ' logged in ' + to.name + '.', 'Undo', undo);
    else { notice(r.path.name + ' saved to ' + to.name + '. ' + plural(r.stepsAdded, 'new step') + ', ' + plural(r.songsAdded, 'new song') + '.' + (r.logged ? ' ' + plural(r.logged, 'song') + ' logged.' : ''), 'Undo', undo); if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {}); }
  }

  /* ---------- MusicBrainz: at most one request a second ---------- */
  var nextSlot = 0, cache = new Map();
  function wait(ms, sig) { return new Promise(function (ok, no) { var t = setTimeout(ok, ms); sig.addEventListener('abort', function () { clearTimeout(t); no(new DOMException('', 'AbortError')); }); }); }
  async function mb(query, sig) {
    for (var i = 0; i < 6; i++) {
      while (Date.now() < nextSlot) await wait(nextSlot - Date.now(), sig);
      nextSlot = Date.now() + 1100;
      var r = await fetch('https://musicbrainz.org/ws/2/recording?fmt=json&limit=100&query=' + encodeURIComponent(query), { signal: sig });
      if (r.ok) return r.json();
      if (r.status !== 503 && r.status !== 429) break;
      nextSlot = Date.now() + 1300;
    }
    throw new Error('busy');
  }
  async function online(q, sig) {
    var k = C.norm(q);
    if (cache.has(k)) return cache.get(k);
    var d = await mb(C.mbQuery(q, false), sig);
    if (!d.recordings || !d.recordings.length) d = await mb(C.mbQuery(q, true), sig);
    var out = C.rankResults(d, q);
    cache.set(k, out); if (cache.size > 60) cache.delete(cache.keys().next().value);
    return out;
  }

  /* ---------- LRCLIB: a short lyric preview, requested only when someone asks for it ---------- */
  var LINES = SITE.lyricLines === undefined ? 4 : SITE.lyricLines, lyricCache = new Map(), lyricWait = 0;
  async function lrclib(title, artist) {
    if (Date.now() < lyricWait) throw new Error('busy');
    var id = (document.title + ' (' + location.origin + location.pathname + ')').replace(/[^\x20-\x7e]/g, '');
    var r = await fetch('https://lrclib.net/api/search?' + new URLSearchParams({ track_name: title, artist_name: artist }), { headers: { 'Lrclib-Client': id }, signal: AbortSignal.timeout(15000) });
    // LRCLIB says how long to wait when it's busy. The extra time spreads out retries.
    if (r.status === 429 || r.status === 503) lyricWait = Date.now() + (Number(r.headers.get('Retry-After')) || 5) * 1000 * (1 + Math.random() * 0.3);
    if (!r.ok) throw new Error('busy');
    return r.json();
  }
  async function findLyrics(s) {
    var k = C.songKey(s);
    if (lyricCache.has(k)) return lyricCache.get(k);
    var title = C.cleanTitle(s.title), names = C.artists(s.artist), hit = C.pickLyrics(await lrclib(title, s.artist), s, LINES);
    if (!hit && names.length > 1) hit = C.pickLyrics(await lrclib(title, names[0]), s, LINES);
    lyricCache.set(k, hit);
    return hit;
  }
  function lyrics(s) {
    var out = el('div', { className: 'lyric', 'aria-live': 'polite' });
    var say = function (t) { out.replaceChildren(el('p', { textContent: t })); };
    var go = function () {
      say('Looking for lyrics…');
      findLyrics(s).then(function (r) {
        if (!r) return say('LRCLIB has no lyrics for this song.');
        if (r.instrumental) return say('LRCLIB lists this song as instrumental.');
        out.replaceChildren(el('blockquote', {}, ...r.lines.map(function (l) { return el('p', { textContent: l, dir: 'auto' }); })),
          el('p', {}, r.more ? 'Preview from LRCLIB. ' : 'From LRCLIB. ', el('a', { href: 'https://lrclib.net/search/' + encodeURIComponent(C.cleanTitle(s.title) + ' ' + s.artist), target: '_blank', rel: 'noopener', textContent: r.more ? 'See the full lyrics' : 'View on LRCLIB' })));
      }).catch(function () {
        say(navigator.onLine === false ? 'You’re offline. Lyrics need a connection.' : 'LRCLIB isn’t responding right now.');
        out.append(el('button', { className: 'sec', textContent: 'Try again', on: go }));
      });
    };
    var star = starBtn(s); open(s.title, [el('div', { className: 'with-star' }, el('p', { textContent: s.artist }), star), out]); go();
  }
  function lyricsBtn(s, cls) { return LINES ? el('button', { className: cls || 'text', textContent: 'Lyrics', 'aria-label': 'Lyrics for ' + s.title, on: function () { lyrics(s); } }) : null; }

  /* ---------- search ---------- */
  var q = $('q'), box = $('results'), ctl = null, timer, active = -1;
  function closeSearch(clear) {
    clearTimeout(timer); if (ctl) ctl.abort();
    if (clear) q.value = '';
    box.hidden = true; q.setAttribute('aria-expanded', 'false'); q.removeAttribute('aria-activedescendant'); active = -1;
    document.body.classList.remove('searching'); if (clear) q.blur();
  }
  function opts() { return [].slice.call(box.querySelectorAll('.opt')); }
  function draw(local, remote, msg, retry) {
    active = -1; q.removeAttribute('aria-activedescendant'); box.replaceChildren();
    var add = function (s) { box.append(el('div', { className: 'opt-row', role: 'presentation' }, el('button', { className: 'opt', role: 'option', type: 'button', tabIndex: -1, 'aria-selected': 'false', on: function () { choose(s, 'searched'); } }, songEl(s)), starBtn(s))); };
    if (local.length) { box.append(el('p', { className: 'label', textContent: net.on() ? 'In this shared web' : 'In your webs' })); local.forEach(add); }
    box.append(el('p', { className: 'label', textContent: 'MusicBrainz' }));
    remote.forEach(add);
    if (msg) box.append(el('p', { className: 'state', textContent: msg }));
    if (retry) box.append(el('button', { className: 'opt manual', type: 'button', textContent: 'Try again', on: function () { q.focus(); search(); } }));
    box.append(el('button', { className: 'opt manual', role: 'option', type: 'button', tabIndex: -1, 'aria-selected': 'false', textContent: 'Enter song details yourself', on: function () { manual(q.value.trim()); } }));
    opts().forEach(function (o, i) { o.id = 'opt' + i; });
    box.hidden = false; q.setAttribute('aria-expanded', 'true');
  }
  function search() {
    clearTimeout(timer); if (ctl) ctl.abort();
    var text = q.value.trim(), w = web();
    if (!text) { box.hidden = true; q.setAttribute('aria-expanded', 'false'); return; }
    document.body.classList.add('searching');
    var local = C.localSearch(w, text), c = ctl = new AbortController();
    if (text.length < 3) return draw(local, [], 'Keep typing to search online.');
    draw(local, [], 'Searching…');
    timer = setTimeout(function () {
      online(text, c.signal).then(function (found) {
        if (c.signal.aborted) return;
        var have = new Set(local.map(C.songKey));
        found = found.filter(function (s) { return !have.has(C.songKey(s)); });
        draw(local, found, found.length ? '' : 'No other matches. Try adding the artist.');
      }).catch(function (e) {
        if (c.signal.aborted || e.name === 'AbortError') return;
        draw(local, [], navigator.onLine === false ? 'You’re offline. Songs in your webs still work.' : 'MusicBrainz isn’t responding right now.', true);
      });
    }, 550);
  }
  $('searchBack').onclick = function () { closeSearch(true); };
  q.addEventListener('input', search);
  q.addEventListener('focus', function () { if (q.value.trim() && box.hidden) search(); });
  q.addEventListener('keydown', function (e) {
    var o = opts();
    if (e.key === 'Escape') { e.preventDefault(); closeSearch(true); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !box.hidden && o.length) {
      e.preventDefault(); active = (active + (e.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1) + o.length) % o.length;
      o.forEach(function (x, i) { x.setAttribute('aria-selected', i === active); });
      q.setAttribute('aria-activedescendant', o[active].id); o[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && active >= 0) { e.preventDefault(); o[active].click(); }
  });
  document.addEventListener('pointerdown', function (e) { if (!e.target.closest('.search') && !box.hidden) closeSearch(false); });

  /* ---------- dialogs ---------- */
  var dlg = $('dlg');
  function open(title, body, back) {
    var n = $('notice'), keep = dlg.open && !n.hidden && !n.querySelector('button'); document.body.append(n); // A message inside the last dialog outlives it, but Undo never moves into another one.
    dlg.replaceChildren(el('div', { className: 'd-head' }, el('h2', { id: 'dlgH', textContent: title }), el('button', { className: 'text', textContent: back ? 'Back' : 'Close', on: back || function () { dlg.close(); } })), el('div', { className: 'd-body' }));
    dlg.lastChild.append.apply(dlg.lastChild, body.filter(Boolean));
    if (!dlg.open) dlg.showModal();
    if (keep) dlg.append(n); else n.hidden = true;
  }
  dlg.addEventListener('close', function () { document.body.append($('notice')); });
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  function field(label, value, max) { var i = el('input', { type: 'text', value: value || '', maxLength: max || 200 }); return { node: el('label', {}, label, i), input: i }; }
  function form(title, fields, button, done, back) {
    var err = el('p', { className: 'err', role: 'alert' }), f = el('form', { className: 'd-form', style: 'display:grid;gap:1rem', noValidate: true });
    fields.forEach(function (x) { f.append(x.node); });
    f.append(err, el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: button })));
    f.oninput = function () { err.textContent = ''; };
    f.onsubmit = function (e) { e.preventDefault(); var m = done(); if (m) err.textContent = m; };
    open(title, [f], back); if (fields[0].input) fields[0].input.focus();
  }
  function manual(text) {
    closeSearch(true);
    var g = C.parsePlaylist(text || '', 'title', C.newWeb())[0], s = g && g.song || { title: text, artist: '' };
    var t = field('Title', s.title), a = field('Artist', s.artist), al = field('Album (optional)');
    form('Add a song', [t, a, al], 'Add to path', function () {
      if (!t.input.value.trim() || !a.input.value.trim()) return 'Enter a title and an artist.';
      dlg.close(); choose({ title: t.input.value, artist: a.input.value, album: al.input.value.trim() }, 'searched');
    });
  }
  $('pasteBtn').onclick = function () {
    var ta = el('textarea', { placeholder: 'Dreams - Fleetwood Mac\nTeardrop - Massive Attack', spellcheck: false });
    var sel = el('select', {}, el('option', { value: 'title', textContent: 'Title - Artist' }), el('option', { value: 'artist', textContent: 'Artist - Title' }));
    var pv = el('ul', { className: 'preview' }), msg = el('p', { role: 'status' }), go = el('button', { className: 'primary', textContent: 'Add to path', disabled: true }), items = [];
    var upd = function () {
      items = C.parsePlaylist(ta.value, sel.value, web());
      var bad = items.filter(function (x) { return x.error; }).length;
      pv.replaceChildren.apply(pv, items.map(function (x) { return x.error ? el('li', { className: 'err', textContent: x.error + ': ' + x.raw }) : el('li', {}, songEl(x.song)); }));
      msg.className = bad ? 'err' : ''; msg.textContent = bad ? 'Fix ' + plural(bad, 'line') + ' to continue.' : items.length ? plural(items.length, 'song') + ' ready.' : '';
      go.disabled = !items.length || !!bad;
    };
    ta.oninput = sel.onchange = upd;
    go.onclick = function () { var undo = snapshot(), w = web(); items.forEach(function (x) { C.append(w, x.song); }); dlg.close(); commit(); notice(plural(items.length, 'song') + ' added to the path. Review, then push.', 'Undo', undo); };
    open('Paste playlist', [el('label', {}, 'One song per line, in order', ta), el('label', {}, 'Line format', sel), pv, msg, el('div', { className: 'btns' }, go)]); ta.focus();
  };

  function hasStarter() { return SITE.songs.length > 1; }
  function starter() { addWebs([C.starterWeb(SITE.songs)]); }

  /* ---------- webs ---------- */
  function unique(name) { var n = name, i = 2, has = function (x) { return state.webs.some(function (w) { return w.name === x; }); }; while (has(n)) n = name + ' (' + i++ + ')'; return n; }
  // Adds webs, checks them, and skips exact copies of webs already here.
  function addWebs(list) {
    var added = [], repeats = 0;
    list.forEach(function (w) {
      var same = state.webs.find(function (x) { return C.sameWeb(x, w); });
      if (same) { repeats++; w = same; } else { w.name = unique(w.name); state.webs.push(w); added.push(w); }
      if (state.on.indexOf(w.id) < 0) state.on.push(w.id);
    });
    commit();
    return { added: added, repeats: repeats };
  }
  var problems = [];
  function parse(items) {
    var got = []; problems = [];
    items.forEach(function (x) {
      try { if (x.error) throw x.error; var l = C.importText(x.text); if (!l.length) throw new Error('There are no webs in this file.'); got = got.concat(l); }
      catch (e) { problems.push((x.name ? x.name + ': ' : '') + e.message); }
    });
    return got;
  }
  function add(got) {
    var r = addWebs(got), n = r.added.length;
    if (got.length) notice([n ? (n === 1 ? r.added[0].name : plural(n, 'web')) + ' added and checked.' : '', r.repeats ? plural(r.repeats, 'web') + ' already here.' : ''].filter(Boolean).join(' '));
    return got.length > 0;
  }
  function take(items) { return add(parse(items)); }

  /* ---------- files and .zip bundles ---------- */
  async function unpack(f) {
    try {
      var b = new Uint8Array(await f.arrayBuffer());
      if (!Zip.isZip(b)) return [{ name: f.name, text: new TextDecoder().decode(b) }];
      var inside = await Zip.read(b);
      if (!inside.length) throw new Error('There are no webs in this bundle.');
      return inside.map(function (x) { x.zip = true; return x; });
    } catch (e) { return [{ name: f.name, error: e, zip: /\.zip$/i.test(f.name) }]; }
  }
  $('file').onchange = async function () {
    var fs = [].slice.call(this.files); this.value = '';
    var items = (await Promise.all(fs.map(unpack))).flat();
    if (items.some(function (x) { return x.zip; })) importBundle(parse(items)); else take(items);
  };
  function pick(accept) { $('file').accept = accept; $('file').click(); }
  // A list of webs with checkboxes. chosen() returns the checked ones.
  function chooser(webs, on, note) {
    var rows = webs.map(function (w) {
      var c = el('input', { type: 'checkbox', checked: on(w), disabled: !w.paths.length }), more = note && note(w);
      return { w: w, c: c, node: el('li', {}, el('label', { className: 'check' }, c, el('span', { className: 'song' }, el('b', { textContent: w.name }), el('span', { textContent: plural(Object.keys(w.songs).length, 'song') + ', ' + plural(w.paths.length, 'path') + (more ? '. ' + more : '') })))) };
    });
    var can = rows.filter(function (r) { return !r.c.disabled; }), count = el('span', { className: 'muted', role: 'status' }), all = el('button', { type: 'button', className: 'text' });
    var chosen = function () { return can.filter(function (r) { return r.c.checked; }).map(function (r) { return r.w; }); };
    var upd = function () { var n = chosen().length; count.textContent = n + ' of ' + webs.length + ' selected'; all.textContent = can.length && n === can.length ? 'Select none' : 'Select all'; };
    all.onclick = function () { var v = chosen().length < can.length; can.forEach(function (r) { r.c.checked = v; }); upd(); };
    can.forEach(function (r) { r.c.onchange = upd; }); upd();
    return { node: el('div', {}, el('div', { className: 'list-head' }, count, all), el('ul', { className: 'items' }, ...rows.map(function (r) { return r.node; }))), input: rows.length ? all : null, chosen: chosen };
  }
  function exportBundle() {
    var f = field('Bundle name', 'Web bundle', 80), on = checked(), list = chooser(state.webs, function (w) { return on.indexOf(w) >= 0 && w.paths.length > 0; }, function (w) { return w.paths.length ? '' : 'Nothing to export yet'; });
    form('Export bundle', [f, list], 'Export bundle', function () {
      var webs = list.chosen(), used = new Set(), name = f.input.value.trim() || 'Web bundle';
      if (!webs.length) return 'Select at least one web.';
      saveFile(Zip.make(webs.map(function (w) {
        var base = fileName(w.name), n = base, i = 2; while (used.has(n)) n = base + '-' + i++; used.add(n);
        return { name: n + '.json', text: JSON.stringify(C.exportWeb(w), null, 2) };
      })), fileName(name) + '.zip');
      dlg.close(); notice(plural(webs.length, 'web') + ' exported to ' + fileName(name) + '.zip.');
    });
    if (list.input) list.input.focus(); // Not the name field, which would open the keyboard on phones.
  }
  function importBundle(got) {
    var errs = problems.map(function (p) { return el('p', { className: 'err', textContent: p }); }); problems = [];
    if (!got.length) return open('Import bundle', [el('div', { role: 'alert' }, ...errs)]);
    if (got.length === 1 && !errs.length) return add(got);
    var here = function (w) { return state.webs.some(function (x) { return C.sameWeb(x, w); }); };
    var list = chooser(got, function (w) { return w.paths.length > 0; }, function (w) { return here(w) ? 'Already here' : ''; });
    form('Import bundle', [{ node: el('div', {}, ...errs) }, list].slice(errs.length ? 0 : 1), 'Add webs', function () {
      var webs = list.chosen(); if (!webs.length) return 'Select at least one web.';
      dlg.close(); add(webs);
    });
  }
  function pasteWeb() {
    var ta = el('textarea', { 'aria-label': 'Exported text', spellcheck: false }), err = el('p', { className: 'err', role: 'alert' });
    open('Paste web text', [el('p', { textContent: 'Paste text copied from a web export.' }), ta, err, el('div', { className: 'btns' }, el('button', { className: 'primary', textContent: 'Add web', on: function () {
      if (take([{ text: ta.value }])) dlg.close(); else { err.textContent = problems[0]; problems = []; render(); }
    } }))]); ta.focus();
  }
  function renderWebs() {
    var body = $('websBody'), page = $('websView'), top = page.scrollTop, had = body.contains(document.activeElement) ? document.activeElement.id : '';
    if (net.on()) { body.replaceChildren(el('h2', { textContent: 'Webs' }), ...net.websTab()); page.scrollTop = top; if (had && $(had)) $(had).focus({ preventScroll: true }); return; }
    var on = checked(), v = web(), to = target(), all = on.length === state.webs.length;
    var kids = [
      el('h2', { textContent: 'Webs' }),
      el('p', { className: 'muted', textContent: 'Checked webs are merged in Explore. Each web stays separate, so you can uncheck it at any time.' }),
      el('div', { className: 'btns' },
        el('button', { id: 'w-up', className: 'primary', textContent: 'Upload webs', on: function () { pick('.json,.txt,.zip,application/json,text/plain,application/zip'); } }),
        el('button', { id: 'w-paste', className: 'sec', textContent: 'Paste text', on: pasteWeb }),
        el('button', { id: 'w-new', className: 'sec', textContent: 'New web', on: function () {
          var f = field('Name', '', 80); form('New web', [f], 'Create web', function () { var n = C.newWeb(unique(f.input.value.trim() || 'New web')); state.webs.push(n); state.on.push(n.id); state.current = n.id; commit(); dlg.close(); notice(n.name + ' created. New paths will save there.'); });
        } })),
      problems.length ? el('div', { role: 'alert', className: 'err' }, ...problems.map(function (p) { return el('p', { textContent: p }); })) : null,
      el('div', { className: 'list-head' }, el('span', { className: 'muted', textContent: on.length + ' of ' + state.webs.length + ' checked' }), el('button', { id: 'w-all', className: 'text', textContent: all ? 'Uncheck all' : 'Check all', on: function () { state.on = all ? [] : state.webs.map(function (w) { return w.id; }); commit(); } })),
      el('ul', { className: 'items' }, ...state.webs.map(function (w) {
        var c = el('input', { type: 'checkbox', id: 'c-' + w.id, checked: on.indexOf(w) >= 0 });
        c.onchange = function () { state.on = state.on.filter(function (id) { return id !== w.id; }); if (c.checked) state.on.push(w.id); commit(); };
        return el('li', {}, el('label', { className: 'check' }, c, el('span', { className: 'song' }, el('b', { textContent: w.name }), el('span', { textContent: plural(Object.keys(w.songs).length, 'song') + ', ' + plural(w.paths.length, 'path') }))),
          el('button', { id: 'd-' + w.id, className: 'text', textContent: 'Download', disabled: !w.paths.length, 'aria-label': 'Download ' + w.name, on: function () { download(C.exportWeb(w), w.name); notice(w.name + ' exported to a file.'); } }),
          el('button', { id: 'm-' + w.id, className: 'text', textContent: 'Manage', 'aria-label': 'Manage ' + w.name, on: function () { webDialog(w); } }));
      }))
    ];
    if (on.length > 1) {
      var s = el('select', { id: 'w-to' }, ...on.map(function (w) { return el('option', { value: w.id, textContent: w.name }); }));
      s.value = to.id; s.onchange = function () { state.current = s.value; commit(); };
      kids.push(el('div', { className: 'sum', role: 'status' },
        el('p', { textContent: 'Explore has ' + plural(Object.keys(v.songs).length, 'song') + ' and ' + plural(v.paths.length, 'path') + '.' }),
        el('p', { textContent: v.shared ? plural(v.shared, 'song') + (v.shared === 1 ? ' appears' : ' appear') + ' in more than one web, connecting their paths.' : 'These webs share no songs, so their paths don’t connect yet.' })),
      el('label', {}, 'Save new paths to', s));
    }
    kids.push(el('div', { className: 'btns' },
      el('button', { id: 'w-back', className: 'sec', textContent: 'Back up all webs', on: function () { exportDialog('Back up all webs', C.exportAll(state.webs), 'orions-belt-backup'); } })),
    ...net.websTab(),
    el('h3', { textContent: 'Bundles' }),
    el('p', { className: 'muted', textContent: 'A bundle is one .zip file that holds several webs. Choose which webs go in or come out. You don’t need to zip or unzip anything.' }),
    el('div', { className: 'btns' },
      el('button', { id: 'w-bout', className: 'sec', textContent: 'Export bundle', disabled: !state.webs.some(function (w) { return w.paths.length; }), on: exportBundle }),
      el('button', { id: 'w-bin', className: 'sec', textContent: 'Import bundle', on: function () { pick('.zip,application/zip,application/x-zip-compressed'); } })));
    body.replaceChildren.apply(body, kids.filter(Boolean));
    page.scrollTop = top; if (had && $(had)) $(had).focus({ preventScroll: true });
  }
  function webDialog(w, upTo) {
    upTo = upTo || PART; var unused = C.unusedSongs(w), back = function () { webDialog(w, upTo); };
    open(w.name, [
      el('div', { className: 'btns' }, el('button', { className: 'sec', textContent: 'Export', disabled: !w.paths.length, on: function () { exportDialog('Export ' + w.name, C.exportWeb(w), w.name, back); } }), el('button', { className: 'sec', textContent: 'Rename', on: function () { rename(w, back); } }), (w.log || []).length ? el('button', { className: 'sec', textContent: 'Push log, ' + w.log.length.toLocaleString(), on: function () { logDialog(w, back); } }) : null, el('button', { className: 'sec danger', textContent: 'Delete web', on: function () {
        confirmBox('Delete ' + w.name + '?', 'This removes ' + plural(w.paths.length, 'path') + ' from this browser. Export it first if you might want it back.', 'Delete web', function () { state.webs = state.webs.filter(function (x) { return x !== w; }); state.on = state.on.filter(function (id) { return id !== w.id; }); if (!state.webs.length) { var f = fresh(true); state.webs = f.webs; state.on = f.on; state.current = f.current; } }, back, function () { dlg.close(); });
      } })),
      w.paths.length ? el('ul', { className: 'items' }, ...w.paths.slice(0, upTo).map(function (p) {
        return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: p.name }), el('span', { className: 'seen' }, plural(p.songs.length, 'song') + ': ', songLink(w.songs[p.songs[0]], w), ' → ', songLink(w.songs[p.songs[p.songs.length - 1]], w)), stamp(p.createdAt) ? el('time', { className: 'when', dateTime: p.createdAt, textContent: 'Pushed ' + stamp(p.createdAt) }) : null),
          el('button', { className: 'text', textContent: 'Rename', 'aria-label': 'Rename ' + p.name, on: function () { rename(p, back); } }),
          el('button', { className: 'text danger', textContent: 'Delete', 'aria-label': 'Delete ' + p.name, on: function () { confirmBox('Delete ' + p.name + '?', 'Steps used only by this path will disappear. Its songs and push log entries stay in the web.', 'Delete path', function () { w.paths.splice(w.paths.indexOf(p), 1); }, back, back); } }));
      })) : el('p', { textContent: 'No paths yet.' }),
      w.paths.length > upTo ? el('button', { className: 'sec', textContent: 'Show more, ' + (w.paths.length - upTo).toLocaleString() + ' left', on: function () { var y = dlg.lastChild.scrollTop; webDialog(w, upTo + PART); dlg.lastChild.scrollTop = y; } }) : null,
      unused.length ? el('button', { className: 'sec', textContent: 'Remove ' + plural(unused.length, 'song') + ' not used in any path', on: function () { C.dropSongs(w, unused); commit(); back(); } }) : null
    ]);
  }
  // Every time a searched song was pushed, newest first.
  function logDialog(w, back, upTo) {
    upTo = upTo || PART; var own = !w.keyed, all = w.log.slice().reverse(), again = function (n) { var y = dlg.lastChild.scrollTop; if (w.log.length) logDialog(w, back, n); else back(); dlg.lastChild.scrollTop = y; };
    open('Push log', [el('p', { textContent: 'Each time a song was searched and pushed to ' + w.name + ', including repeats, and each song a new branch started from. Other songs reached by exploring aren’t logged.' }),
      el('ul', { className: 'items log' }, ...all.slice(0, upTo).map(function (x) {
        var s = w.songs[x.song];
        return el('li', {}, el('span', { className: 'song' }, el('b', { textContent: s.title }), el('span', { className: 'seen' }, s.artist + (x.after ? ' · after ' : ' · first in its path'), x.after ? songLink(w.songs[x.after], w) : null), el('span', { textContent: (x.how === 'branch' ? 'Branch started here' : 'Searched') + (x.who ? ' by ' + x.who : '') }), el('time', { className: 'when', dateTime: x.at, textContent: stamp(x.at) })), starBtn(s, w),
          own && el('button', { className: 'text danger', textContent: 'Remove', 'aria-label': 'Remove ' + s.title + ' from the log', on: function () { w.log.splice(w.log.indexOf(x), 1); commit(); again(upTo); } }));
      })),
      all.length > upTo ? el('button', { className: 'sec', textContent: 'Show more, ' + (all.length - upTo).toLocaleString() + ' left', on: function () { again(upTo + PART); } }) : null
    ], back);
  }
  function rename(o, back) { var f = field('Name', o.name, 80); form('Rename', [f], 'Save name', function () { var n = f.input.value.trim(); if (!n) return 'Enter a name.'; o.name = n; commit(); back(); }, back); f.input.select(); }
  function confirmBox(title, text, button, fn, back, after) { open(title, [el('p', { textContent: text }), el('div', { className: 'btns' }, el('button', { className: 'sec danger', textContent: button, on: function () { fn(); commit(); after(); } }), el('button', { className: 'sec', textContent: 'Cancel', on: back }))], back); }
  $('webBtn').onclick = function () { show('webs'); };

  function joinedName(on) { return on.length === 2 ? (on[0].name + ' + ' + on[1].name).slice(0, 80) : 'Combined web'; }
  function download(data, name) {
    saveFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), fileName(name) + '.json');
  }
  function fileName(name) { return C.norm(name).replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'web'; }
  function saveFile(blob, name) {
    var u = URL.createObjectURL(blob), a = el('a', { href: u, download: name });
    document.body.append(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(u); }, 10000);
  }
  // Other ways to send the same data. make() returns { data, name } when a button is used.
  function sendButtons(make) {
    var asFile = function (text, name) { return new File([text], (C.norm(name).replace(/ /g, '-') || 'web') + '.txt', { type: 'text/plain' }); }, can = false;
    try { can = !!navigator.canShare && navigator.canShare({ files: [asFile('{}', 'web')] }); } catch (e) { can = false; }
    return [can ? el('button', { type: 'button', className: 'sec', textContent: 'Share', on: function () {
      var m = make(); navigator.share({ files: [asFile(JSON.stringify(m.data, null, 2), m.name)], title: m.name }).catch(function (e) { if (e.name !== 'AbortError') notice('Sharing isn’t available here. Save the file instead.'); });
    } }) : null, el('button', { type: 'button', className: 'sec', textContent: 'Copy text', on: function () { copy(JSON.stringify(make().data, null, 2)); } })].filter(Boolean);
  }
  function copy(text) {
      var ok = function () { notice('Copied.'); };
      var old = function () { var ta = el('textarea', { value: text, readOnly: true, className: 'sr' }); dlg.append(ta); ta.select(); var done = document.execCommand('copy'); ta.remove(); if (done) ok(); else notice('Copying isn’t available here. Save the file instead.'); };
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(ok, old); else old();
  }
  // Explore exports what it shows: every checked web, as one web.
  $('exportBtn').onclick = function () {
    var on = sources(), auto = on.length === 1 ? on[0].name : joinedName(on), f = field('Name', auto, 80);
    var name = function () { return f.input.value.trim() || auto; };
    var make = function () { var n = name(); return { data: C.exportWeb(C.combine(on, n)), name: n }; };
    open(on.length === 1 ? 'Export web' : 'Export ' + on.length + ' webs as one', [
      f.node,
      draft().length ? el('p', { textContent: 'Your unfinished path isn’t included. Push it first to add it.' }) : null,
      el('div', { className: 'btns' },
        el('button', { className: 'primary', textContent: 'Export to file', on: function () { var m = make(); dlg.close(); download(m.data, m.name); notice(m.name + ' exported to a file.'); } }),
        el('button', { className: 'primary', textContent: 'Export to new web', on: function () {
          var undo = snapshot(), n = C.combine(on, unique(name())); state.webs.push(n); commit(); dlg.close(); notice(n.name + (net.on() ? ' saved with your own webs.' : ' added to Webs, unchecked.'), 'Undo', undo);
        } })),
      el('p', { textContent: 'A new web is added to your ' + (net.on() ? 'own webs, which you’ll see when you go offline.' : 'Webs tab.') + ' What you’re exploring stays the same.' }),
      el('div', { className: 'btns' }, ...sendButtons(make))
    ]);
  };

  function exportDialog(title, data, name, back) {
    open(title, [el('p', { textContent: 'Anyone can upload this file, or paste the text, in their own Webs tab.' }), el('div', { className: 'btns' },
      el('button', { className: 'primary', textContent: 'Save file', on: function () { download(data, name); } }), ...sendButtons(function () { return { data: data, name: name }; }))], back);
  }

  /* ---------- visualization: the same merged view Explore uses ---------- */
  var viz = null, vizId = null;
  function renderViz() {
    if (!viz) {
      viz = window.Viz.create($('vizCanvas'), function (id) { vizId = id; net.move(id || ''); vizPanel(); });
      $('vizIn').onclick = function () { viz.zoom(0.75); }; $('vizOut').onclick = function () { viz.zoom(1.33); }; $('vizReset').onclick = function () { viz.reset(); };
    }
    var g = C.graph(web()); $('vizStage').hidden = !g.nodes.length;
    viz.setData(g); net.drawViz(viz); vizPanel();
  }
  function vizPanel() {
    var w = web(), s = vizId && w.songs[vizId], p = $('vizPanel');
    if (!Object.keys(w.songs).length) {
      if (net.loading()) return p.replaceChildren(el('p', { className: 'muted', textContent: 'Loading this web…' }));
      var none = !sources().length;
      return p.replaceChildren(el('p', { className: 'muted', textContent: none ? 'No webs are checked, so there’s nothing to show.' : 'There are no songs here yet. Push a path in Explore to see it.' }), el('button', { className: 'sec', textContent: none ? 'Choose webs' : 'Open Explore', on: function () { show(none ? 'webs' : 'explore'); } }));
    }
    if (!s) return p.replaceChildren(el('p', { className: 'muted', textContent: 'Drag to spin, pinch or scroll to zoom, and tap a song to travel to it.' + (viz.info().total > viz.info().shown ? ' Showing the ' + viz.info().shown.toLocaleString() + ' most connected of ' + viz.info().total.toLocaleString() + ' songs.' : '') }), ...net.vizPanel(null));
    var next = C.branches(w, s.id).map(function (r) { return r.song; }), before = C.leadsIn(w, s.id), last = w.draft[w.draft.length - 1], here = last && last.id === s.id;
    if (jumpsOf !== s.id) { jumpsOf = s.id; jumps = { next: JUMPS, before: JUMPS }; }
    p.replaceChildren(el('div', { className: 'viz-song' }, withDate(s), lyricsBtn(s, 'sec'), here ? el('button', { className: 'primary', textContent: 'Open in Explore', on: function () { show('explore'); } }) : el('button', { className: 'primary', textContent: 'Add to path', on: function () {
      var undo = snapshot(); if (!C.append(web(), s, 'clicked')) return notice('That song is already the last step.');
      commit(); notice(s.title + ' added to your path.', 'Undo', undo);
    } })), here && w.draft.length === 1 ? el('p', { className: 'muted', textContent: 'Your next branch starts here.' }) : '',
    ...jumpList(next.length ? 'Leads to' : 'Nothing follows this song yet.', next, 'next'), ...(before.length ? jumpList('Comes from', before, 'before') : []), ...net.vizPanel(s));
  }
  // Every song one step away, in either direction. A long list opens a part at a time.
  var JUMPS = 30, jumpsOf = null, jumps = null;
  function jumpList(label, songs, side) {
    var rest = songs.length - jumps[side];
    return [el('p', { className: 'muted', textContent: label + (songs.length > 1 ? ' (' + songs.length.toLocaleString() + ')' : '') }), songs.length ? el('div', { className: 'viz-next', role: 'group', 'aria-label': label }, ...songs.slice(0, jumps[side]).map(function (s) {
      return el('button', { className: 'sec', textContent: s.title, 'aria-label': 'Jump to ' + s.title + ', ' + s.artist, on: function () { jump(s); } });
    }), rest > 0 ? el('button', { className: 'text', textContent: 'Show more, ' + rest.toLocaleString() + ' left', on: function () { var top = $('vizPanel').scrollTop; jumps[side] += 200; vizPanel(); $('vizPanel').scrollTop = top; } }) : '') : ''];
  }
  // Starts a new branch at the song, for Explore, and takes the map there. Nothing is saved until Push.
  function jump(s) {
    var undo = snapshot(), had = draft().length > 1; setDraft([]); C.append(web(), s, 'clicked'); commit(); $('vizPanel').scrollTop = 0;
    if (!viz.travel(s.id)) notice(s.title + ' isn’t drawn, because this web is too large to show whole. Your next branch starts there.', 'Open in Explore', function () { show('explore'); });
    else if (had) notice('New branch from ' + s.title + '. Your unfinished path was cleared.', 'Undo', undo);
  }

  /* ---------- tabs ---------- */
  var TABS = { explore: 'app', viz: 'vizView', webs: 'websView', public: 'publicView', info: 'infoView' }; if (!net.listed) { delete TABS.public; $('tab-public').hidden = true; document.querySelectorAll('[data-public]').forEach(function (n) { n.remove(); }); }
  var names = Object.keys(TABS);
  function show(name, focus) {
    closeSearch(true);
    names.forEach(function (n) { var on = n === name, t = $('tab-' + n); $(TABS[n]).hidden = !on; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    render(); if (name === 'info') drawExample(); if (name === 'public') net.openPublic(); else net.closePublic();
    if (name === 'viz') viz.start(); else if (viz) viz.stop();
  }
  names.forEach(function (n, i) {
    $('tab-' + n).onclick = function () { show(n); };
    $('tab-' + n).onkeydown = function (e) { var d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); show(names[(i + d + names.length) % names.length], true); } };
  });
  /* ---------- site settings, from the top of index.html ---------- */
  function link(id, x) { $(id).hidden = !x; if (x) { $(id).href = x.url; $(id).textContent = x.label; } }
  document.querySelectorAll('[data-name]').forEach(function (n) { n.textContent = document.title.replace(/'/g, '’'); });
  $('tagline').textContent = SITE.tagline; $('art').alt = SITE.iconText;
  document.querySelectorAll('[data-lyrics]').forEach(function (n) { n.hidden = !LINES; });
  link('source', SITE.source);
  link('profile', SITE.profile);
  if (SITE.profile) $('profile').setAttribute('aria-label', SITE.profile.label + ' on ' + SITE.profile.on + ', opens in a new tab');
  $('example').hidden = $('exampleText').hidden = !hasStarter();
  function drawExample() {
    $('example').replaceChildren(...SITE.songs.map(function (s) {
      var x = C.findSong(web(), { title: s[0], artist: s[1] }), t = s[3] || s[0] + ', ' + s[1];
      return el('li', {}, x ? el('button', { className: 'to-star', textContent: t, 'aria-label': 'Show ' + t + ' in Visualization', on: function () { showStar(x); } }) : t);
    }));
  }
  drawExample();

  // Shows the address in the browser's address bar, so screenshots say where they came from.
  function showUrl() {
    var u = location.href.replace(/^https?:\/\//, '').replace(/\/$/, '');
    try { u = decodeURI(u); } catch (e) { /* show it as is */ }
    $('siteUrl').textContent = u;
  }
  ['hashchange', 'popstate', 'pageshow'].forEach(function (n) { window.addEventListener(n, showUrl); });
  showUrl();

  window.addEventListener('storage', function (e) { if (e.key === KEY) { viewCache = null; state = load(); render(); } });
  net.init({ logDialog: logDialog, el: el, open: open, form: form, field: field, confirmBox: confirmBox, notice: notice, hint: function (t) { if ($('notice').hidden) notice(t); }, copy: copy, plural: plural, stamp: stamp, show: show, push: push, commit: commit, refresh: refresh, close: function () { dlg.close(); }, webs: function () { return state.webs; }, done: function () { $('notice').hidden = true; }, unlink: showUrl, songLink: songLink, explore: function (id) { var s = web().songs[id]; show('explore'); if (s) choose(s, 'clicked'); } });
  $('protocol').textContent = C.PROTOCOL;
  render(); save();
  if ('serviceWorker' in navigator && window.isSecureContext) try { navigator.serviceWorker.register('./sw.js').catch(function () {}); } catch (e) { /* unavailable in embedded previews */ }
})();
