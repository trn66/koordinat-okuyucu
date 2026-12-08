/* Koordinat ayrıştırma kuralları
 * - Sıra: Nokta adı, Y, X, (Z isteğe bağlı)
 * - Y: yDigits (varsayılan 6) tam hane, X: xDigits (varsayılan 7) tam hane
 * - Tam haneler arasındaki nokta/virgül (binlik ayırıcı) anlamsızdır, atılır
 * - Tam haneden sonraki rakamlar ondalıktır ve her zaman "." ile yazılır
 * - Satırdaki diğer yazılar/rakamlar (imza, sayfa no vb.) dikkate alınmaz
 * - Bir satırda birden çok nokta olabilir (iki sütunlu tablo): sütun sırasıyla dizilir
 */
(function (root) {
  'use strict';

  // Rakam ağırlıklı kelimelerde sık yapılan OCR karışıklıklarını düzelt
  const DIGIT_FIX = { O: '0', o: '0', D: '0', Q: '0', l: '1', I: '1', i: '1', '!': '1', S: '5', s: '5', B: '8', g: '9', q: '9', Z: '2', z: '2' };

  function fixDigits(s) {
    const digits = (s.match(/[0-9]/g) || []).length;
    if (digits < 4) return s;
    const numeric = (s.match(/[0-9.,]/g) || []).length;
    if (numeric / s.length < 0.75) return s;
    return s.replace(/[OoDQlIi!SsBgqZz]/g, (c) => DIGIT_FIX[c]);
  }

  // Koordinat adayı bilgisi
  function coordInfo(raw) {
    const c = fixDigits(raw).replace(/^[^0-9]+|[^0-9]+$/g, '');
    if (!c || !/^[0-9][0-9.,]*$/.test(c)) return null;
    if (/[.,]{2,}/.test(c)) return null;
    const D = c.replace(/[.,]/g, '');
    const lastSep = Math.max(c.lastIndexOf('.'), c.lastIndexOf(','));
    const L = lastSep < 0 ? null : c.slice(0, lastSep).replace(/[.,]/g, '').length;
    return { c, D, L, total: D.length, hasSep: lastSep >= 0 };
  }

  // 'strong' | 'weak' | null
  function coordType(info, digits) {
    if (!info || info.D[0] === '0') return null;
    if (info.total < digits) return null;
    if (info.L === digits || info.total === digits) return 'strong';
    if (!info.hasSep && info.total > digits) return 'weak';
    return null;
  }

  function coordValue(info, digits) {
    return info.D.slice(0, digits) + (info.D.length > digits ? '.' + info.D.slice(digits) : '');
  }

  function zValue(raw) {
    let c = fixDigits(raw).replace(/^[^0-9\-]+|[^0-9]+$/g, '');
    if (!/^-?\d{1,5}([.,]\d{1,4})?$/.test(c)) return null;
    return c.replace(',', '.');
  }

  function cleanName(raw) {
    return raw.replace(/^[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+|[^0-9A-Za-zÇĞİÖŞÜçğıöşü]+$/g, '');
  }

  /* tokens: [{t, conf, bbox}]  ->  { points: [...], unused: bool } */
  function parseTokens(tokensIn, opt) {
    const yd = opt.yDigits || 6, xd = opt.xDigits || 7, readZ = opt.readZ !== false;

    // Bölünmüş sayıları birleştir: "517" "065.820" -> "517065.820"
    const tokens = [];
    for (let k = 0; k < tokensIn.length; k++) {
      const a = tokensIn[k], b = tokensIn[k + 1];
      if (b) {
        const ia = coordInfo(a.t), ib = coordInfo(b.t);
        const capable = (i) => coordType(i, yd) === 'strong' || coordType(i, xd) === 'strong';
        if (ia && ib && !capable(ia) && !capable(ib) && /^\d{1,4}$/.test(ia.c)) {
          const m = coordInfo(a.t + b.t);
          if (capable(m)) {
            tokens.push({ t: a.t + b.t, conf: Math.min(a.conf, b.conf), bbox: union(a.bbox, b.bbox) });
            k++;
            continue;
          }
        }
      }
      tokens.push(a);
    }

    const n = tokens.length;
    const info = tokens.map((t) => coordInfo(t.t));
    const yT = info.map((i) => coordType(i, yd));
    const xT = info.map((i) => coordType(i, xd));
    const isPair = (k) => k + 1 < n && yT[k] && xT[k + 1] && !(xT[k] === 'strong' && yT[k] !== 'strong');

    const points = [];
    let lastUsed = -1, slot = 0, k = 0;
    const used = new Array(n).fill(false);
    while (k < n - 1) {
      if (!isPair(k)) { k++; continue; }
      const first = k - 1 > lastUsed ? k - 1 : k;
      let name = '';
      if (k - 1 > lastUsed) { name = cleanName(tokens[k - 1].t); used[k - 1] = true; }
      const y = coordValue(info[k], yd), x = coordValue(info[k + 1], xd);
      used[k] = used[k + 1] = true;
      let next = k + 2, z = '';
      if (readZ && next < n) {
        const zv = zValue(tokens[next].t);
        const nextIsName = isPair(next + 1);
        if (zv !== null && !nextIsName && !isPair(next)) { z = zv; used[next] = true; next++; }
      }
      const toks = tokens.slice(first, next);
      points.push({
        slot, name, y, x, z,
        conf: Math.min.apply(null, toks.map((t) => t.conf)),
        weak: yT[k] === 'weak' || xT[k + 1] === 'weak',
        bbox: toks.reduce((acc, t) => union(acc, t.bbox), null),
      });
      slot++;
      lastUsed = next - 1;
      k = next;
    }
    // Kullanılmamış uzun sayı varsa satır tam okunamamış demektir
    let unused = false;
    for (let j = 0; j < n; j++) if (!used[j] && info[j] && info[j].total >= Math.min(yd, xd)) unused = true;
    return { points, unused };
  }

  function union(a, b) {
    if (!a) return b || null;
    if (!b) return a;
    return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
  }

  function splitWords(words) {
    const out = [];
    for (const w of words) {
      for (const part of String(w.t).split(/[\s|\[\]{}]+/)) if (part) out.push({ t: part, conf: w.conf, bbox: w.bbox });
    }
    return out;
  }

  /* lines: [{text, bbox, words:[{t, conf, bbox}]}]
   * -> { points (sütun sırasıyla), failed: [{text, bbox}] } */
  function parseLines(lines, opt) {
    const all = [], failed = [];
    lines.forEach((ln, li) => {
      const toks = splitWords(ln.words && ln.words.length ? ln.words : [{ t: ln.text, conf: 100, bbox: ln.bbox }]);
      const r = parseTokens(toks, opt || {});
      r.points.forEach((p) => { p.line = li; all.push(p); });
      if (r.unused) failed.push({ text: ln.text.trim(), bbox: ln.bbox });
    });
    all.sort((a, b) => a.slot - b.slot || a.line - b.line);
    // Adların çoğu sayıysa, "S8" gibi harf karışmış adları sayıya çevir
    const numeric = all.filter((p) => /^\d+$/.test(p.name)).length;
    if (all.length >= 3 && numeric / all.length >= 0.6) {
      all.forEach((p) => {
        if (!/^\d+$/.test(p.name) && /\d/.test(p.name) && /^[0-9OoDQlIiSsBgqZz]+$/.test(p.name)) {
          p.name = p.name.replace(/[OoDQlIiSsBgqZz]/g, (c) => DIGIT_FIX[c]);
          p.conf = Math.min(p.conf, 60);
        }
      });
    }
    // "P1" gibi noktası düşmüş adlar, diğerleri "P.2" biçimindeyse düzelt
    const dotted = new Set();
    all.forEach((p) => { const m = /^([A-Za-z]+)\.\d+$/.exec(p.name); if (m) dotted.add(m[1]); });
    all.forEach((p) => {
      const m = /^([A-Za-z]+)(\d+)$/.exec(p.name);
      if (m && dotted.has(m[1])) p.name = m[1] + '.' + m[2];
    });
    return { points: all, failed };
  }

  // İki ayrı okumayı (aynı görüntünün iki farklı işlenişi) karşılaştır
  function mergeReads(A, B, opt) {
    const yd = (opt && opt.yDigits) || 6, xd = (opt && opt.xDigits) || 7;
    const ry = new RegExp('^[1-9]\\d{' + (yd - 1) + '}(\\.\\d+)?$'), rx = new RegExp('^[1-9]\\d{' + (xd - 1) + '}(\\.\\d+)?$');
    const valid = { name: (v) => !!v, y: (v) => ry.test(v), x: (v) => rx.test(v), z: () => true };
    const iou = (a, b) => {
      if (!a || !b) return 0;
      const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
      if (w <= 0 || h <= 0) return 0;
      const i = w * h, u = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i;
      return i / u;
    };
    const usedB = new Set(), out = [];
    A.points.forEach((a) => {
      let best = -1, bs = 0.25;
      B.points.forEach((b, j) => { if (usedB.has(j)) return; const s = iou(a.bbox, b.bbox) + (a.y === b.y ? 0.3 : 0) + (a.name === b.name ? 0.2 : 0); if (s > bs) { bs = s; best = j; } });
      const p = Object.assign({}, a);
      if (best < 0) { p.single = true; out.push(p); return; }
      usedB.add(best);
      const b = B.points[best];
      let differs = false;
      ['name', 'y', 'x', 'z'].forEach((f) => {
        if (a[f] === b[f]) return;
        differs = true;
        if (!valid[f](a[f]) && valid[f](b[f])) p[f] = b[f];
      });
      if (differs) p.alt = { name: b.name, y: b.y, x: b.x, z: b.z, name0: a.name, y0: a.y, x0: a.x, z0: a.z };
      out.push(p);
    });
    B.points.forEach((b, j) => { if (!usedB.has(j)) out.push(Object.assign({}, b, { single: true })); });
    out.sort((a, b) => a.slot - b.slot || (a.bbox && b.bbox ? a.bbox.y0 - b.bbox.y0 : 0));
    const failed = A.failed.filter((f) => !out.some((p) => iou(p.bbox, f.bbox) > 0.2));
    return { points: out, failed };
  }

  // Düz metinden (her satır bir satır) ayrıştırma — test ve yapıştırma için
  function parseText(text, opt) {
    const lines = text.split(/\r?\n/).filter((s) => s.trim()).map((s) => ({ text: s, words: s.trim().split(/\s+/).map((t) => ({ t, conf: 100 })) }));
    return parseLines(lines, opt);
  }

  // NCN satırı: "AD Y X Z " (Netcad örneğindeki gibi sonda boşluk, CRLF)
  function toNCN(points) {
    return points.map((p) => [p.name, p.y, p.x].concat(p.z ? [p.z] : []).join(' ') + ' ').join('\r\n') + '\r\n';
  }

  const api = { mergeReads, parseLines, parseText, parseTokens, toNCN, coordInfo, coordType, coordValue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.KoorParse = api;
})(typeof self !== 'undefined' ? self : this);
