/* Box Office: print order requests + Volume II submissions.
   Orders and submissions go to Supabase (insert only, nobody else can read them).
   Screenshots go to a private storage bucket. ?boxoffice-demo fakes the network. */
(function () {
  var C = window.HECKLE_CONFIG || {}, root = document.documentElement, q = location.search;
  var demo = /[?&]boxoffice-demo\b/.test(q);
  if (!(demo || /[?&]boxoffice\b/.test(q) || C.boxOffice === true)) return;
  var live = !demo && !!(C.supabaseUrl && C.anonKey);
  root.classList.add('has-box');

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var ov = $('#boxoffice'), card = $('.bo-card', ov), opener = null;
  var tabs = { order: $('#bo-tab-order'), submit: $('#bo-tab-submit') };
  var panels = { order: $('#bo-order'), submit: $('#bo-submit') };
  var EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  var MAX = 10 * 1024 * 1024, MAXN = 6;
  function fld(f, n) { return f.elements.namedItem(n); }
  function val(f, n) { return (fld(f, n).value || '').trim(); }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  // ---------- open / close / tabs ----------
  function setTab(t) {
    Object.keys(tabs).forEach(function (k) {
      var on = k === t;
      tabs[k].setAttribute('aria-selected', on ? 'true' : 'false');
      tabs[k].tabIndex = on ? 0 : -1;
      panels[k].hidden = !on;
    });
  }
  function openBox(t) {
    t = t === 'submit' ? 'submit' : 'order';
    if (window.fcUpright) { window.fcUpright({ box: t }); return; }   // sideways book: forms happen upright
    if (ov.hidden) opener = document.activeElement;
    var c = $('#contents'); if (c) c.hidden = true;
    setTab(t);
    ov.hidden = false;
    root.classList.add('bo-open');
    card.scrollTop = 0;
    tabs[t].focus();
  }
  function closeBox() {
    if (ov.hidden) return;
    ov.hidden = true;
    root.classList.remove('bo-open');
    showForm('order'); showForm('submit');                         // next visit starts fresh
    if (opener && opener.focus && document.body.contains(opener)) try { opener.focus({ preventScroll: true }); } catch (e) {}
    opener = null;
  }
  window.openBoxOffice = openBox;

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-booth]');
    if (b && !ov.contains(b)) { e.preventDefault(); openBox(b.getAttribute('data-booth')); }
  });
  $('#btn-box').addEventListener('click', function () { openBox('order'); });
  ov.addEventListener('click', function (e) {
    e.stopPropagation();                       // keep the book from turning behind us
    if (e.target === ov || (e.target.closest && e.target.closest('[data-bo-close]'))) closeBox();
  });
  Object.keys(tabs).forEach(function (k) { tabs[k].addEventListener('click', function () { setTab(k); }); });
  ov.addEventListener('keydown', function (e) {
    e.stopPropagation();
    if (e.key === 'Escape') { closeBox(); return; }
    if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.getAttribute('role') === 'tab') {
      var nx = e.target === tabs.order ? 'submit' : 'order'; setTab(nx); tabs[nx].focus(); return;
    }
    if (e.key === 'Tab') {                     // keep focus inside the dialog
      var f = [].filter.call(card.querySelectorAll('button,input,textarea,[tabindex="0"]'), function (el) {
        return !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null && !el.classList.contains('bo-hp');
      });
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  // ---------- shared form helpers ----------
  function showErr(form, msg, el) {
    var p = $('.bo-err', form); p.textContent = msg; p.hidden = false;
    if (el) { (el.type === 'checkbox' ? el.closest('label') : el).classList.add('bad'); try { el.focus({ preventScroll: false }); } catch (e) {} }
    return false;
  }
  function clearErr(form) {
    var p = $('.bo-err', form); p.hidden = true; p.textContent = '';
    form.querySelectorAll('.bad').forEach(function (x) { x.classList.remove('bad'); });
  }
  function setBusy(form, on, text) {
    var b = $('.bo-go', form);
    if (!b.dataset.label) b.dataset.label = b.textContent;
    b.disabled = on; b.textContent = on ? (text || 'One moment…') : b.dataset.label;
    form.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  function friendly(x) {
    var b = (x && x.body) || '', s = x && x.status;
    if (/swamped|row-level security/i.test(b)) return 'The box office is swamped right now. Please try again in an hour.';
    if (s === 413 || /too large|maximum allowed size|exceeded the maximum/i.test(b)) return 'One of those images is too big. Keep each one under 10 MB.';
    if (/mime/i.test(b)) return 'Only images, please (PNG, JPG, HEIC, WebP or GIF).';
    if (!s) return 'Couldn’t reach the box office. Check your connection and try again.';
    return 'Something jammed at the box office. Please try again in a minute.';
  }
  function req(url, opts) {
    return fetch(url, opts).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw { status: r.status, body: t }; });
    }, function () { throw { status: 0 }; });
  }
  function insert(table, row) {
    if (!live) return wait(600);
    return req(C.supabaseUrl + '/rest/v1/' + table, {
      method: 'POST',
      headers: { apikey: C.anonKey, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
      body: JSON.stringify(row)
    });
  }
  function upload(path, blob, type) {
    if (!live) return wait(450);
    return req(C.supabaseUrl + '/storage/v1/object/submissions/' + path, {
      method: 'POST',
      headers: { apikey: C.anonKey, 'Content-Type': type, 'x-upsert': 'false', 'cache-control': '3600' },
      body: blob
    });
  }
  function showDone(which) {
    var p = panels[which];
    $('form', p).hidden = true; $('.bo-lede', p).hidden = true; $('.bo-done', p).hidden = false;
    card.scrollTop = 0;
    var b = $('.bo-done .bo-link', p); if (b) b.focus();
  }
  function showForm(which) {
    var p = panels[which];
    $('form', p).hidden = false; $('.bo-lede', p).hidden = false; $('.bo-done', p).hidden = true;
  }
  [panels.order, panels.submit].forEach(function (p) {
    p.addEventListener('input', function (e) { if (e.target.classList.contains('bad') || e.target.closest('.bad')) clearErr($('form', p)); });
  });

  // ---------- print orders ----------
  var of = $('#bo-order-form');
  of.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErr(of);
    var copies = parseInt(fld(of, 'copies').value, 10);
    var row = { name: val(of, 'name'), email: val(of, 'email'), copies: copies, ship_to: val(of, 'ship_to') || null, notes: val(of, 'notes') || null };
    if (!row.name) return showErr(of, 'Who should we make it out to? Add your name.', fld(of, 'name'));
    if (!EMAIL.test(row.email)) return showErr(of, 'That email looks off. We need it to send you the details.', fld(of, 'email'));
    if (!(copies >= 1 && copies <= 25)) return showErr(of, 'Pick 1 to 25 copies. For a bigger order, say so in the notes.', fld(of, 'copies'));
    if (fld(of, 'website').value) { showDone('order'); return; }      // bot trap
    setBusy(of, true, 'Reserving…');
    insert('print_orders', row).then(function () { of.reset(); showDone('order'); }, function (x) { showErr(of, friendly(x)); })
      .then(function () { setBusy(of, false); });
  });

  // ---------- Volume II submissions ----------
  var sf = $('#bo-submit-form'), input = $('#bo-files'), drop = $('#bo-drop'), thumbs = $('#bo-thumbs');
  var picked = [], batch = null;
  var TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', gif: 'image/gif' };
  var EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heif', 'image/gif': 'gif' };
  function sniff(file) {
    var m = /\.([a-z0-9]+)$/i.exec(file.name || ''), ext = m ? m[1].toLowerCase() : '';
    var type = (file.type || '').toLowerCase();
    if (type === 'image/jpg' || type === 'image/pjpeg') type = 'image/jpeg';
    if (!type && TYPES[ext]) type = TYPES[ext];
    return EXT[type] ? { type: type, ext: EXT[type] } : null;
  }
  function shrink(file) {             // big photo: re-save as a JPEG under 10 MB
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, 3200 / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { if (b && b.size <= MAX) res(b); else rej(); }, 'image/jpeg', 0.9);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(); };
      img.src = url;
    });
  }
  function addFiles(list) {
    clearErr(sf);
    var notes = [], jobs = [];
    [].slice.call(list || []).forEach(function (file) {
      if (picked.length + jobs.length >= MAXN) { notes.push('Six screenshots max per submission.'); return; }
      var k = sniff(file);
      if (!k) { notes.push('“' + (file.name || 'That file') + '” isn’t an image we can take.'); return; }
      if (file.size <= MAX) { jobs.push(Promise.resolve({ blob: file, type: k.type, ext: k.ext })); return; }
      jobs.push(shrink(file).then(function (b) { return { blob: b, type: 'image/jpeg', ext: 'jpg' }; },
        function () { notes.push('“' + file.name + '” is over 10 MB.'); return null; }));
    });
    Promise.all(jobs).then(function (got) {
      got.forEach(function (g) { if (g && picked.length < MAXN) picked.push(g); });
      renderThumbs();
      if (notes.length) showErr(sf, notes.filter(function (n, i) { return notes.indexOf(n) === i; }).join(' '));
    });
  }
  function renderThumbs() {
    thumbs.querySelectorAll('img').forEach(function (im) { URL.revokeObjectURL(im.src); });
    thumbs.innerHTML = '';
    picked.forEach(function (p, i) {
      var li = document.createElement('li'), im = document.createElement('img'), x = document.createElement('button');
      im.alt = 'Screenshot ' + (i + 1); im.src = URL.createObjectURL(p.blob);
      im.onerror = function () { var d = document.createElement('span'); d.className = 'bo-noprev'; d.textContent = p.ext.toUpperCase(); li.replaceChild(d, im); };
      x.type = 'button'; x.setAttribute('aria-label', 'Remove screenshot ' + (i + 1)); x.innerHTML = '&times;';
      x.addEventListener('click', function () { picked.splice(i, 1); renderThumbs(); });
      li.appendChild(im); li.appendChild(x); thumbs.appendChild(li);
    });
    var h = $('.bo-drop-hint', drop), n = picked.length;
    h.textContent = n ? n + ' of ' + MAXN + ' added' + (n < MAXN ? ' · add more' : '') : 'Up to 6 images, 10 MB each';
  }
  input.addEventListener('change', function () { addFiles(input.files); input.value = ''; });
  ['dragenter', 'dragover'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
  ['dragleave', 'drop'].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
  drop.addEventListener('drop', function (e) { if (e.dataTransfer) addFiles(e.dataTransfer.files); });
  document.addEventListener('paste', function (e) {     // paste a screenshot straight in
    if (ov.hidden || panels.submit.hidden || !e.clipboardData) return;
    var fs = [].slice.call(e.clipboardData.files || []).filter(function (f) { return /^image\//.test(f.type); });
    if (fs.length) { e.preventDefault(); addFiles(fs); }
  });
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    var a = new Uint8Array(16); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach(function (_, i) { a[i] = Math.random() * 256; });
    return [].map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  sf.addEventListener('submit', function (e) {
    e.preventDefault();
    clearErr(sf);
    var email = val(sf, 'email');
    if (!picked.length) return showErr(sf, 'Add at least one screenshot.', input);
    if (email && !EMAIL.test(email)) return showErr(sf, 'That email looks off. Fix it or leave it blank.', fld(sf, 'email'));
    if (!fld(sf, 'consent').checked) return showErr(sf, 'Tick the box so we know it’s OK to exhibit it.', fld(sf, 'consent'));
    if (fld(sf, 'website').value) { showDone('submit'); return; }   // bot trap
    if (!batch) batch = { day: new Date().toISOString().slice(0, 10), id: uid() };
    var paths = [], n = picked.length, chain = Promise.resolve();
    setBusy(sf, true, 'Uploading 1 of ' + n + '…');
    picked.forEach(function (p, i) {
      chain = chain.then(function () {
        if (p.path) { paths.push(p.path); return; }            // already up from an earlier try
        setBusy(sf, true, 'Uploading ' + (i + 1) + ' of ' + n + '…');
        var path = batch.day + '/' + batch.id + '-' + (i + 1) + '.' + p.ext;
        return upload(path, p.blob, p.type).then(function () { p.path = path; paths.push(path); });
      });
    });
    chain.then(function () {
      setBusy(sf, true, 'Sending…');
      return insert('submissions', { files: paths, credit: val(sf, 'credit') || null, email: email || null, story: val(sf, 'story') || null, consent: true });
    }).then(function () {
      showDone('submit');
      sf.reset(); picked = []; batch = null; renderThumbs();
    }, function (x) { showErr(sf, friendly(x)); }).then(function () { setBusy(sf, false); });
  });
  $('[data-bo-again]', ov).addEventListener('click', function () { showForm('submit'); setTab('submit'); input.focus(); });

  // ---------- little ticket in the top right corner ----------
  var mq = $('#marquee');
  function placeMarquee() {
    var body = document.body, book = document.getElementById('book');
    if (body.classList.contains('mode-feed')) { mq.classList.add('mq-feed'); mq.hidden = false; return; }
    mq.classList.remove('mq-feed');
    if (!book || book.hidden) { mq.hidden = true; return; }
    mq.hidden = false;
    var r = book.getBoundingClientRect(), w = mq.offsetWidth, h = mq.offsetHeight;
    var above = r.top >= h + 26, beside = window.innerWidth - r.right >= w + 30;
    mq.hidden = !(above || beside);                 // no room: the nav's Box Office button covers it
  }
  window.addEventListener('fc:layout', placeMarquee);
  window.addEventListener('resize', function () { setTimeout(placeMarquee, 200); });
  placeMarquee();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeMarquee);
  if (/[?&]boxoffice=(order|submit)\b/.test(q)) openBox(RegExp.$1);
})();
