/* Koordinat Okuyucu — telefon uygulaması */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const LS = { points: 'ko.points', name: 'ko.name', set: 'ko.settings' };

  // ---------- durum ----------
  let settings = Object.assign({ yDigits: 6, xDigits: 7, readZ: true }, load(LS.set, {}));
  let points = load(LS.points, []);          // {id,name,y,x,z,conf,weak,batch}
  const snaps = new Map();                    // id -> satır görüntüsü (dataURL), sadece bellekte
  let lastFailed = [];
  let batchNo = points.reduce((m, p) => Math.max(m, p.batch || 0), 0);
  let idSeq = points.reduce((m, p) => Math.max(m, p.id || 0), 0);

  function load(k, def) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
  function persist() {
    localStorage.setItem(LS.points, JSON.stringify(points));
    localStorage.setItem(LS.set, JSON.stringify(settings));
    localStorage.setItem(LS.name, $('fileName').value);
  }

  // ---------- kontroller (core.js) ----------
  const C = KoorCore, dist = C.dist, clamp = C.clamp;
  const reY = () => C.reY(settings), reX = () => C.reX(settings), reZ = C.reZ;
  function checkAll() { C.check(points, settings); }

  // ---------- liste ----------
  function render() {
    checkAll();
    const only = $('onlyWarn').checked;
    const nWarn = points.filter((p) => p._st).length;
    $('count').textContent = points.length;
    $('warnCount').textContent = nWarn ? '· ' + nWarn + ' kontrol edilmeli' : '';
    $('empty').hidden = points.length > 0;
    const frag = document.createDocumentFragment();
    points.forEach((p, i) => {
      if (only && !p._st) return;
      const d = document.createElement('div');
      d.className = 'pt ' + p._st;
      d.dataset.i = i;
      d.innerHTML = '<div class="no">' + (i + 1) + '</div><div><span class="nm"></span> <span class="co"></span></div>' + (p._why ? '<div class="why"></div>' : '');
      d.querySelector('.nm').textContent = p.name || '—';
      d.querySelector('.co').textContent = 'Y ' + p.y + '  X ' + p.x + (p.z ? '  Z ' + p.z : '');
      if (p._why) d.querySelector('.why').textContent = p._why;
      frag.appendChild(d);
    });
    $('list').replaceChildren(frag);
    persist();
  }
  $('list').addEventListener('click', (e) => { const d = e.target.closest('.pt'); if (d) openEditor(+d.dataset.i); });
  $('onlyWarn').addEventListener('change', render);

  function renderFailed() {
    $('failedBox').hidden = !lastFailed.length;
    const box = $('failedList');
    box.replaceChildren();
    lastFailed.forEach((f) => {
      const d = document.createElement('div');
      d.className = 'fl';
      if (f.img) { const im = new Image(); im.src = f.img; d.appendChild(im); }
      const c = document.createElement('code'); c.textContent = f.text; d.appendChild(c);
      const b = document.createElement('button'); b.className = 'link'; b.textContent = 'elle ekle';
      b.onclick = () => { addManual(f.img); d.remove(); lastFailed = lastFailed.filter((x) => x !== f); if (!lastFailed.length) $('failedBox').hidden = true; };
      d.appendChild(b);
      box.appendChild(d);
    });
  }
  $('btnFailedClose').onclick = () => { lastFailed = []; renderFailed(); };

  // ---------- düzenleyici ----------
  let edIndex = -1;
  function openEditor(i) {
    edIndex = i;
    const p = points[i];
    $('edName').value = p.name; $('edY').value = p.y; $('edX').value = p.x; $('edZ').value = p.z || '';
    const img = snaps.get(p.id);
    $('edImg').hidden = !img; if (img) $('edImg').src = img;
    $('edWarn').textContent = (i + 1) + '. nokta' + (p._why ? ' — ' + p._why : '');
    validateEd(); showAlt();
    $('editor').hidden = false;
  }
  function normNum(s) { return s.trim().replace(',', '.').replace(/\s/g, ''); }
  function validateEd() {
    $('edY').classList.toggle('err', !reY().test(normNum($('edY').value)));
    $('edX').classList.toggle('err', !reX().test(normNum($('edX').value)));
    const z = normNum($('edZ').value);
    $('edZ').classList.toggle('err', !!z && !reZ.test(z));
    $('edName').classList.toggle('err', !$('edName').value.trim());
  }
  ['edName', 'edY', 'edX', 'edZ'].forEach((id) => $(id).addEventListener('input', validateEd));
  function saveEd() {
    const p = points[edIndex];
    p.name = $('edName').value.trim(); p.y = normNum($('edY').value); p.x = normNum($('edX').value); p.z = normNum($('edZ').value);
    p.ok = true; p.alt = null; p.single = false;
  }
  const curEd = () => ({ name: $('edName').value, y: $('edY').value, x: $('edX').value, z: $('edZ').value });
  $('edAlt').onclick = () => {
    const o = C.otherRead(points[edIndex], curEd()); if (!o) return;
    $('edName').value = o.name; $('edY').value = o.y; $('edX').value = o.x; $('edZ').value = o.z || '';
    validateEd(); showAlt();
  };
  function showAlt() {
    const p = points[edIndex], o = p && C.otherRead(p, curEd());
    $('edAltBox').hidden = !o;
    if (o) $('edAltTxt').textContent = [o.name, o.y, o.x, o.z].filter((v) => v).join('  ');
  }
  $('edOk').onclick = () => { saveEd(); $('editor').hidden = true; render(); };
  $('edCancel').onclick = () => { $('editor').hidden = true; };
  $('edDel').onclick = () => { points.splice(edIndex, 1); $('editor').hidden = true; render(); };
  function step(dir) {
    saveEd(); checkAll();
    const only = $('onlyWarn').checked;
    for (let j = edIndex + dir; j >= 0 && j < points.length; j += dir) {
      if (!only || points[j]._st) { openEditor(j); render(); return; }
    }
    toast(dir > 0 ? 'Son nokta' : 'İlk nokta');
  }
  $('edPrev').onclick = () => step(-1);
  $('edNext').onclick = () => step(1);

  function addManual(img) {
    const p = { id: ++idSeq, name: '', y: '', x: '', z: '', batch: batchNo };
    points.push(p);
    if (img) snaps.set(p.id, img);
    render();
    openEditor(points.length - 1);
  }
  $('btnAdd').onclick = () => addManual(null);
  $('btnUndo').onclick = () => {
    if (!points.length) return;
    const b = Math.max.apply(null, points.map((p) => p.batch || 0));
    const n = points.filter((p) => (p.batch || 0) === b).length;
    if (!confirm('Son okumadaki ' + n + ' nokta silinsin mi?')) return;
    points = points.filter((p) => (p.batch || 0) !== b);
    render();
  };
  $('btnClear').onclick = () => {
    if (!points.length || !confirm('Listedeki ' + points.length + ' nokta silinsin mi?')) return;
    points = []; snaps.clear(); lastFailed = []; renderFailed(); render();
  };

  // ---------- ayarlar ----------
  $('btnSettings').onclick = () => {
    $('stY').value = settings.yDigits; $('stX').value = settings.xDigits; $('stZ').checked = settings.readZ;
    $('settings').hidden = false;
  };
  $('stOk').onclick = () => {
    const c = (v, d) => Math.min(9, Math.max(3, parseInt(v, 10) || d));
    settings.yDigits = c($('stY').value, 6); settings.xDigits = c($('stX').value, 7); settings.readZ = $('stZ').checked;
    $('settings').hidden = true; render();
  };

  // ---------- kaydet / paylaş ----------
  function fileBase() {
    const n = $('fileName').value.trim().replace(/\.(ncn|txt)$/i, '').replace(/[\\/:*?"<>|]+/g, '_');
    if (!n) { toast('Önce dosya adını yazın'); $('fileName').focus(); return null; }
    if (!points.length) { toast('Listede nokta yok'); return null; }
    const bad = points.filter((p) => p._st === 'bad').length;
    if (bad && !confirm(bad + ' noktada hata var (kırmızı). Yine de kaydedilsin mi?')) return null;
    return n;
  }
  function makeFile(ext) {
    const base = fileBase(); if (!base) return null;
    const text = KoorParse.toNCN(points);
    return new File([text], base + '.' + ext, { type: 'text/plain' });
  }
  function download(f) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast(f.name + ' kaydedildi (İndirilenler)');
  }
  $('btnSaveNcn').onclick = () => { const f = makeFile('ncn'); if (f) download(f); };
  $('btnSaveTxt').onclick = () => { const f = makeFile('txt'); if (f) download(f); };
  $('btnShare').onclick = async () => {
    const f = makeFile('ncn'); if (!f) return;
    if (navigator.canShare && navigator.canShare({ files: [f] })) {
      try { await navigator.share({ files: [f], title: f.name }); } catch (e) { /* vazgeçildi */ }
    } else download(f);
  };
  $('fileName').value = localStorage.getItem(LS.name) || '';
  $('fileName').addEventListener('change', persist);

  let toastT;
  function toast(msg, ms) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms || 2600);
  }

  // ---------- resim yükleme ----------
  const loadImage = (f) => C.loadImage(f, 4200);
  const warmOcr = C.warmOcr;
  async function onFile(e) {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try { openPicker(await loadImage(f)); } catch (err) { toast('Resim açılamadı'); }
    warmOcr();
  }
  $('inCamera').addEventListener('change', onFile);
  $('inGallery').addEventListener('change', onFile);

  // ---------- seçim ekranı ----------
  const cv = $('pkCanvas'), ctx = cv.getContext('2d');
  let src = null, quads = [], sel = 0, view = { s: 1, tx: 0, ty: 0 }, dpr = 1;
  let drag = null; const ptrs = new Map();
  let raf = 0;

  function openPicker(canvas) {
    src = canvas;
    $('picker').hidden = false;
    resize(); fit();
    const m = 0.08;
    quads = [rectQuad(src.width * m, src.height * m, src.width * (1 - m), src.height * (1 - m))];
    sel = 0; draw();
  }
  function rectQuad(x0, y0, x1, y1) { return [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]; }
  function resize() {
    dpr = window.devicePixelRatio || 1;
    const r = cv.getBoundingClientRect();
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  }
  function fit() {
    const r = cv.getBoundingClientRect();
    const s = Math.min(r.width / src.width, r.height / src.height) * 0.94;
    view = { s, tx: (r.width - src.width * s) / 2, ty: (r.height - src.height * s) / 2 };
  }
  window.addEventListener('resize', () => { if (!$('picker').hidden) { resize(); draw(); } });
  const toS = (p) => ({ x: p.x * view.s + view.tx, y: p.y * view.s + view.ty });
  const toI = (x, y) => ({ x: (x - view.tx) / view.s, y: (y - view.ty) / view.s });

  function draw() {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!src || $('picker').hidden) return;
      const r = cv.getBoundingClientRect();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#111'; ctx.fillRect(0, 0, r.width, r.height);
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, view.tx, view.ty, src.width * view.s, src.height * view.s);
      // seçim dışını karart
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, r.width, r.height);
      quads.forEach((q) => { const s = q.map(toS); ctx.moveTo(s[0].x, s[0].y); for (let i = 3; i >= 1; i--) ctx.lineTo(s[i].x, s[i].y); ctx.closePath(); });
      ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fill('evenodd');
      ctx.restore();
      quads.forEach((q, qi) => {
        const s = q.map(toS), on = qi === sel;
        ctx.beginPath(); s.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath();
        ctx.lineWidth = on ? 2.5 : 1.5; ctx.strokeStyle = on ? '#ffcc00' : '#7fd0ff'; ctx.stroke();
        s.forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y, on ? 11 : 7, 0, 7); ctx.fillStyle = on ? 'rgba(255,204,0,.35)' : 'rgba(127,208,255,.3)'; ctx.fill(); ctx.stroke(); });
        const c = s.reduce((a, p) => ({ x: a.x + p.x / 4, y: a.y + p.y / 4 }), { x: 0, y: 0 });
        ctx.font = 'bold 18px system-ui'; ctx.fillStyle = on ? '#ffcc00' : '#7fd0ff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        if (quads.length > 1) ctx.fillText(String(qi + 1), c.x, c.y);
      });
      if (drag && drag.mode === 'corner') loupe(quads[drag.q][drag.c], r);
    });
  }
  // köşe sürüklerken parmağın altını büyüterek göster
  function loupe(p, r) {
    const R = 60, z = 3, sp = toS(p);
    const cx = sp.x < r.width / 2 ? r.width - R - 12 : R + 12, cy = R + 12;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.clip();
    ctx.fillStyle = '#000'; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
    const s = view.s * z;
    ctx.drawImage(src, cx - p.x * s, cy - p.y * s, src.width * s, src.height * s);
    ctx.strokeStyle = '#ff3b30'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy); ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, 7); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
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
    const order = [sel].concat(quads.map((_, i) => i).filter((i) => i !== sel));
    for (const qi of order) {
      for (let c = 0; c < 4; c++) { const p = toS(quads[qi][c]); if (Math.hypot(p.x - sp.x, p.y - sp.y) < 30) return { q: qi, c }; }
    }
    return null;
  }
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const p = pos(e); ptrs.set(e.pointerId, p);
    if (ptrs.size === 1) {
      const h = hitCorner(p);
      if (h) { sel = h.q; drag = { mode: 'corner', q: h.q, c: h.c, off: { x: toS(quads[h.q][h.c]).x - p.x, y: toS(quads[h.q][h.c]).y - p.y } }; }
      else {
        const ip = toI(p.x, p.y);
        let qi = inside(quads[sel] || [], ip) ? sel : quads.findIndex((q) => inside(q, ip));
        if (qi >= 0) { sel = qi; drag = { mode: 'move', q: qi, last: ip }; }
        else drag = { mode: 'pan', last: p };
      }
    } else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      drag = { mode: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), m: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v: Object.assign({}, view) };
    }
    draw();
  });
  cv.addEventListener('pointermove', (e) => {
    if (!ptrs.has(e.pointerId) || !drag) return;
    const p = pos(e); ptrs.set(e.pointerId, p);
    if (drag.mode === 'corner') {
      const ip = toI(p.x + drag.off.x, p.y + drag.off.y);
      quads[drag.q][drag.c] = { x: clamp(ip.x, 0, src.width), y: clamp(ip.y, 0, src.height) };
    } else if (drag.mode === 'move') {
      const ip = toI(p.x, p.y), dx = ip.x - drag.last.x, dy = ip.y - drag.last.y;
      quads[drag.q] = quads[drag.q].map((c) => ({ x: c.x + dx, y: c.y + dy }));
      drag.last = ip;
    } else if (drag.mode === 'pan') {
      view.tx += p.x - drag.last.x; view.ty += p.y - drag.last.y; drag.last = p;
    } else if (drag.mode === 'pinch' && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const s = clamp(drag.v.s * (d / drag.d), 0.05, 20);
      const ix = (drag.m.x - drag.v.tx) / drag.v.s, iy = (drag.m.y - drag.v.ty) / drag.v.s;
      view = { s, tx: m.x - ix * s, ty: m.y - iy * s };
    }
    draw();
  });
  function endPtr(e) {
    ptrs.delete(e.pointerId);
    if (ptrs.size === 1 && drag && drag.mode === 'pinch') drag = { mode: 'pan', last: [...ptrs.values()][0] };
    else if (ptrs.size === 0) drag = null;
    draw();
  }
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const p = pos(e), f = Math.exp(-e.deltaY * 0.0015), s = clamp(view.s * f, 0.05, 20);
    const ip = toI(p.x, p.y);
    view = { s, tx: p.x - ip.x * s, ty: p.y - ip.y * s }; draw();
  }, { passive: false });

  $('pkCancel').onclick = () => { $('picker').hidden = true; src = null; };
  $('pkAdd').onclick = () => {
    const r = cv.getBoundingClientRect();
    const a = toI(r.width * 0.25, r.height * 0.3), b = toI(r.width * 0.75, r.height * 0.7);
    quads.push(rectQuad(clamp(a.x, 0, src.width), clamp(a.y, 0, src.height), clamp(b.x, 0, src.width), clamp(b.y, 0, src.height)));
    sel = quads.length - 1; draw();
  };
  $('pkDel').onclick = () => {
    if (quads.length <= 1) { toast('En az bir bölge olmalı'); return; }
    quads.splice(sel, 1); sel = Math.max(0, sel - 1); draw();
  };
  $('pkRot').onclick = () => {
    const H = src.height;
    quads = quads.map((q) => C.rotateQuad(q, H));
    src = C.rotate90(src); fit(); draw();
  };
  $('pkRead').onclick = () => readRegions();

  // ---------- okuma ----------
  async function readRegions() {
    const regions = quads.map((q) => q.map((p) => ({ x: p.x, y: p.y })));
    const image = src;
    $('picker').hidden = true;
    busy(true, 'Hazırlanıyor…', 0);
    const total = regions.length;
    try {
      const found = [], failed = [];
      for (let k = 0; k < total; k++) {
        const r = await C.readRegion(image, regions[k], settings, (f, txt) =>
          busy(true, txt + (total > 1 ? ' (' + (k + 1) + '/' + total + ')' : ''), (k + f) / total));
        found.push(...r.points); failed.push(...r.failed);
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
      renderFailed(); render();
      const nWarn = points.filter((p) => p.batch === batchNo && p._st).length;
      toast(found.length + ' nokta okundu' + (nWarn ? ', ' + nWarn + ' tanesini kontrol edin' : '') + (failed.length ? ', ' + failed.length + ' satır okunamadı' : ''), 4500);
      if (!found.length && !failed.length) toast('Koordinat bulunamadı. Çerçeveyi tabloya daha yakın çizin.', 4500);
    } catch (err) {
      console.error(err);
      busy(false);
      toast('Okuma başarısız: ' + (err && err.message ? err.message : err), 5000);
    }
    src = null;
  }
  function busy(on, txt, p) {
    $('busy').hidden = !on;
    if (txt) $('busyTxt').textContent = txt;
    if (p != null) $('busyBar').style.width = Math.round(Math.min(1, p) * 100) + '%';
  }

  // ---------- başlat ----------
  render();
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  // test için
  window.__ko = { warp: (q) => C.warp(src, q), getWorker: C.getWorker, get src() { return src; }, openPicker, loadImage, get points() { return points; }, readRegions, get quads() { return quads; }, set quads(v) { quads = v; draw(); } };
})();
