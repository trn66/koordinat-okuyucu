/* Koordinat Okuyucu — bilgisayar sürümü (resim/PDF, fareyle bölge, TXT + NCN kayıt) */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const C = KoorCore, clamp = C.clamp;
  const LS = { points: 'kod.points', name: 'kod.name', set: 'kod.settings' };

  // ---------- durum ----------
  let settings = Object.assign({ yDigits: 6, xDigits: 7, readZ: true }, load(LS.set, {}));
  let points = load(LS.points, []);
  const snaps = new Map();
  let lastFailed = [], selRow = -1;
  let batchNo = points.reduce((m, p) => Math.max(m, p.batch || 0), 0);
  let idSeq = points.reduce((m, p) => Math.max(m, p.id || 0), 0);

  function load(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function persist() {
    localStorage.setItem(LS.points, JSON.stringify(points.map((p) => { const o = Object.assign({}, p); delete o._st; delete o._why; return o; })));
    localStorage.setItem(LS.set, JSON.stringify(settings));
    localStorage.setItem(LS.name, $('fileName').value);
  }

  let toastT;
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms || 3000);
  }
  function busy(on, txt, p) {
    $('busy').hidden = !on;
    if (txt) $('busyTxt').textContent = txt;
    if (p != null) $('busyBar').style.width = Math.round(Math.min(1, p) * 100) + '%';
  }

  // ---------- tablo ----------
  const norm = (s) => String(s).trim().replace(',', '.').replace(/\s/g, '');
  function render() {
    C.check(points, settings);
    const only = $('onlyWarn').checked;
    const nWarn = points.filter((p) => p._st).length;
    $('count').textContent = points.length;
    $('warnCount').textContent = nWarn ? '· ' + nWarn + ' kontrol edilmeli' : '';
    $('empty').hidden = points.length > 0;
    const frag = document.createDocumentFragment();
    points.forEach((p, i) => {
      if (only && !p._st) return;
      const tr = document.createElement('tr');
      tr.dataset.i = i;
      tr.innerHTML = '<td class="no"></td><td class="nm"><input data-f="name"></td><td class="y"><input data-f="y"></td><td class="x"><input data-f="x"></td><td class="z"><input data-f="z"></td><td class="del"><button title="Satırı sil">×</button></td>';
      tr.querySelector('.no').textContent = i + 1;
      tr.querySelectorAll('input').forEach((inp) => { inp.value = p[inp.dataset.f] || ''; });
      frag.appendChild(tr);
    });
    $('tbody').replaceChildren(frag);
    paint();
    persist();
  }
  // satır renklerini ve uyarıları güncelle (yeniden çizmeden; odak kaybolmasın)
  function paint() {
    C.check(points, settings);
    const ry = C.reY(settings), rx = C.reX(settings);
    $('tbody').querySelectorAll('tr').forEach((tr) => {
      const p = points[+tr.dataset.i]; if (!p) return;
      tr.className = (p._st || '') + (+tr.dataset.i === selRow ? ' sel' : '');
      tr.title = p._why || '';
      tr.querySelector('[data-f=y]').classList.toggle('err', !ry.test(p.y));
      tr.querySelector('[data-f=x]').classList.toggle('err', !rx.test(p.x));
      tr.querySelector('[data-f=name]').classList.toggle('err', !p.name);
    });
    const nWarn = points.filter((p) => p._st).length;
    $('warnCount').textContent = nWarn ? '· ' + nWarn + ' kontrol edilmeli' : '';
    showPreview();
  }
  $('tbody').addEventListener('input', (e) => {
    const inp = e.target.closest('input'); if (!inp) return;
    const p = points[+inp.closest('tr').dataset.i];
    p[inp.dataset.f] = inp.dataset.f === 'name' ? inp.value.trim() : norm(inp.value);
    p.ok = true; p.alt = null; p.single = false;
    paint(); persist();
  });
  $('tbody').addEventListener('focusin', (e) => { const tr = e.target.closest('tr'); if (tr) select(+tr.dataset.i); });
  $('tbody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr'); if (!tr) return;
    if (e.target.closest('.del button')) { points.splice(+tr.dataset.i, 1); selRow = -1; render(); return; }
    select(+tr.dataset.i);
  });
  $('tbody').addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const inp = e.target.closest('input'); if (!inp) return;
    const tr = inp.closest('tr'), next = e.key === 'ArrowUp' ? tr.previousElementSibling : tr.nextElementSibling;
    if (next) { e.preventDefault(); next.querySelector('[data-f=' + inp.dataset.f + ']').focus(); }
  });
  function select(i) {
    if (selRow === i) return;
    selRow = i;
    $('tbody').querySelectorAll('tr').forEach((tr) => tr.classList.toggle('sel', +tr.dataset.i === i));
    showPreview();
  }
  function showPreview() {
    const p = points[selRow];
    if (!p) { $('preview').hidden = true; return; }
    const img = snaps.get(p.id);
    const o = C.otherRead(p, p);
    $('preview').hidden = !img && !p._why && !o;
    $('pvImg').hidden = !img; if (img) $('pvImg').src = img;
    $('pvWhy').textContent = (selRow + 1) + '. satır' + (p._why ? ' — ' + p._why : '');
    $('pvAlt').hidden = !o;
    if (o) $('pvAltTxt').textContent = [o.name, o.y, o.x, o.z].filter((v) => v).join('  ');
  }
  $('pvAltUse').onclick = () => {
    const p = points[selRow]; const o = p && C.otherRead(p, p); if (!o) return;
    const cur = { name: p.name, y: p.y, x: p.x, z: p.z };
    Object.assign(p, o);
    p.alt = { name: o.name, y: o.y, x: o.x, z: o.z, name0: cur.name, y0: cur.y, x0: cur.x, z0: cur.z };
    p.ok = true;   // kullanıcı seçti: onaylı say (geri almak için "Diğer okuma" yine görünür)
    render();
  };
  $('onlyWarn').addEventListener('change', render);

  function renderFailed() {
    $('failedBox').hidden = !lastFailed.length;
    const box = $('failedList'); box.replaceChildren();
    lastFailed.forEach((f) => {
      const d = document.createElement('div'); d.className = 'fl';
      if (f.img) { const im = new Image(); im.src = f.img; d.appendChild(im); }
      const c = document.createElement('code'); c.textContent = f.text; d.appendChild(c);
      const b = document.createElement('button'); b.className = 'link'; b.textContent = 'satır olarak ekle';
      b.onclick = () => { addRow(f.img); lastFailed = lastFailed.filter((x) => x !== f); renderFailed(); };
      d.appendChild(document.createTextNode(' ')); d.appendChild(b);
      box.appendChild(d);
    });
  }
  $('btnFailedClose').onclick = () => { lastFailed = []; renderFailed(); };

  function addRow(img) {
    const p = { id: ++idSeq, name: '', y: '', x: '', z: '', batch: batchNo, ok: true };
    points.push(p); if (img) snaps.set(p.id, img);
    selRow = points.length - 1; $('onlyWarn').checked = false; render();
    const tr = $('tbody').lastElementChild; if (tr) { tr.scrollIntoView({ block: 'nearest' }); tr.querySelector('input').focus(); }
  }
  $('btnAdd').onclick = () => addRow(null);
  $('btnUndo').onclick = () => {
    if (!points.length) return;
    const b = Math.max.apply(null, points.map((p) => p.batch || 0));
    const n = points.filter((p) => (p.batch || 0) === b).length;
    if (!confirm('Son okumadaki ' + n + ' nokta silinsin mi?')) return;
    points = points.filter((p) => (p.batch || 0) !== b); selRow = -1; render();
  };
  $('btnClear').onclick = () => {
    if (!points.length || !confirm('Listedeki ' + points.length + ' nokta silinsin mi?')) return;
    points = []; snaps.clear(); lastFailed = []; selRow = -1; renderFailed(); render();
  };

  // ---------- ayarlar ----------
  $('btnSettings').onclick = () => { $('stY').value = settings.yDigits; $('stX').value = settings.xDigits; $('stZ').checked = settings.readZ; $('settings').hidden = false; };
  $('stOk').onclick = () => {
    const c = (v, d) => Math.min(9, Math.max(3, parseInt(v, 10) || d));
    settings.yDigits = c($('stY').value, 6); settings.xDigits = c($('stX').value, 7); settings.readZ = $('stZ').checked;
    $('settings').hidden = true; render();
  };

  // ---------- kayıt: önce TXT, sonra NCN ----------
  let dirHandle = null;
  const idb = (mode, fn) => new Promise((res, rej) => {
    const rq = indexedDB.open('koordinat', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore('kv');
    rq.onsuccess = () => { const tx = rq.result.transaction('kv', mode); const r = fn(tx.objectStore('kv')); tx.oncomplete = () => res(r && r.result); tx.onerror = () => rej(tx.error); };
    rq.onerror = () => rej(rq.error);
  });
  idb('readonly', (s) => s.get('dir')).then((h) => { if (h) { dirHandle = h; $('dirName').textContent = h.name; } }).catch(() => {});
  async function chooseDir() {
    dirHandle = await window.showDirectoryPicker({ id: 'koordinat', mode: 'readwrite' });
    $('dirName').textContent = dirHandle.name;
    idb('readwrite', (s) => s.put(dirHandle, 'dir')).catch(() => {});
  }
  $('btnDir').onclick = async () => {
    if (!window.showDirectoryPicker) { toast('Bu tarayıcı klasör seçmeyi desteklemiyor; dosyalar İndirilenler klasörüne kaydedilir.'); return; }
    try { await chooseDir(); } catch (e) { /* vazgeçildi */ }
  };
  function baseName() {
    const n = $('fileName').value.trim().replace(/\.(ncn|txt)$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
    $('fileName').classList.toggle('err', !n);
    return n;
  }
  $('fileName').addEventListener('input', () => { $('fileName').classList.remove('err'); persist(); });

  async function save() {
    const base = baseName();
    if (!base) { toast('Önce dosya adını yazın'); $('fileName').focus(); return; }
    if (!points.length) { toast('Listede nokta yok'); return; }
    C.check(points, settings);
    const bad = points.filter((p) => p._st === 'bad').length;
    if (bad && !confirm(bad + ' satırda hata var (kırmızı). Yine de kaydedilsin mi?')) return;
    const text = KoorParse.toNCN(points);
    const names = [base + '.txt', base + '.ncn'];
    if (window.showDirectoryPicker) {
      try {
        if (!dirHandle) await chooseDir();
        if ((await dirHandle.queryPermission({ mode: 'readwrite' })) !== 'granted' &&
            (await dirHandle.requestPermission({ mode: 'readwrite' })) !== 'granted') throw new Error('izin verilmedi');
        const exists = [];
        for (const n of names) { try { await dirHandle.getFileHandle(n); exists.push(n); } catch (e) { /* yok */ } }
        if (exists.length && !confirm(exists.join(' ve ') + ' zaten var. Üzerine yazılsın mı?')) return;
        for (const n of names) {           // sıra: önce .txt, sonra .ncn
          const fh = await dirHandle.getFileHandle(n, { create: true });
          const w = await fh.createWritable(); await w.write(text); await w.close();
        }
        toast('Kaydedildi: ' + dirHandle.name + '\\' + names[0] + ' ve ' + names[1], 4500);
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return;
        console.warn(e);
        toast('Klasöre yazılamadı, İndirilenler klasörüne kaydediliyor…');
      }
    }
    for (const n of names) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' })); a.download = n;
      document.body.appendChild(a); a.click(); a.remove();
      await new Promise((r) => setTimeout(r, 500));
    }
    toast(names[0] + ' ve ' + names[1] + ' İndirilenler klasörüne kaydedildi', 4500);
  }
  $('btnSave').onclick = save;

  // ---------- dosya açma (resim / PDF) ----------
  let pdf = null, pdfjs = null, pageNo = 1, pageCount = 1, fileKey = '';
  const pages = new Map();   // sayfa no -> { src, items, quads, read:Set }
  let page = null;           // geçerli sayfa

  async function openFile(f) {
    if (!f) return;
    busy(true, 'Dosya açılıyor…', 0.1);
    try {
      pages.clear(); pdf = null; fileKey = f.name;
      if (/\.pdf$/i.test(f.name) || f.type === 'application/pdf') {
        if (!pdfjs) {
          pdfjs = await import(new URL('lib/pdf/pdf.min.mjs', location.href).href);
          pdfjs.GlobalWorkerOptions.workerSrc = new URL('lib/pdf/pdf.worker.min.mjs', location.href).href;
        }
        pdf = await pdfjs.getDocument({
          data: new Uint8Array(await f.arrayBuffer()),
          wasmUrl: new URL('lib/pdf/wasm/', location.href).href,
          standardFontDataUrl: new URL('lib/pdf/standard_fonts/', location.href).href,
        }).promise;
        pageCount = pdf.numPages;
      } else {
        pageCount = 1;
        pages.set(1, { src: await C.loadImage(f, 6000), items: [], quads: [], read: new Set() });
      }
      await showPage(1);
      C.warmOcr();
    } catch (e) {
      console.error(e);
      toast('Dosya açılamadı: ' + (e.message || e), 5000);
    }
    busy(false);
  }
  async function renderPdfPage(n) {
    const pg = await pdf.getPage(n);
    const v1 = pg.getViewport({ scale: 1 });
    const scale = Math.min(4, 5000 / Math.max(v1.width, v1.height));
    const vp = pg.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp, canvas: c }).promise;
    // gerçek yazı katmanı varsa konumlarıyla al (taranmış PDF'lerde boş olur)
    const items = [];
    try {
      const tc = await pg.getTextContent();
      tc.items.forEach((it) => {
        if (!it.str || !it.str.trim()) return;
        const t = pdfjs.Util.transform(vp.transform, it.transform);
        const h = Math.hypot(t[2], t[3]) || 10;
        items.push({ str: it.str, x0: t[4], y0: t[5] - h, x1: t[4] + it.width * scale, y1: t[5] });
      });
    } catch (e) { /* yazı katmanı yok */ }
    return { src: c, items, quads: [], read: new Set() };
  }
  async function showPage(n) {
    n = clamp(n, 1, pageCount);
    if (!pages.has(n)) {
      busy(true, 'Sayfa ' + n + ' hazırlanıyor…', 0.5);
      pages.set(n, await renderPdfPage(n));
      busy(false);
    }
    pageNo = n; page = pages.get(n); sel = page.quads.length - 1;
    $('pageNav').hidden = pageCount < 2;
    $('pgInfo').textContent = n + ' / ' + pageCount;
    $('drop').hidden = true; $('hint').hidden = false;
    fit(); draw();
  }
  $('inFile').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; openFile(f); });
  $('pgPrev').onclick = () => pdf && showPage(pageNo - 1);
  $('pgNext').onclick = () => pdf && showPage(pageNo + 1);
  const viewer = $('viewer');
  viewer.addEventListener('dragover', (e) => { e.preventDefault(); $('drop').hidden = false; $('drop').classList.add('over'); });
  viewer.addEventListener('dragleave', () => { $('drop').classList.remove('over'); if (page) $('drop').hidden = true; });
  viewer.addEventListener('drop', (e) => { e.preventDefault(); $('drop').classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) openFile(f); else if (page) $('drop').hidden = true; });

  // ---------- görüntüleyici ve fareyle bölge seçimi ----------
  const cv = $('cv'), ctx = cv.getContext('2d');
  let view = { s: 1, tx: 0, ty: 0 }, dpr = 1, sel = -1, drag = null, raf = 0, hover = null;
  const toS = (p) => ({ x: p.x * view.s + view.tx, y: p.y * view.s + view.ty });
  const toI = (x, y) => ({ x: (x - view.tx) / view.s, y: (y - view.ty) / view.s });
  const rectQuad = (x0, y0, x1, y1) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];

  function resize() {
    dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  }
  function fit() {
    if (!page) return;
    resize();
    const r = cv.getBoundingClientRect(), s = page.src;
    const k = Math.min(r.width / s.width, r.height / s.height) * 0.96;
    view = { s: k, tx: (r.width - s.width * k) / 2, ty: (r.height - s.height * k) / 2 };
  }
  window.addEventListener('resize', () => { resize(); draw(); });

  function draw() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const r = cv.getBoundingClientRect();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#3a4148'; ctx.fillRect(0, 0, r.width, r.height);
      if (!page) return;
      const src = page.src;
      ctx.imageSmoothingQuality = 'high';
      ctx.shadowColor = 'rgba(0,0,0,.4)'; ctx.shadowBlur = 12;
      ctx.drawImage(src, view.tx, view.ty, src.width * view.s, src.height * view.s);
      ctx.shadowBlur = 0;
      const all = page.quads.slice();
      if (drag && drag.mode === 'new') all.push(drag.quad);
      all.forEach((q, qi) => {
        const s = q.map(toS), on = qi === sel || (drag && drag.mode === 'new' && qi === all.length - 1);
        const done = page.read.has(q);
        ctx.beginPath(); s.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        ctx.fillStyle = done ? 'rgba(58,155,92,.12)' : 'rgba(255,204,0,.10)'; ctx.fill();
        ctx.setLineDash(done ? [6, 4] : []);
        ctx.lineWidth = on ? 2.5 : 1.8; ctx.strokeStyle = done ? '#3a9b5c' : on ? '#ffb300' : '#2f8fd8'; ctx.stroke();
        ctx.setLineDash([]);
        if (on) s.forEach((p) => { ctx.fillStyle = '#fff'; ctx.fillRect(p.x - 5, p.y - 5, 10, 10); ctx.strokeRect(p.x - 5, p.y - 5, 10, 10); });
        ctx.font = 'bold 13px system-ui'; ctx.fillStyle = ctx.strokeStyle; ctx.textBaseline = 'bottom';
        ctx.fillText((qi + 1) + (done ? ' ✓ okundu' : ''), Math.min(s[0].x, s[3].x) + 2, Math.min(s[0].y, s[1].y) - 3);
      });
    });
  }
  function pos(e) { const r = cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function inside(q, p) {
    let c = false;
    for (let i = 0, j = 3; i < 4; j = i++) {
      const a = q[i], b = q[j];
      if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
    }
    return c;
  }
  function hitCorner(sp) {
    if (!page) return null;
    const order = sel >= 0 ? [sel].concat(page.quads.map((_, i) => i).filter((i) => i !== sel)) : page.quads.map((_, i) => i);
    for (const qi of order) for (let c = 0; c < 4; c++) {
      const p = toS(page.quads[qi][c]); if (Math.abs(p.x - sp.x) < 9 && Math.abs(p.y - sp.y) < 9) return { q: qi, c };
    }
    return null;
  }
  function hitQuad(sp) {
    const ip = toI(sp.x, sp.y);
    if (sel >= 0 && page.quads[sel] && inside(page.quads[sel], ip)) return sel;
    for (let i = page.quads.length - 1; i >= 0; i--) if (inside(page.quads[i], ip)) return i;
    return -1;
  }
  const touched = (q) => page.read.delete(q); // değiştirilen bölge yeniden okunacak

  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    if (!page) return;
    cv.setPointerCapture(e.pointerId);
    const p = pos(e);
    if (e.button === 1 || e.button === 2) { drag = { mode: 'pan', last: p }; cv.style.cursor = 'grabbing'; return; }
    const h = hitCorner(p);
    if (h) { sel = h.q; drag = { mode: 'corner', q: h.q, c: h.c }; draw(); return; }
    const qi = hitQuad(p);
    if (qi >= 0) { sel = qi; drag = { mode: 'move', q: qi, last: toI(p.x, p.y) }; draw(); return; }
    const ip = toI(p.x, p.y);
    drag = { mode: 'new', start: ip, quad: rectQuad(ip.x, ip.y, ip.x, ip.y) };
    sel = -1; draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!page) return;
    const p = pos(e);
    if (!drag) {
      const h = hitCorner(p);
      cv.style.cursor = h ? (h.c % 2 ? 'nesw-resize' : 'nwse-resize') : hitQuad(p) >= 0 ? 'move' : 'crosshair';
      return;
    }
    const W = page.src.width, H = page.src.height;
    const ip = toI(p.x, p.y), cl = (v) => ({ x: clamp(v.x, 0, W), y: clamp(v.y, 0, H) });
    if (drag.mode === 'pan') { view.tx += p.x - drag.last.x; view.ty += p.y - drag.last.y; drag.last = p; }
    else if (drag.mode === 'corner') { const q = page.quads[drag.q]; q[drag.c] = cl(ip); touched(q); }
    else if (drag.mode === 'move') {
      const q = page.quads[drag.q], dx = ip.x - drag.last.x, dy = ip.y - drag.last.y;
      q.forEach((c) => { c.x += dx; c.y += dy; }); drag.last = ip; touched(q);
    } else if (drag.mode === 'new') {
      const a = cl(drag.start), b = cl(ip);
      drag.quad = rectQuad(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
    }
    draw();
  });
  function endDrag() {
    if (drag && drag.mode === 'new') {
      const q = drag.quad, a = toS(q[0]), b = toS(q[2]);
      if (Math.abs(b.x - a.x) > 8 && Math.abs(b.y - a.y) > 8) { page.quads.push(q); sel = page.quads.length - 1; }
    }
    drag = null; cv.style.cursor = 'crosshair'; draw();
  }
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('pointercancel', endDrag);
  cv.addEventListener('wheel', (e) => {
    if (!page) return;
    e.preventDefault();
    zoomAt(pos(e), Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  function zoomAt(p, f) {
    const s = clamp(view.s * f, 0.03, 12), ip = toI(p.x, p.y);
    view = { s, tx: p.x - ip.x * s, ty: p.y - ip.y * s }; draw();
  }
  const center = () => { const r = cv.getBoundingClientRect(); return { x: r.width / 2, y: r.height / 2 }; };
  $('zIn').onclick = () => page && zoomAt(center(), 1.25);
  $('zOut').onclick = () => page && zoomAt(center(), 0.8);
  $('zFit').onclick = () => { fit(); draw(); };
  $('rot').onclick = () => {
    if (!page) return;
    const H = page.src.height;
    page.quads = page.quads.map((q) => C.rotateQuad(q, H)); page.read.clear();
    page.items = page.items.map((it) => ({ str: it.str, x0: H - it.y1, x1: H - it.y0, y0: it.x0, y1: it.x1 }));
    page.src = C.rotate90(page.src); fit(); draw();
  };
  $('rgAll').onclick = () => { if (!page) return; page.quads.push(rectQuad(0, 0, page.src.width, page.src.height)); sel = page.quads.length - 1; draw(); };
  function delRegion() { if (!page || sel < 0) return; page.quads.splice(sel, 1); sel = page.quads.length - 1; draw(); }
  $('rgDel').onclick = delRegion;
  $('rgClear').onclick = () => { if (!page) return; page.quads = []; page.read.clear(); sel = -1; draw(); };

  document.addEventListener('keydown', (e) => {
    const typing = /INPUT|TEXTAREA/.test(document.activeElement.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
    if (typing || !$('busy').hidden || !$('settings').hidden) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); delRegion(); }
    else if (e.key === 'Enter') { e.preventDefault(); readAll(); }
    else if (e.key === 'PageDown' && pdf) showPage(pageNo + 1);
    else if (e.key === 'PageUp' && pdf) showPage(pageNo - 1);
  });

  // ---------- okuma ----------
  async function readAll() {
    if (!page) { toast('Önce bir dosya açın'); return; }
    const todo = page.quads.filter((q) => !page.read.has(q));
    if (!page.quads.length) { toast('Önce fareyle sürükleyerek okunacak bölgeyi çizin'); return; }
    if (!todo.length) { toast('Bu bölgeler okundu. Yeniden okumak için bölgeyi biraz oynatın ya da yeni bölge çizin.'); return; }
    busy(true, 'Hazırlanıyor…', 0);
    try {
      const found = [], failed = [];
      let usedText = 0;
      for (let k = 0; k < todo.length; k++) {
        const q = todo[k].map((p) => ({ x: p.x, y: p.y }));
        let r = page.items.length ? C.readTextItems(page.items, q, settings, page.src) : null;
        if (r && r.points.length) usedText++;
        else r = await C.readRegion(page.src, q, settings, (f, txt) => busy(true, txt + (todo.length > 1 ? ' (' + (k + 1) + '/' + todo.length + ')' : ''), (k + f) / todo.length));
        found.push(...r.points); failed.push(...r.failed);
        page.read.add(todo[k]);
      }
      batchNo++;
      found.forEach((p) => {
        const np = { id: ++idSeq, name: p.name, y: p.y, x: p.x, z: p.z, alt: p.alt, single: p.single, batch: batchNo };
        if (p.img) snaps.set(np.id, p.img);
        points.push(np);
      });
      C.pickByNeighbors(points.filter((p) => p.batch === batchNo));
      lastFailed = failed;
      busy(false);
      renderFailed(); render(); draw();
      const nWarn = points.filter((p) => p.batch === batchNo && p._st).length;
      toast(found.length + ' nokta okundu' + (usedText ? ' (PDF yazısından, kesin)' : '') + (nWarn ? ', ' + nWarn + ' tanesini kontrol edin' : '') + (failed.length ? ', ' + failed.length + ' satır okunamadı' : ''), 5000);
      if (!found.length && !failed.length) toast('Koordinat bulunamadı. Bölgeyi tabloya göre çizin.', 5000);
      const tw = document.querySelector('.tableWrap'); tw.scrollTop = tw.scrollHeight;
    } catch (err) {
      console.error(err);
      busy(false);
      toast('Okuma başarısız: ' + (err && err.message ? err.message : err), 6000);
    }
  }
  $('btnRead').onclick = readAll;

  // ---------- başlat ----------
  $('fileName').value = localStorage.getItem(LS.name) || '';
  render(); resize(); draw();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
  window.__kd = { openFile, get page() { return page; }, readAll, get points() { return points; }, showPage, draw, save };
})();
