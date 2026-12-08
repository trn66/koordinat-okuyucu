/* Koordinat Okuyucu — ortak çekirdek (telefon ve bilgisayar sürümü birlikte kullanır)
 * Resim düzeltme, tablo çizgisi silme, yazı tanıma (iki okuma), PDF yazı katmanı, kontroller.
 * Gerekli: lib/tesseract.min.js, parse.js (KoorParse)
 */
(function (root) {
  'use strict';
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ---------- kontroller ----------
  const reY = (s) => new RegExp('^[1-9]\\d{' + (s.yDigits - 1) + '}(\\.\\d+)?$');
  const reX = (s) => new RegExp('^[1-9]\\d{' + (s.xDigits - 1) + '}(\\.\\d+)?$');
  const reZ = /^-?\d+(\.\d+)?$/;

  // Her noktaya _st ('', 'warn', 'bad') ve _why (açıklama) yazar
  function check(points, settings) {
    const ry = reY(settings), rx = reX(settings);
    const names = new Map();
    points.forEach((p) => names.set(p.name, (names.get(p.name) || 0) + 1));
    const xy = points.map((p) => (ry.test(p.y) && rx.test(p.x) ? [parseFloat(p.y), parseFloat(p.x)] : null));
    const steps = [];
    for (let i = 0; i + 1 < xy.length; i++) if (xy[i] && xy[i + 1]) steps.push(dist(xy[i], xy[i + 1]));
    steps.sort((a, b) => a - b);
    const med = steps.length ? steps[steps.length >> 1] : 0;
    const lim = Math.max(med * 8, 200);
    points.forEach((p, i) => {
      const bad = [], warn = [];
      if (!p.name) bad.push('nokta adı yok');
      if (!ry.test(p.y)) bad.push('Y ' + settings.yDigits + ' haneli değil');
      if (!rx.test(p.x)) bad.push('X ' + settings.xDigits + ' haneli değil');
      if (p.z && !reZ.test(p.z)) bad.push('Z hatalı');
      if (p.name && names.get(p.name) > 1) warn.push('aynı ad tekrar ediyor');
      if (p.alt) warn.push('iki okuma farklı');
      if (p.single) warn.push('yalnız bir okumada bulundu');
      if (xy[i] && steps.length >= 3) {
        const a = xy[i - 1], b = xy[i + 1];
        const far = (q) => q && dist(q, xy[i]) > lim;
        if ((a && b && far(a) && far(b) && dist(a, b) <= lim) || (!a && b && far(b) && xy[i + 2] && dist(b, xy[i + 2]) <= lim) || (!b && a && far(a) && xy[i - 2] && dist(a, xy[i - 2]) <= lim))
          warn.push('konum diğerlerinden çok uzak');
      }
      p._st = bad.length ? 'bad' : warn.length && !p.ok ? 'warn' : '';
      p._why = bad.concat(p.ok ? [] : warn).join(', ');
    });
  }

  // İki okuma farklıysa, komşu noktaların arasına daha iyi oturanı seç
  function pickByNeighbors(list) {
    const xy = (o) => { const y = parseFloat(o.y), x = parseFloat(o.x); return isFinite(y) && isFinite(x) ? [y, x] : null; };
    list.forEach((p, i) => {
      if (!p.alt) return;
      const prev = list[i - 1] && xy(list[i - 1]), next = list[i + 1] && xy(list[i + 1]);
      if (!prev && !next) return;
      const a = { name: p.name, y: p.y, x: p.x, z: p.z }, b = { name: p.alt.name, y: p.alt.y, x: p.alt.x, z: p.alt.z };
      const cost = (o) => { const q = xy(o); if (!q) return Infinity; return (prev ? dist(prev, q) : 0) + (next ? dist(q, next) : 0); };
      if (cost(b) < cost(a) * 0.5) {
        Object.assign(p, b);
        p.alt = { name: b.name, y: b.y, x: b.x, z: b.z, name0: a.name, y0: a.y, x0: a.x, z0: a.z };
      }
    });
  }

  // alt: diğer okuma; o anki değerlerle aynıysa ilk okumayı döndürür
  function otherRead(p, cur) {
    const a = p.alt; if (!a) return null;
    const same = cur.name === a.name && cur.y === a.y && cur.x === a.x && (cur.z || '') === (a.z || '');
    return same ? { name: a.name0, y: a.y0, x: a.x0, z: a.z0 } : { name: a.name, y: a.y, x: a.x, z: a.z };
  }

  // ---------- resim yükleme ----------
  async function loadImage(file, maxSide) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
    }
    const w = bmp.width, h = bmp.height, s = Math.min(1, (maxSide || 4200) / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
  function rotate90(src) {
    const c = document.createElement('canvas'); c.width = src.height; c.height = src.width;
    const g = c.getContext('2d', { willReadFrequently: true }); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
    return c;
  }
  // döndürmede bölge köşelerini de çevir
  function rotateQuad(q, oldH) { const r = q.map((p) => ({ x: oldH - p.y, y: p.x })); return [r[3], r[0], r[1], r[2]]; }

  // ---------- perspektif düzeltme ----------
  function homography(from, to) {
    const A = [], B = [];
    for (let i = 0; i < 4; i++) {
      const { x, y } = from[i], u = to[i].x, v = to[i].y;
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
    }
    const h = solve(A, B); h.push(1); return h;
  }
  function solve(A, B) {
    const n = B.length;
    for (let i = 0; i < n; i++) {
      let m = i; for (let k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[m][i])) m = k;
      [A[i], A[m]] = [A[m], A[i]]; [B[i], B[m]] = [B[m], B[i]];
      for (let k = i + 1; k < n; k++) { const f = A[k][i] / A[i][i]; for (let j = i; j < n; j++) A[k][j] -= f * A[i][j]; B[k] -= f * B[i]; }
    }
    const x = new Array(n);
    for (let i = n - 1; i >= 0; i--) { let s = B[i]; for (let j = i + 1; j < n; j++) s -= A[i][j] * x[j]; x[i] = s / A[i][i]; }
    return x;
  }

  const TEXT_H = 34; // okuma için hedef rakam yüksekliği (piksel)
  // Seçili dörtgeni düz dikdörtgene çevirir; iki okuma için iki görüntü döndürür
  function warp(src, q) {
    const L = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const w0 = Math.max(L(q[0], q[1]), L(q[3], q[2])), h0 = Math.max(L(q[0], q[3]), L(q[1], q[2]));
    // önce küçük bir ön izlemeyle yazı boyunu ölç, sonra yazıyı hedef boya getirecek ölçekle düzelt
    let s0 = clamp(1400 / w0, 0.4, 4);
    if (w0 * h0 * s0 * s0 > 3e6) s0 = Math.sqrt(3e6 / (w0 * h0));
    const pre = warpGray(src, q, s0);
    const pink = binarize(pre.out, pre.W, pre.H);
    removeLines(pink, pre.W, pre.H);
    const th = textHeight(pink, pre.W, pre.H);
    let s = th ? s0 * TEXT_H / th : clamp(2000 / w0, 0.6, 3.5);
    s = clamp(s, 0.4, 5);
    if (w0 * h0 * s * s > 9e6) s = Math.sqrt(9e6 / (w0 * h0));
    const g = warpGray(src, q, s);
    return finish(g.out, g.W, g.H, g.hist);
  }
  // rakam yüksekliği: ufak lekeler hariç dikey koşuların %90'lık değeri
  function textHeight(ink, W, H) {
    const hist = new Uint32Array(H + 1);
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = 0; y <= H; y++) {
        if (y < H && ink[y * W + x]) run++;
        else { if (run >= 3) hist[run]++; run = 0; }
      }
    }
    let tot = 0; for (let i = 0; i <= H; i++) tot += hist[i];
    if (tot < 50) return 0;
    let acc = 0;
    for (let i = 0; i <= H; i++) { acc += hist[i]; if (acc >= tot * 0.9) return i; }
    return 0;
  }
  function warpGray(src, q, s) {
    const L = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const w0 = Math.max(L(q[0], q[1]), L(q[3], q[2])), h0 = Math.max(L(q[0], q[3]), L(q[1], q[2]));
    const W = Math.max(8, Math.round(w0 * s)), H = Math.max(8, Math.round(h0 * s));
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    const bx = Math.max(0, Math.floor(Math.min.apply(null, xs))), by = Math.max(0, Math.floor(Math.min.apply(null, ys)));
    const bw = Math.min(src.width, Math.ceil(Math.max.apply(null, xs)) + 1) - bx, bh = Math.min(src.height, Math.ceil(Math.max.apply(null, ys)) + 1) - by;
    const sd = src.getContext('2d', { willReadFrequently: true }).getImageData(bx, by, bw, bh).data;
    const gray = new Float32Array(bw * bh);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = 0.299 * sd[j] + 0.587 * sd[j + 1] + 0.114 * sd[j + 2];
    const h = homography([{ x: 0, y: 0 }, { x: W, y: 0 }, { x: W, y: H }, { x: 0, y: H }], q.map((p) => ({ x: p.x - bx, y: p.y - by })));
    const out = new Uint8ClampedArray(W * H);
    const hist = new Uint32Array(256);
    for (let v = 0; v < H; v++) {
      for (let u = 0; u < W; u++) {
        const d = h[6] * u + h[7] * v + 1;
        const x = (h[0] * u + h[1] * v + h[2]) / d, y = (h[3] * u + h[4] * v + h[5]) / d;
        const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
        let g = 255;
        if (x0 >= 0 && y0 >= 0 && x0 + 1 < bw && y0 + 1 < bh) {
          const i = y0 * bw + x0;
          g = (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + bw] * (1 - fx) + gray[i + bw + 1] * fx) * fy;
        }
        out[v * W + u] = g; hist[out[v * W + u]]++;
      }
    }
    return { out, W, H, hist };
  }
  function finish(out, W, H, hist) {
    const ink = binarize(out, W, H);
    const kill = removeLines(ink, W, H);
    const N = W * H;
    // 2. okuma için: gri, kontrastı gerilmiş, çizgileri silinmiş görüntü
    let lo = 0, hi = 255, acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > N * 0.01) { lo = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > N * 0.01) { hi = i; break; } }
    if (hi - lo < 20) { lo = 0; hi = 255; }
    const k = 255 / (hi - lo);
    const mk = (fn) => {
      const c = document.createElement('canvas'); c.width = W; c.height = H;
      const g = c.getContext('2d'), id = g.createImageData(W, H), dd = id.data;
      for (let i = 0, j = 0; i < N; i++, j += 4) { const val = fn(i); dd[j] = dd[j + 1] = dd[j + 2] = val; dd[j + 3] = 255; }
      g.putImageData(id, 0, 0);
      return c;
    };
    return {
      bin: mk((i) => (ink[i] ? 0 : 255)),
      gray: mk((i) => (kill[i] ? 255 : (out[i] - lo) * k)),
    };
  }

  // Yerel ortalamaya göre siyah-beyaz yap (gölge ve ışık farkını yok eder)
  function binarize(gray, W, H) {
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) { row += gray[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; }
    }
    const r = clamp(Math.round(Math.max(W, H) / 70), 10, 60);
    const ink = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1);
        const m = (I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0]) / ((x1 - x0) * (y1 - y0));
        const v = gray[y * W + x];
        ink[y * W + x] = v < m - Math.max(10, m * 0.12) ? 1 : 0;
      }
    }
    return ink;
  }

  // Tablo çizgilerini sil: yazı yüksekliğinden çok uzun yatay/dikey koyu şeritler
  function removeLines(ink, W, H) {
    const kill = new Uint8Array(W * H);
    const hLim = Math.max(60, Math.round(W * 0.05));
    for (let y = 0; y < H; y++) {
      let s = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && ink[y * W + x];
        if (on && s < 0) s = x;
        if (!on && s >= 0) { if (x - s >= hLim) for (let k = s; k < x; k++) kill[y * W + k] = 1; s = -1; }
      }
    }
    const hist = new Uint32Array(H + 1);
    for (let x = 0; x < W; x++) {
      let run = 0;
      for (let y = 0; y <= H; y++) {
        if (y < H && ink[y * W + x] && !kill[y * W + x]) run++;
        else { if (run >= 3) hist[run]++; run = 0; }
      }
    }
    let tot = 0; for (let i = 0; i <= H; i++) tot += hist[i];
    let acc = 0, med = 20;
    for (let i = 0; i <= H; i++) { acc += hist[i]; if (acc >= tot * 0.97) { med = i; break; } }
    const vLim = Math.max(16, Math.round(med * 1.7));
    for (let x = 0; x < W; x++) {
      let s = -1;
      for (let y = 0; y <= H; y++) {
        const on = y < H && ink[y * W + x];
        if (on && s < 0) s = y;
        if (!on && s >= 0) { if (y - s >= vLim) for (let k = s; k < y; k++) kill[k * W + x] = 1; s = -1; }
      }
    }
    const wide = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (!kill[i]) continue;
      const x = i % W, y = (i / W) | 0;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < W && yy < H) { wide[yy * W + xx] = 1; if (Math.abs(dx) <= 1 && Math.abs(dy) <= 1) ink[yy * W + xx] = 0; }
      }
    }
    return wide;
  }

  // ---------- yazı tanıma ----------
  let workerP = null, progressCb = null;
  function getWorker() {
    if (!workerP) {
      const base = new URL('lib/', location.href).href;
      workerP = Tesseract.createWorker('eng', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base + 'core',
        langPath: base + 'lang',
        gzip: true,
        logger: (m) => progressCb && progressCb(m),
      }).then(async (w) => {
        await w.setParameters({
          tessedit_pageseg_mode: '6',
          preserve_interword_spaces: '1',
          tessedit_char_whitelist: '0123456789.,/-_ ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz|',
        });
        return w;
      }).catch((e) => { workerP = null; throw e; });
    }
    return workerP;
  }
  function warmOcr() { getWorker().catch(() => {}); }

  // Görüntünün bir kutusunu küçük resim (dataURL) olarak kes
  function snap(canvas, b, maxW) {
    if (!b) return null;
    const pad = Math.round((b.y1 - b.y0) * 0.35) + 4;
    const x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad), x1 = Math.min(canvas.width, b.x1 + pad), y1 = Math.min(canvas.height, b.y1 + pad);
    const w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return null;
    const s = Math.min(1, (maxW || 900) / w, 80 / h);
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(canvas, x0, y0, w, h, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }

  /* Bir bölgeyi oku. onProgress(oran 0..1, yazı)
   * -> { points: [{name,y,x,z,alt,single,img}], failed: [{text,img}] } */
  async function readRegion(src, q, settings, onProgress) {
    const prog = onProgress || (() => {});
    prog(0, 'Yazı tanıma hazırlanıyor…');
    const w = await getWorker();
    let phase = 0;
    progressCb = (m) => { if (m.status === 'recognizing text') prog(0.1 + 0.45 * (phase + m.progress), 'Okunuyor…'); };
    prog(0.05, 'Resim düzeltiliyor…');
    await new Promise((r) => setTimeout(r, 20));
    const img = warp(src, q);
    const ocr = async (canvas) => {
      const { data } = await w.recognize(canvas, {}, { blocks: true });
      const lines = [];
      (data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((pa) => (pa.lines || []).forEach((ln) => {
        lines.push({ text: ln.text, bbox: ln.bbox, words: (ln.words || []).map((wd) => ({ t: wd.text, conf: wd.confidence, bbox: wd.bbox })) });
      })));
      return KoorParse.parseLines(lines, settings);
    };
    const A = await ocr(img.bin); phase = 1;
    const B = await ocr(img.gray); progressCb = null;
    const r = KoorParse.mergeReads(A, B, settings);
    prog(1, 'Bitti');
    return {
      points: r.points.map((p) => ({ name: p.name, y: p.y, x: p.x, z: p.z, alt: p.alt || null, single: !!p.single, img: snap(img.gray, p.bbox) })),
      failed: r.failed.map((f) => ({ text: f.text, img: snap(img.gray, f.bbox) })),
    };
  }

  /* PDF yazı katmanından oku (taranmamış, gerçek yazılı PDF'ler için — kesin doğru)
   * items: [{str, x0,y0,x1,y1}] (src piksel koordinatı). Bölge içinde yazı yoksa null döner. */
  function readTextItems(items, q, settings, src) {
    const inQ = (x, y) => {
      let c = false;
      for (let i = 0, j = 3; i < 4; j = i++) {
        const a = q[i], b = q[j];
        if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
      }
      return c;
    };
    const sel = items.filter((it) => it.str.trim() && inQ((it.x0 + it.x1) / 2, (it.y0 + it.y1) / 2));
    if (!sel.some((it) => /\d{4}/.test(it.str))) return null;
    sel.sort((a, b) => (a.y0 + a.y1) / 2 - (b.y0 + b.y1) / 2);
    const lines = [];
    sel.forEach((it) => {
      const cy = (it.y0 + it.y1) / 2, h = it.y1 - it.y0;
      const ln = lines.find((l) => Math.abs(l.cy - cy) < Math.max(h, l.h) * 0.5);
      if (ln) { ln.items.push(it); ln.cy = (ln.cy * (ln.items.length - 1) + cy) / ln.items.length; }
      else lines.push({ cy, h, items: [it] });
    });
    const plines = lines.map((l) => {
      l.items.sort((a, b) => a.x0 - b.x0);
      const words = [];
      l.items.forEach((it) => {
        const parts = it.str.split(/\s+/).filter(Boolean);
        parts.forEach((t) => words.push({ t, conf: 100, bbox: { x0: it.x0, y0: it.y0, x1: it.x1, y1: it.y1 } }));
      });
      const bbox = l.items.reduce((a, it) => ({ x0: Math.min(a.x0, it.x0), y0: Math.min(a.y0, it.y0), x1: Math.max(a.x1, it.x1), y1: Math.max(a.y1, it.y1) }), { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 });
      return { text: words.map((w) => w.t).join(' '), bbox, words };
    });
    const r = KoorParse.parseLines(plines, settings);
    return {
      points: r.points.map((p) => ({ name: p.name, y: p.y, x: p.x, z: p.z, alt: null, single: false, img: src ? snap(src, p.bbox, 1200) : null })),
      failed: r.failed.map((f) => ({ text: f.text, img: src ? snap(src, f.bbox, 1200) : null })),
    };
  }

  root.KoorCore = {
    check, pickByNeighbors, otherRead, reY, reX, reZ, dist, clamp,
    loadImage, rotate90, rotateQuad, warp, getWorker, warmOcr, snap, readRegion, readTextItems,
  };
})(typeof self !== 'undefined' ? self : this);
