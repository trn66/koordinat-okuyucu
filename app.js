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

  // ---------- kontroller ----------
  function reY() { return new RegExp('^[1-9]\\d{' + (settings.yDigits - 1) + '}(\\.\\d+)?$'); }
  function reX() { return new RegExp('^[1-9]\\d{' + (settings.xDigits - 1) + '}(\\.\\d+)?$'); }
  const reZ = /^-?\d+(\.\d+)?$/;

  function checkAll() {
    const ry = reY(), rx = reX();
    const names = new Map();
    points.forEach((p) => names.set(p.name, (names.get(p.name) || 0) + 1));
    // komşu noktalara göre konum kontrolü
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
  function dist(a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); }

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
  $('edAlt').onclick = () => {
    const p = points[edIndex]; if (!p.alt) return;
    const a = p.alt, cur = { name: $('edName').value, y: $('edY').value, x: $('edX').value, z: $('edZ').value };
    const other = cur.name === a.name && cur.y === a.y && cur.x === a.x && cur.z === a.z ? { name: a.name0, y: a.y0, x: a.x0, z: a.z0 } : a;
    $('edName').value = other.name; $('edY').value = other.y; $('edX').value = other.x; $('edZ').value = other.z || '';
    validateEd(); showAlt();
  };
  function showAlt() {
    const p = points[edIndex], a = p && p.alt;
    $('edAltBox').hidden = !a;
    if (!a) return;
    const cur = { name: $('edName').value, y: $('edY').value, x: $('edX').value, z: $('edZ').value };
    const other = cur.name === a.name && cur.y === a.y && cur.x === a.x && cur.z === a.z ? { name: a.name0, y: a.y0, x: a.x0, z: a.z0 } : a;
    const f = (o) => [o.name, o.y, o.x, o.z].filter((v) => v).join('  ');
    $('edAltTxt').textContent = f(other);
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
  const MAX_SIDE = 4200;
  async function loadImage(file) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) {
      bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); });
    }
    const w = bmp.width, h = bmp.height, s = Math.min(1, MAX_SIDE / Math.max(w, h));
    const c = document.createElement('canvas');
    c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d', { willReadFrequently: true }).drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  }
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
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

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
    const c = document.createElement('canvas'); c.width = src.height; c.height = src.width;
    const g = c.getContext('2d', { willReadFrequently: true }); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(src, 0, 0);
    const H = src.height;
    quads = quads.map((q) => { const r = q.map((p) => ({ x: H - p.y, y: p.x })); return [r[3], r[0], r[1], r[2]]; });
    src = c; fit(); draw();
  };
  $('pkRead').onclick = () => readRegions();

  // ---------- perspektif düzeltme ----------
  function homography(from, to) { // from[i] -> to[i], 4 nokta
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
  // seçili dörtgeni düz, gri ve kontrastı artırılmış bir dikdörtgene çevir
  const TEXT_H = 34; // okuma için hedef rakam yüksekliği (piksel)
  function warp(q) {
    const L = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const w0 = Math.max(L(q[0], q[1]), L(q[3], q[2])), h0 = Math.max(L(q[0], q[3]), L(q[1], q[2]));
    // önce küçük bir ön izlemeyle yazı boyunu ölç, sonra yazıyı hedef boya getirecek ölçekle düzelt
    let s0 = clamp(1400 / w0, 0.4, 4);
    if (w0 * h0 * s0 * s0 > 3e6) s0 = Math.sqrt(3e6 / (w0 * h0));
    const pre = warpGray(q, s0);
    const pink = binarize(pre.out, pre.W, pre.H);
    removeLines(pink, pre.W, pre.H);
    const th = textHeight(pink, pre.W, pre.H);
    let s = th ? s0 * TEXT_H / th : clamp(2000 / w0, 0.6, 3.5);
    s = clamp(s, 0.4, 5);
    if (w0 * h0 * s * s > 9e6) s = Math.sqrt(9e6 / (w0 * h0));
    const { out, W, H, hist } = warpGray(q, s);
    return finish(out, W, H, hist);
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
  function warpGray(q, s) {
    const L = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const w0 = Math.max(L(q[0], q[1]), L(q[3], q[2])), h0 = Math.max(L(q[0], q[3]), L(q[1], q[2]));
    const W = Math.max(8, Math.round(w0 * s)), H = Math.max(8, Math.round(h0 * s));
    const xs = q.map((p) => p.x), ys = q.map((p) => p.y);
    const bx = Math.max(0, Math.floor(Math.min.apply(null, xs))), by = Math.max(0, Math.floor(Math.min.apply(null, ys)));
    const bw = Math.min(src.width, Math.ceil(Math.max.apply(null, xs)) + 1) - bx, bh = Math.min(src.height, Math.ceil(Math.max.apply(null, ys)) + 1) - by;
    const sd = src.getContext('2d').getImageData(bx, by, bw, bh).data;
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
    // 1) uzun yatay çizgiler (harfler bu kadar geniş olmaz)
    const hLim = Math.max(60, Math.round(W * 0.05));
    for (let y = 0; y < H; y++) {
      let s = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && ink[y * W + x];
        if (on && s < 0) s = x;
        if (!on && s >= 0) { if (x - s >= hLim) for (let k = s; k < x; k++) kill[y * W + k] = 1; s = -1; }
      }
    }
    // 2) yatay çizgiler hariç dikey koşuların büyük kısmı ≈ harf boyu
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
    for (let x = 0; x < W; x++) {           // dikey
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

  // ---------- OCR ----------
  let workerP = null;
  let progressCb = null;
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

  function snap(canvas, b) {
    if (!b) return null;
    const pad = Math.round((b.y1 - b.y0) * 0.35) + 4;
    const x0 = Math.max(0, b.x0 - pad), y0 = Math.max(0, b.y0 - pad), x1 = Math.min(canvas.width, b.x1 + pad), y1 = Math.min(canvas.height, b.y1 + pad);
    const w = x1 - x0, h = y1 - y0; if (w < 2 || h < 2) return null;
    const s = Math.min(1, 900 / w, 80 / h);
    const c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
    c.getContext('2d').drawImage(canvas, x0, y0, w, h, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  }

  async function readRegions() {
    const regions = quads.map((q) => q.map((p) => ({ x: p.x, y: p.y })));
    $('picker').hidden = true;
    busy(true, 'Hazırlanıyor…', 0);
    const total = regions.length;
    let done = 0;
    try {
      const w = await getWorker();
      const found = [], failed = [];
      const ocr = async (img) => {
        const { data } = await w.recognize(img, {}, { blocks: true });
        const lines = [];
        (data.blocks || []).forEach((b) => (b.paragraphs || []).forEach((pa) => (pa.lines || []).forEach((ln) => {
          lines.push({ text: ln.text, bbox: ln.bbox, words: (ln.words || []).map((wd) => ({ t: wd.text, conf: wd.confidence, bbox: wd.bbox })) });
        })));
        return KoorParse.parseLines(lines, settings);
      };
      const steps = total * 2;
      progressCb = (m) => {
        if (m.status === 'recognizing text') busy(true, 'Okunuyor' + (total > 1 ? ' (' + (Math.floor(done / 2) + 1) + '/' + total + ')' : '') + '…', (done + m.progress) / steps);
        else if (/load|initializ/.test(m.status)) busy(true, 'Yazı tanıma yükleniyor…', m.progress * 0.1);
      };
      for (const q of regions) {
        busy(true, 'Resim düzeltiliyor…', done / steps);
        await new Promise((r) => setTimeout(r, 30));
        const img = warp(q);
        const A = await ocr(img.bin); done++;
        const B = await ocr(img.gray); done++;
        const r = KoorParse.mergeReads(A, B, settings);
        r.points.forEach((p) => { p.img = snap(img.gray, p.bbox); found.push(p); });
        r.failed.forEach((f) => failed.push({ text: f.text, img: snap(img.gray, f.bbox) }));
      }
      batchNo++;
      found.forEach((p) => {
        const np = { id: ++idSeq, name: p.name, y: p.y, x: p.x, z: p.z, alt: p.alt || null, single: !!p.single, batch: batchNo };
        if (p.img) snaps.set(np.id, p.img);
        points.push(np);
      });
      pickByNeighbors(points.filter((p) => p.batch === batchNo));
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
  window.__ko = { warp, getWorker, get src() { return src; }, openPicker, loadImage, get points() { return points; }, readRegions, get quads() { return quads; }, set quads(v) { quads = v; draw(); } };
})();
