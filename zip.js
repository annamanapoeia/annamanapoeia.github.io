/* Reads and writes .zip files in the browser. No libraries. */
(function (root) {
  'use strict';
  var MAX_FILES = 1000, MAX_BYTES = 200e6; // Unpacked limits, so a damaged or hostile file can't fill memory.
  var TABLE = new Uint32Array(256).map(function (_, n) { for (var i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
  function crc(b) { var c = -1; for (var i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; }
  function isZip(b) { return b.length > 21 && b[0] === 0x50 && b[1] === 0x4b && (b[2] === 3 && b[3] === 4 || b[2] === 5 && b[3] === 6); }

  // files: [{ name, text }]. Stored without compression, which every zip tool can open.
  function make(files) {
    var enc = new TextEncoder(), now = new Date(), parts = [], dir = [], at = 0, size = 0;
    var time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1, date = now.getFullYear() - 1980 << 9 | now.getMonth() + 1 << 5 | now.getDate();
    files.forEach(function (f) {
      var name = enc.encode(f.name), data = enc.encode(f.text), sum = crc(data);
      var head = function (central) {
        var o = central ? 46 : 30, b = new Uint8Array(o + name.length), v = new DataView(b.buffer), s = central ? 6 : 4;
        v.setUint32(0, central ? 0x02014b50 : 0x04034b50, true); if (central) v.setUint16(4, 20, true);
        [20, 0x800, 0, time, date].forEach(function (n, i) { v.setUint16(s + i * 2, n, true); });
        [sum, data.length, data.length].forEach(function (n, i) { v.setUint32(s + 10 + i * 4, n, true); });
        v.setUint16(s + 22, name.length, true); if (central) v.setUint32(42, at, true);
        b.set(name, o); return b;
      };
      var local = head(false), entry = head(true);
      parts.push(local, data); dir.push(entry); at += local.length + data.length; size += entry.length;
    });
    var end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
    return new Blob(parts.concat(dir, end.buffer), { type: 'application/zip' });
  }

  async function inflate(data, limit) {
    if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to open this .zip file.');
    var r = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), out = [], n = 0, x;
    while (!(x = await r.read()).done) { n += x.value.length; if (n > limit) { r.cancel().catch(function () {}); throw new Error('This .zip file is too large.'); } out.push(x.value); }
    return new Uint8Array(await new Blob(out).arrayBuffer());
  }
  // Returns [{ name, text }] for each .json or .txt file inside, in any folder.
  async function read(b) {
    var bad = new Error('This .zip file is damaged or incomplete.'), v = new DataView(b.buffer, b.byteOffset, b.byteLength), end = b.length - 22, out = [], left = MAX_BYTES;
    while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw bad;
    var count = v.getUint16(end + 10, true), p = v.getUint32(end + 16, true);
    if (count > MAX_FILES) throw new Error('This .zip file has too many files.');
    try {
      for (var i = 0; i < count; i++) {
        if (v.getUint32(p, true) !== 0x02014b50) throw bad;
        var flags = v.getUint16(p + 8, true), how = v.getUint16(p + 10, true), sum = v.getUint32(p + 16, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
        var name = new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)); p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
        // Skip folders, other kinds of files, and the hidden copies macOS adds.
        if (!/\.(json|txt)$/i.test(name) || /(^|\/)(__MACOSX\/|\.)/.test(name)) continue;
        if (flags & 1) throw new Error('This .zip file has a password. Remove it and try again.');
        if (how !== 0 && how !== 8) throw new Error('This .zip file uses a type of compression this site can’t open.');
        if (v.getUint32(at, true) !== 0x04034b50) throw bad;
        var from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(from, from + size);
        if (data.length !== size) throw bad;
        if (how === 8) data = await inflate(data, left);
        left -= data.length; if (left < 0) throw new Error('This .zip file is too large.');
        if (crc(data) !== sum) throw bad;
        out.push({ name: name.split('/').pop(), text: new TextDecoder().decode(data) });
      }
    } catch (e) { throw e instanceof RangeError || e instanceof TypeError ? bad : e; }
    return out;
  }
  var api = { isZip: isZip, make: make, read: read };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Zip = api;
})(this);
