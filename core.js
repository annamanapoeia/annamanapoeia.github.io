/* Core: pure data rules. No DOM, no storage. */
(function (root) {
  'use strict';
  var FORMAT = 'orions-belt-web', BACKUP = 'orions-belt-backup', VERSION = 1;
  // The protocol: rules, files, shared web messages, and identity keys. Described in README.md. Change it only when those change.
  var PROTOCOL = 'ob-hypnosphere 1.1';
  // Files exported under the site's earlier names still open.
  var OLD_WEB = ['hypnosphere-web', 'songpath-web'], OLD_BACKUP = ['hypnosphere-backup', 'songpath-backup'];
  var uid = function (p) { return p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); };

  // Text describing a version rather than a different song.
  var VERSION_NOTE = /^(live\b.*|take \d+|excerpt|rehearsals?|(feat|ft|featuring)\b.*|demo\b.*|acoustic|mono|stereo|explicit|instrumental|outtake|alternate\b.*|bonus track|.*\b(remaster|remastered)\b.*|.*\b(version|edit|mix|remix|demo|live|deluxe)( \d{4})?)$/i;
  function cleanTitle(t) {
    t = String(t || '').replace(/\s+/g, ' ').trim();
    var out = t.replace(/\s*[([]([^()[\]]*)[)\]]/g, function (m, inner) { return VERSION_NOTE.test(inner.trim()) ? '' : m; });
    var d = out.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    if (d && VERSION_NOTE.test(d[2].trim())) out = d[1];
    out = out.replace(/\s+(feat\.?|ft\.|featuring)\s.+$/i, '').trim();
    return out || t;
  }
  function cleanArtist(a) {
    a = String(a || '').replace(/\s+/g, ' ').trim();
    return a.replace(/\s*[([]?\b(feat\.?|ft\.?|featuring)\s.+$/i, '').trim() || a;
  }
  function norm(s) {
    var n = String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/['’‘`]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    return n || String(s).trim().toLowerCase();
  }
  // Remembers recent answers, because large webs ask for the same songs many times.
  var keys = new Map();
  function songKey(s) {
    var raw = s.title + '\n' + s.artist, k = keys.get(raw);
    if (k === undefined) { k = norm(cleanTitle(s.title)) + '|' + norm(cleanArtist(s.artist)).replace(/^the /, ''); if (keys.size > 300000) keys.clear(); keys.set(raw, k); }
    return k;
  }

  function newWeb(name) { return { id: uid('w'), name: name || 'My web', songs: {}, paths: [], log: [], nextPath: 1, draft: [] }; }
  function findSong(web, s) {
    var k = songKey(s);
    if (web.keyed) return web.songs[k] || null;
    var ids = Object.keys(web.songs);
    for (var i = 0; i < ids.length; i++) if (songKey(web.songs[ids[i]]) === k) return web.songs[ids[i]];
    return null;
  }
  // Reuse the web's copy, then the draft's copy, otherwise create.
  function resolve(web, s) {
    var hit = findSong(web, s);
    if (hit) return hit;
    var k = songKey(s);
    for (var i = 0; i < web.draft.length; i++) if (songKey(web.draft[i]) === k) return web.draft[i];
    return { id: web.keyed ? k : uid('s'), title: cleanTitle(s.title), artist: cleanArtist(s.artist), album: s.album || '', mbid: s.mbid || '' };
  }
  // "how" is 'searched' for a song chosen from a search, 'clicked' for one chosen from the web, or empty for a pasted one.
  function append(web, s, how) {
    var song = resolve(web, s), last = web.draft[web.draft.length - 1];
    if (last && last.id === song.id) return false;
    web.draft.push(Object.assign({}, song, { how: how || '' }));
    return true;
  }
  function stepSet(web) {
    var set = new Set();
    web.paths.forEach(function (p) { for (var i = 1; i < p.songs.length; i++) set.add(JSON.stringify([p.songs[i - 1], p.songs[i]])); });
    return set;
  }
  // Adds a path's steps to "set" and says whether any were new. A path with no new steps is a duplicate route, and is never listed.
  function addSteps(set, songs) {
    var n = set.size; for (var i = 1; i < songs.length; i++) set.add(JSON.stringify([songs[i - 1], songs[i]]));
    return set.size > n;
  }
  // Marks each step of the unfinished path that's new. A step taken twice in it is new once.
  function draftSteps(web) {
    var set = stepSet(web);
    return web.draft.map(function (s, i) { return i > 0 && addSteps(set, [web.draft[i - 1].id, s.id]); });
  }
  // Songs that directly follow songId in a pushed path. One way only.
  function branches(web, songId) {
    var map = new Map();
    web.paths.forEach(function (p) {
      for (var i = 1; i < p.songs.length; i++) if (p.songs[i - 1] === songId) {
        var id = p.songs[i];
        if (!map.has(id)) map.set(id, { song: web.songs[id], paths: [] });
        if (map.get(id).paths.indexOf(p.name) < 0) map.get(id).paths.push(p.name);
      }
    });
    return Array.from(map.values());
  }
  // Songs that directly lead to songId.
  function leadsIn(web, songId) {
    var ids = new Set(); web.paths.forEach(function (p) { for (var i = 1; i < p.songs.length; i++) if (p.songs[i] === songId) ids.add(p.songs[i - 1]); });
    return Array.from(ids, function (id) { return web.songs[id]; });
  }
  // A web's log has one entry for each push of a searched song, including repeats, and of each song a branch started from:
  // { song, after: the song before it in the path or '', step: its place in the path from 1, how: 'searched' or 'branch', at: when }
  // Other songs reached by exploring, pasted in a playlist, or in the starter web aren't logged.
  // logMarks says how each song of the unfinished path will be logged, or ''. A branch starts at a clicked song
  // when the path leaves it by a search or a new step, after only following steps that existed.
  function logMarks(view) {
    var fresh = draftSteps(view), d = view.draft, leaves = d.map(function (s, i) { return i > 0 && (fresh[i] || s.how === 'searched'); });
    return d.map(function (s, i) { return s.how === 'searched' ? 'searched' : s.how === 'clicked' && leaves[i + 1] && !leaves[i] ? 'branch' : ''; });
  }
  // The song an unfinished path leaves the web from: null if it hasn't left, '' if it didn't start on a song in the web.
  function branchStart(view) {
    var i = draftSteps(view).indexOf(true), from = i > 0 && view.draft[i - 1];
    return !from ? null : view.songs[from.id] ? from.id : '';
  }
  // Searches public listings by name, description, and tags. Every word has to be in one of them. Best matches come first, then the newest.
  function searchListings(list, text) {
    var words = norm(String(text || '').replace(/#/g, ' ')).split(' ').filter(Boolean);
    return list.map(function (l) {
      var n = norm(l.name), a = norm(l.about), t = l.tags.map(norm), score = 0;
      var all = words.every(function (w) { var s = (n.split(' ').indexOf(w) >= 0 ? 6 : n.indexOf(w) >= 0 ? 4 : 0) + (t.indexOf(w) >= 0 ? 5 : t.some(function (x) { return x.indexOf(w) >= 0; }) ? 3 : 0) + (a.indexOf(w) >= 0 ? 1 : 0); score += s; return s > 0; });
      return all ? { l: l, score: score } : null;
    }).filter(Boolean).sort(function (a, b) { return b.score - a.score || b.l.at - a.l.at; }).map(function (x) { return x.l; });
  }
  function logCounts(web) { var n = new Map(); (web.log || []).forEach(function (x) { n.set(x.song, (n.get(x.song) || 0) + 1); }); return n; }
  function dropSongs(web, ids) {
    var gone = new Set(ids); ids.forEach(function (id) { delete web.songs[id]; });
    web.log = (web.log || []).filter(function (x) { return !gone.has(x.song) && !gone.has(x.after); });
  }
  // Save view's draft into target. The view is either target itself or a union that includes it.
  function pushTo(view, target) {
    if (view.draft.length < 2) return { status: 'short' };
    var draft = view.draft, fresh = draftSteps(view).filter(Boolean).length, marks = logMarks(view), logged = marks.filter(Boolean).length;
    view.draft = [];
    if (!fresh && !logged) return { status: 'redundant' };
    var ids = new Map(), added = new Set(), now = new Date().toISOString();
    Object.keys(target.songs).forEach(function (id) { ids.set(songKey(target.songs[id]), id); });
    var songs = draft.map(function (s) {
      var k = songKey(s);
      if (!view.songs[s.id]) added.add(k);
      if (!ids.has(k)) { var n = Object.assign({}, s, { id: uid('s'), addedAt: now }); delete n.how; target.songs[n.id] = n; ids.set(k, n.id); }
      return ids.get(k);
    });
    var log = target.log = target.log || [];
    marks.forEach(function (how, i) { if (how) log.push({ song: songs[i], after: i ? songs[i - 1] : '', step: i + 1, how: how, at: now }); });
    // A repeat is only logged, unless its steps belong to a different checked web.
    var known = stepSet(target);
    if (!fresh && songs.every(function (id, i) { return !i || known.has(JSON.stringify([songs[i - 1], id])); })) return { status: 'logged', logged: logged };
    var path = { id: uid('p'), name: 'Path ' + target.nextPath++, createdAt: now, songs: songs };
    target.paths.push(path);
    return { status: 'saved', path: path, songsAdded: added.size, stepsAdded: fresh, logged: logged };
  }
  // Each song once, each pushed step once, in the direction it was pushed.
  function graph(web) {
    return { nodes: Object.keys(web.songs).map(function (id) { return web.songs[id]; }), edges: Array.from(stepSet(web)).map(function (s) { return JSON.parse(s); }) };
  }
  function push(web) { return pushTo(web, web); }
  // Every song has the time it was first pushed. Webs from before that was recorded use their oldest path with the song in it.
  function dateSongs(web) {
    var first = {};
    web.paths.forEach(function (p) { if (p.createdAt) p.songs.forEach(function (id) { first[id] = earlier(first[id], p.createdAt); }); });
    Object.keys(web.songs).forEach(function (id) { var s = web.songs[id]; if (!s.addedAt && first[id]) s.addedAt = first[id]; });
    return web;
  }
  function earlier(a, b) { return !a ? b || '' : !b ? a : Date.parse(b) < Date.parse(a) ? b : a; }
  function date(v) { var t = typeof v === 'string' && v.length < 41 ? Date.parse(v) : NaN; return isNaN(t) ? '' : new Date(t).toISOString(); }
  // The web new visitors start with: one path through the songs in the site settings.
  function starterWeb(songs) {
    var w = newWeb('Starter web');
    songs.forEach(function (s) { append(w, { title: s[0], artist: s[1], album: s[2] }); });
    push(w);
    return w;
  }
  function unusedSongs(web) {
    var used = new Set();
    web.paths.forEach(function (p) { p.songs.forEach(function (id) { used.add(id); }); });
    return Object.keys(web.songs).filter(function (id) { return !used.has(id); });
  }

  function exportWeb(web) {
    var log = (web.log || []).map(function (x) { return { song: x.song, after: x.after, step: x.step, how: x.how, at: x.at }; });
    return Object.assign({ format: FORMAT, version: VERSION, protocol: PROTOCOL, name: web.name, exportedAt: new Date().toISOString(),
      songs: Object.keys(web.songs).map(function (k) { return web.songs[k]; }),
      paths: web.paths }, log.length ? { log: log } : {});
  }
  function exportAll(webs) { return { format: BACKUP, version: VERSION, webs: webs.map(exportWeb) }; }
  function str(v, max) { return typeof v === 'string' ? v.slice(0, max || 500) : ''; }
  function importOne(d) {
    if (!d || (d.format !== FORMAT && OLD_WEB.indexOf(d.format) < 0) || !Array.isArray(d.songs) || !Array.isArray(d.paths)) throw new Error('This isn’t a web exported from this site.');
    if (d.version > VERSION) throw new Error('This web was made with a newer version of this site.');
    var web = newWeb(str(d.name, 80) || 'Imported web'), ids = new Map(), keys = new Map();
    d.songs.forEach(function (s) {
      if (!s || !str(s.title).trim() || !str(s.artist).trim() || (typeof s.id !== 'string')) throw new Error('A song in this file is missing its title or artist.');
      var k = songKey(s);
      if (!keys.has(k)) {
        var n = { id: uid('s'), title: str(s.title), artist: str(s.artist), album: str(s.album), mbid: str(s.mbid, 40), addedAt: date(s.addedAt) };
        web.songs[n.id] = n; keys.set(k, n.id);
      } else { var o = web.songs[keys.get(k)]; o.addedAt = earlier(o.addedAt, date(s.addedAt)); }
      ids.set(s.id, keys.get(k));
    });
    var steps = new Set();
    d.paths.forEach(function (p, i) {
      if (!p || !Array.isArray(p.songs) || p.songs.length < 2) throw new Error('A path in this file is incomplete.');
      var songs = p.songs.map(function (id) { if (!ids.has(id)) throw new Error('A path in this file uses a song that isn’t included.'); return ids.get(id); });
      var name = str(p.name, 80) || 'Path ' + (i + 1), m = /^Path (\d+)$/.exec(name);
      if (addSteps(steps, songs)) web.paths.push({ id: uid('p'), name: name, createdAt: date(p.createdAt), songs: songs });
      web.nextPath = Math.max(web.nextPath, i + 2, m ? +m[1] + 1 : 0);
    });
    (Array.isArray(d.log) ? d.log : []).forEach(function (x) {
      var at = x && date(x.at); if (!at || !ids.has(x.song) || (x.after && !ids.has(x.after))) return;
      web.log.push({ song: ids.get(x.song), after: x.after ? ids.get(x.after) : '', step: Number.isInteger(x.step) && x.step > 0 ? x.step : 1, how: x.how === 'branch' ? 'branch' : 'searched', at: at });
    });
    return dateSongs(web);
  }
  function importText(text) {
    var d;
    try { d = JSON.parse(text); } catch (e) { throw new Error('That isn’t a readable web. Check that all of it was included.'); }
    if (d && (d.format === BACKUP || OLD_BACKUP.indexOf(d.format) >= 0) && Array.isArray(d.webs)) return d.webs.map(importOne);
    return [importOne(d)];
  }

  // View any number of webs as one, without changing them. Songs are keyed by identity.
  // Every path is kept whole, except duplicate routes, whose steps are all in the paths before them.
  function union(webs) {
    var songs = {}, homes = {}, paths = [], log = [], logged = new Set(), steps = new Set(), names = new Map(), used = new Set();
    webs.forEach(function (w, wi) {
      var ids = {};
      Object.keys(w.songs).forEach(function (id) {
        var s = w.songs[id], k = songKey(s), hit = songs[k];
        if (!hit) hit = songs[k] = Object.assign({}, s, { id: k });
        if (!hit.album) hit.album = s.album;
        if (!hit.mbid) hit.mbid = s.mbid;
        hit.addedAt = earlier(hit.addedAt, s.addedAt);
        (homes[k] = homes[k] || new Set()).add(wi);
        ids[id] = k;
      });
      w.paths.forEach(function (p) {
        var list = p.songs.map(function (id) { return ids[id]; });
        if (!addSteps(steps, list)) return;
        if (!names.has(p.name)) names.set(p.name, new Set());
        names.get(p.name).add(wi);
        paths.push({ name: p.name, from: w.name, createdAt: p.createdAt, songs: list });
      });
      // The same log entry in two copies of a web counts once.
      var mine = [];
      (w.log || []).forEach(function (x) {
        var after = x.after ? ids[x.after] : '', k = JSON.stringify([ids[x.song], after, x.step, x.how, x.at]);
        if (logged.has(k)) return;
        mine.push(k); log.push({ song: ids[x.song], after: after, step: x.step, how: x.how, at: x.at });
      });
      mine.forEach(function (k) { logged.add(k); });
    });
    // Paths from different webs with the same name are told apart by web name.
    paths.forEach(function (p) {
      var base = names.get(p.name).size > 1 ? p.name + ' (' + p.from + ')' : p.name, n = base, i = 2;
      while (used.has(n)) n = base + ' ' + i++;
      used.add(n); p.name = n;
    });
    return { keyed: true, songs: songs, paths: paths, log: log, draft: [], shared: Object.keys(homes).filter(function (k) { return homes[k].size > 1; }).length };
  }
  // Turn that view into one new, independent web.
  function combine(webs, name) {
    var u = union(webs), out = newWeb(name), ids = {};
    Object.keys(u.songs).forEach(function (k) { var n = Object.assign({}, u.songs[k], { id: uid('s') }); ids[k] = n.id; out.songs[n.id] = n; });
    out.paths = u.paths.map(function (p) { return { id: uid('p'), name: p.name, createdAt: p.createdAt, songs: p.songs.map(function (k) { return ids[k]; }) }; });
    out.log = u.log.map(function (x) { return { song: ids[x.song], after: x.after ? ids[x.after] : '', step: x.step, how: x.how, at: x.at }; });
    out.nextPath = webs.reduce(function (m, w) { return Math.max(m, w.nextPath); }, out.paths.length + 1);
    return out;
  }
  function sameWeb(a, b) {
    var sig = function (w) { return JSON.stringify([w.name, Object.keys(w.songs).map(function (id) { return songKey(w.songs[id]); }).sort(), w.paths.map(function (p) { return [p.name, p.songs.map(function (id) { return songKey(w.songs[id]); })]; }), (w.log || []).map(function (x) { return songKey(w.songs[x.song]) + x.step + x.how + x.at; }).sort()]); };
    return Object.keys(a.songs).length === Object.keys(b.songs).length && a.paths.length === b.paths.length && sig(a) === sig(b);
  }

  // One view of a shared web, built from its messages (see net.js). Every path keeps who pushed it.
  // Only the person who pushed a path can remove it for everyone. "hidden" is this device's own list.
  function roomWeb(messages, name, hidden) {
    var out = { id: 'shared', name: name, keyed: true, songs: {}, paths: [], log: [], draft: [], nextPath: 1 };
    var gone = new Set(), hide = new Set(hidden || []), who = new Map(), seen = new Map(), steps = new Set(), counts = new Map();
    messages = messages.slice().sort(function (a, b) { return a.at - b.at || (a.id < b.id ? -1 : 1); });
    messages.forEach(function (m) { who.set(m.by, { name: m.name, color: m.color }); if (m.type === 'remove') m.ids.forEach(function (i) { gone.add(m.by + i); }); });
    messages.forEach(function (m) {
      if (m.type === 'push') m.paths.forEach(function (p, i) {
        var id = m.id + ':' + i, n = (counts.get(m.by) || 0) + 1, keys = p.map(songKey);
        counts.set(m.by, n);
        if (gone.has(m.by + id) || hide.has(id)) return;
        p.forEach(function (s, j) { if (s.log) out.log.push({ song: keys[j], after: j ? keys[j - 1] : '', step: j + 1, how: s.log, at: when(m.at), who: who.get(m.by).name }); });
        // Duplicate routes are logged but not listed. "again", on the path that had the first step, lets the people who pushed them take theirs back.
        var first = seen.get(JSON.stringify([keys[0], keys[1]]));
        if (!addSteps(steps, keys)) { if (first) first.again.push(Object.assign({ id: id, by: m.by }, first.songs.join('\n') === keys.join('\n') ? {} : { part: true })); return; }
        p.forEach(function (s, j) { var k = keys[j], hit = out.songs[k] = out.songs[k] || { id: k, title: s.title, artist: s.artist, album: '', mbid: '', addedAt: when(m.at) }; hit.album = hit.album || s.album; hit.mbid = hit.mbid || s.mbid; });
        var path = { id: id, again: [], name: who.get(m.by).name + ', path ' + n, by: m.by, who: who.get(m.by).name, color: who.get(m.by).color, createdAt: when(m.at), songs: keys };
        out.paths.push(path); keys.forEach(function (k, j) { var s = JSON.stringify([keys[j - 1], k]); if (j && !seen.has(s)) seen.set(s, path); });
      });
    });
    out.nextPath = out.paths.length + 1;
    return out;
  }
  function when(t) { var d = new Date(t); return isNaN(d) ? '' : d.toISOString(); }

  // order: 'title' = "Title - Artist", 'artist' = "Artist - Title"
  function parsePlaylist(text, order, web) {
    return text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean).map(function (raw) {
      var line = raw.replace(/^(\d{1,3}[.)]\s+|[-*•]\s+)/, '').trim();
      if (/^https?:\/\//i.test(line)) return { raw: raw, error: 'Links can’t be read' };
      var a, b, parts = line.split(/\t+|\s+[-–—]\s+/).map(function (x) { return x.trim(); }).filter(Boolean);
      if (parts.length > 1) {
        if (order === 'artist') { b = parts[0]; a = parts.slice(1).join(' - '); }
        else {
          var end = parts.length - 1;
          b = parts[end]; a = parts.slice(0, end).join(' - ');
        }
        return { raw: raw, song: { title: a, artist: b } };
      }
      var by = line.match(/^(.+)\s+by\s+(.+)$/i);
      if (by) return { raw: raw, song: { title: by[1], artist: by[2] } };
      var hits = Object.keys(web.songs).map(function (k) { return web.songs[k]; }).filter(function (s) { return norm(s.title) === norm(cleanTitle(line)); });
      return hits.length === 1 ? { raw: raw, song: hits[0] } : { raw: raw, error: 'Needs an artist' };
    });
  }

  function localSearch(web, q) {
    var terms = norm(q).split(' ').filter(Boolean);
    if (!terms.length) return [];
    var all = Object.assign({}, web.songs);
    web.draft.forEach(function (s) { all[s.id] = s; });
    return Object.keys(all).map(function (k) { return all[k]; }).filter(function (s) {
      var h = norm(s.title + ' ' + s.artist + ' ' + s.album);
      return terms.every(function (t) { return h.indexOf(t) >= 0; });
    }).sort(function (a, b) {
      return (norm(b.title).indexOf(terms[0]) === 0) - (norm(a.title).indexOf(terms[0]) === 0) || a.title.localeCompare(b.title);
    }).slice(0, 12);
  }

  function tokens(q) { return (q.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || []).slice(0, 12); }
  function mbQuery(q, wild) {
    var ts = tokens(q);
    var each = function (list, fields) {
      return list.map(function (t, i) {
        var v = wild && i === list.length - 1 && /^[\p{L}\p{N}]{2,}$/u.test(t) ? t + '*' : '"' + t + '"';
        return '(' + fields.map(function (f) { return f + ':' + v; }).join(' OR ') + ')';
      }).join(' AND ');
    };
    var main = '(' + each(ts, ['recording', 'artist']) + ')', by = q.match(/^(.+)\s+by\s+(.+)$/i);
    if (by && tokens(by[1]).length && tokens(by[2]).length) main = '(' + main + ' OR (' + each(tokens(by[1]), ['recording']) + ' AND ' + each(tokens(by[2]), ['artist']) + '))';
    return main + ' AND status:official AND NOT comment:(live OR karaoke OR instrumental)';
  }
  function rankResults(json, q) {
    var qs = new Set(norm(q).split(' ')), groups = new Map();
    (json.recordings || []).forEach(function (r) {
      if (!r.title || !r['artist-credit']) return;
      var artist = r['artist-credit'].map(function (c) { return c.name + (c.joinphrase || ''); }).join('');
      var s = { title: cleanTitle(r.title), artist: cleanArtist(artist), album: '', mbid: r.id }, k = songKey(s);
      var g = groups.get(k);
      if (!g) groups.set(k, g = { song: s, count: 0, albums: new Map() });
      (r.releases || []).forEach(function (x) {
        g.count++;
        var rg = x['release-group'] || {}, sec = (rg['secondary-types'] || []).length;
        var own = !(x['artist-credit'] || []).some(function (c) { return c.name === 'Various Artists'; });
        // Weight editions so the artist's own studio album beats compilations.
        var weight = (own ? 1 : 0.05) * (sec ? 0.1 : 1) * (rg['primary-type'] === 'Album' ? 1 : 0.4);
        var name = rg.title || x.title || '', al = g.albums.get(name);
        if (!al) g.albums.set(name, al = { name: name, n: 0 });
        al.n += weight;
      });
    });
    groups.forEach(function (g) {
      var best = Array.from(g.albums.values()).sort(function (a, b) { return b.n - a.n; })[0];
      if (best) g.song.album = best.name;
    });
    return Array.from(groups.values()).map(function (g) {
      var t = norm(g.song.title).split(' '), a = norm(g.song.artist).split(' ');
      var extraT = t.filter(function (x) { return !qs.has(x); }).length;
      var extraA = a.filter(function (x) { return !qs.has(x); }).length;
      var full = extraA === 0 ? 3 : 0;
      g.score = full - extraT * 1.5 - Math.min(extraA, 3) * 0.3 + Math.log2(1 + g.count) * 1.5;
      return g;
    }).sort(function (x, y) { return y.score - x.score; }).slice(0, 12).map(function (g) { return g.song; });
  }

  // Separate names in an artist credit: "REZZ × Subtronics", "REZZ, Subtronics".
  function artists(a) { return cleanArtist(a).split(/\s*[,;&×\/\0]\s*|\s+(?:and|x|with|vs\.?)\s+/i).filter(function (x) { return x.trim(); }).map(function (x) { return norm(x).replace(/^the /, ''); }); }
  // Best LRCLIB record for a song: same title, and the same artist or the same lead artist.
  // Returns null for no match, { instrumental: true }, or { lines, more }.
  function pickLyrics(records, song, max) {
    var key = songKey(song), title = key.split('|')[0], lead = artists(song.artist)[0];
    var same = (Array.isArray(records) ? records : []).map(function (r) {
      var k = songKey({ title: r.trackName, artist: r.artistName });
      return { r: r, rank: k === key ? 0 : k.split('|')[0] === title && artists(r.artistName).indexOf(lead) >= 0 ? 1 : 2 };
    }).filter(function (x) { return x.rank < 2; }).sort(function (a, b) { return a.rank - b.rank; });
    for (var i = 0; i < same.length; i++) {
      var text = same[i].r.plainLyrics || String(same[i].r.syncedLyrics || '').replace(/^\s*(\[[\d:.]+\]\s*)+/gm, '');
      var lines = text.split(/\r?\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l && !/^\[.*\]$/.test(l); });
      if (lines.length) return { lines: lines.slice(0, max), more: lines.length > max };
    }
    return same.some(function (x) { return x.r.instrumental; }) ? { instrumental: true } : null;
  }

  var api = { PROTOCOL: PROTOCOL, logMarks: logMarks, branchStart: branchStart, searchListings: searchListings, leadsIn: leadsIn, logCounts: logCounts, dropSongs: dropSongs, dateSongs: dateSongs, roomWeb: roomWeb, artists: artists, pickLyrics: pickLyrics, uid: uid, cleanTitle: cleanTitle, norm: norm, songKey: songKey, newWeb: newWeb, findSong: findSong, append: append, draftSteps: draftSteps, branches: branches, push: push, unusedSongs: unusedSongs, exportWeb: exportWeb, exportAll: exportAll, importText: importText, pushTo: pushTo, starterWeb: starterWeb, graph: graph, union: union, combine: combine, sameWeb: sameWeb, parsePlaylist: parsePlaylist, localSearch: localSearch, mbQuery: mbQuery, rankResults: rankResults };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Core = api;
})(typeof self !== 'undefined' ? self : this);
