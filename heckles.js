/* Heckles: live viewer commentary on each exhibit.
   Backend: Supabase (set HECKLE_CONFIG in heckle-config.js). Without config the feature stays hidden,
   except with ?heckle-demo in the URL, which uses a local in-browser mock for previewing. */
(function () {
  var cfg = window.HECKLE_CONFIG || {};
  var demo = /[?&]heckle-demo\b/.test(location.search);
  var api = null;

  if (cfg.supabaseUrl && cfg.anonKey) {
    var base = cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/heckles';
    var H = { apikey: cfg.anonKey };
    api = {
      list: function (no) {
        return fetch(base + '?select=id,name,body,created_at&exhibit=eq.' + no + '&order=created_at.asc&limit=300', { headers: H })
          .then(function (r) { if (!r.ok) throw r; return r.json(); });
      },
      add: function (no, name, body) {
        return fetch(base, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Prefer: 'return=representation' }, H),
          body: JSON.stringify({ exhibit: no, name: name || null, body: body }) })
          .then(function (r) { if (!r.ok) throw r; return r.json(); }).then(function (a) { return a[0]; });
      },
      counts: function () {
        return fetch(cfg.supabaseUrl.replace(/\/$/, '') + '/rest/v1/heckle_counts?select=exhibit,n', { headers: H })
          .then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; });
      }
    };
  } else if (demo) {
    var K = 'fc-heckle-demo';
    var all = function () { try { return JSON.parse(localStorage.getItem(K)) || []; } catch (e) { return []; } };
    api = {
      list: function (no) { return Promise.resolve(all().filter(function (h) { return h.exhibit === no; })); },
      add: function (no, name, body) {
        var h = { id: Date.now(), exhibit: no, name: name || null, body: body, created_at: new Date().toISOString() };
        var a = all(); a.push(h); localStorage.setItem(K, JSON.stringify(a)); return Promise.resolve(h);
      },
      counts: function () {
        var m = {}; all().forEach(function (h) { m[h.exhibit] = (m[h.exhibit] || 0) + 1; });
        return Promise.resolve(Object.keys(m).map(function (k) { return { exhibit: +k, n: m[k] }; }));
      }
    };
  }
  if (!api) return;
  document.documentElement.classList.add('has-heckles');

  var $ = function (s) { return document.querySelector(s); };
  var lb = $('#lightbox'), panel = $('#heckles'), list = $('#hk-list'), form = $('#hk-form'),
      nameIn = $('#hk-name'), bodyIn = $('#hk-body'), left = $('#hk-left'), btn = $('#hk-toggle'), cnt = $('#hk-count'),
      title = $('#hk-title'), send = $('#hk-send');
  var navBtn = $('#btn-heckle'), sub = $('#hk-sub'), root = document.documentElement;
  var cur = null, timer = null, seen = {}, counts = {}, lastPost = 0;
  try { nameIn.value = localStorage.getItem('fc-heckle-name') || ''; } catch (e) {}

  function ago(t) {
    var s = Math.max(1, (Date.now() - new Date(t).getTime()) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function row(h, fresh) {
    var li = document.createElement('li');
    li.className = 'hk-item' + (fresh ? ' fresh' : '');
    li.innerHTML = '<div class="hk-meta"><b>' + esc(h.name || 'Anonymous rube') + '</b><time datetime="' + esc(h.created_at) + '">' + ago(h.created_at) + '</time></div><p>' + esc(h.body) + '</p>';
    return li;
  }
  function setCount(no, n) {
    counts[no] = n;
    if (no === cur) cnt.textContent = n ? n : '';
  }
  function render(no, items, initial) {
    if (no !== cur) return;
    if (initial) { list.innerHTML = ''; seen = {}; }
    var added = false;
    items.forEach(function (h) {
      if (seen[h.id]) return; seen[h.id] = 1;
      list.appendChild(row(h, !initial)); added = true;
    });
    list.querySelectorAll('time').forEach(function (t) { t.textContent = ago(t.getAttribute('datetime')); });
    panel.classList.toggle('empty', !list.children.length);
    setCount(no, list.children.length);
    if (added) list.scrollTop = list.scrollHeight;
  }
  function load(initial) {
    var no = cur; if (no == null) return;
    api.list(no).then(function (items) { render(no, items, initial); }).catch(function () {});
  }
    function poll() { clearInterval(timer); timer = setInterval(function () { if (root.classList.contains('hk-open') && !document.hidden) load(false); }, 4000); }

  // called by app.js whenever the lightbox shows an exhibit
  function setCtx(no) {
    cur = no;
    root.classList.toggle('hk-ex', !!no);
    title.textContent = no ? 'No. ' + String(no).padStart(3, '0') : 'The Whole Show';
    sub.textContent = no ? '' : 'Overall feedback for the ringmaster. Love it, hate it, tell us.';
    bodyIn.placeholder = no ? 'Shout something from the bleachers...' : 'What did you think of the show?';
    cnt.textContent = counts[no] ? counts[no] : '';
    list.innerHTML = ''; seen = {}; panel.classList.add('empty');
    load(true); poll();
  }
  function setOpen(open) {
    root.classList.toggle('hk-open', open);
    btn.setAttribute('aria-expanded', open); navBtn.setAttribute('aria-expanded', open && cur === 0);
    if (!open) { clearInterval(timer); timer = null; }
    else if (window.matchMedia('(min-width:900px)').matches) setTimeout(function () { bodyIn.focus(); }, 300);
  }
  window.heckleShow = function (no) { setCtx(no); };
  window.heckleHide = function () { if (cur !== 0) setOpen(false); };
  window.heckleOpen = function (no) { if (cur !== no) setCtx(no); setOpen(true); };
  navBtn.addEventListener('click', function (e) {
    e.stopPropagation();
    if (root.classList.contains('hk-open') && cur === 0) { setOpen(false); return; }
    setCtx(0); setOpen(true);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && root.classList.contains('hk-open') && cur === 0) setOpen(false);
  });

  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    setOpen(!root.classList.contains('hk-open'));
  });
  $('#hk-close').addEventListener('click', function (e) { e.stopPropagation(); setOpen(false); });
  panel.addEventListener('click', function (e) { e.stopPropagation(); });
  panel.addEventListener('keydown', function (e) { if (e.key !== 'Escape') e.stopPropagation(); });

  bodyIn.addEventListener('input', function () { left.textContent = 280 - bodyIn.value.length; });
  bodyIn.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit')); } });
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var body = bodyIn.value.trim(), name = nameIn.value.trim().slice(0, 40);
    if (!body || cur == null) return;
    var wait = 10000 - (Date.now() - lastPost);
    if (wait > 0) { form.dataset.msg = 'Easy, tiger. ' + Math.ceil(wait / 1000) + 's'; return; }
    form.dataset.msg = ''; send.disabled = true;
    try { localStorage.setItem('fc-heckle-name', name); } catch (er) {}
    var no = cur;
    api.add(no, name, body.slice(0, 280)).then(function (h) {
      lastPost = Date.now(); bodyIn.value = ''; left.textContent = 280;
      if (h) render(no, [h], false);
    }).catch(function () { form.dataset.msg = 'The ringmaster dropped that one. Try again.'; })
      .then(function () { send.disabled = false; });
  });

  // sideways book: you can read the heckles, but typing happens upright (the keyboard can't turn)
  if (window.fcUpright) {
    var up = document.createElement('button');
    up.type = 'button'; up.className = 'hk-upright';
    up.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true"><rect x="16" y="6" width="16" height="28" rx="3"/><path d="M8 30a16 16 0 0 0 16 12"/><path d="M20 40l4 2-2 4"/></svg>Turn upright to heckle';
    form.parentNode.insertBefore(up, form);
    up.addEventListener('click', function (e) { e.stopPropagation(); window.fcUpright({ heckle: cur || 0 }); });
  }

  api.counts().then(function (rows) { rows.forEach(function (r) { counts[r.exhibit] = r.n; }); if (cur != null) setCount(cur, counts[cur] || 0); });
})();
