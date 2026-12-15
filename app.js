(function () {
  'use strict';
  var PAGES = window.BOOK.pages;
  var N = PAGES.length;               // 104: cover, 102 inner pages, back cover
  var LAST = N - 1;
  var NS2 = (N - 2) / 2 + 2;          // cover + inner spreads + back cover
  var view = 'two';
  try { if (localStorage.getItem('fc-view') === 'one') view = 'one'; } catch (e) {}
  function nspreads() { return view === 'one' ? N : NS2; }
  var BAR = 56;
  // ?sideways: this copy of the site sits in a frame that the page around it has turned 90 degrees
  // (see "sideways book" below), so it always shows the book
  var SIDE = (function () {
    try { return /[?&]sideways(?:[=&]|$)/.test(location.search) && window.parent !== window && !!window.parent.fcSideways; } catch (e) { return false; }
  })();
  if (SIDE) document.documentElement.classList.add('sideways');

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var body = document.body;
  var stage = $('#stage'), book = $('#book'), sideL = $('.side-l'), sideR = $('.side-r');
  var feed = $('#feed'), where = $('#where');
  var btnPrev = $('#btn-prev'), btnNext = $('#btn-next'), btnView = $('#btn-view');

  // exhibit number -> page index
  var exPage = {}, exNos = [];
  PAGES.forEach(function (p, i) { if (p.no) { exPage[p.no] = i; exNos.push(p.no); } });
  exNos.sort(function (a, b) { return a - b; });

  function setHash(h) { try { history.replaceState(null, '', h || (location.pathname + location.search)); } catch (e) {} }
  function pad(n) { return ('00' + n).slice(-3); }
  function spreadPages(s) {
    if (view === 'one') return [null, s];
    if (s <= 0) return [null, 0];
    if (s >= NS2 - 1) return [LAST, null];
    return [2 * s - 1, 2 * s];
  }
  function spreadOf(i) { if (view === 'one') return i; return i <= 0 ? 0 : i >= LAST ? NS2 - 1 : Math.ceil(i / 2); }

  // ---------- page factory ----------
  function makePage(i, html) {
    var d = document.createElement('div');
    d.className = 'pg';
    d.innerHTML = html != null ? html : PAGES[i].html;
    d.dataset.page = i;
    d.querySelectorAll('img').forEach(function (img) {
      var m = /img\/exhibits\/ex(\d+)\.jpg/.exec(img.getAttribute('src') || '');
      if (m) { img.classList.add('zoomable'); img.dataset.no = +m[1]; img.removeAttribute('loading'); }
    });
    return d;
  }
  // Cache built page nodes (small LRU) so moving a page between the book and the
  // turning leaf reuses already-decoded images instead of re-creating them (no flash).
  var pageCache = {}, pageOrder = [];
  function getPage(i) {
    var d = pageCache[i];
    if (!d) {
      d = pageCache[i] = makePage(i);
      d.querySelectorAll('img').forEach(function (img) { img.decoding = 'sync'; if (img.decode) img.decode().catch(function () {}); });
    }
    pageOrder = pageOrder.filter(function (x) { return x !== i; }); pageOrder.push(i);
    for (var j = 0; pageOrder.length > 12 && j < pageOrder.length - 1; ) {
      var old = pageOrder[j], n = pageCache[old];
      if (n && n.isConnected) { j++; continue; }
      delete pageCache[old]; pageOrder.splice(j, 1);
    }
    return d;
  }
  function fill(el, i) {
    if (i == null) { el.textContent = ''; return; }
    var d = getPage(i);
    if (el.firstChild === d && el.childNodes.length === 1) return;
    d.style.transform = '';
    el.textContent = '';
    el.appendChild(d);
  }

  // ---------- labels ----------
  function labelFor(list) {
    var nos = [], title = null;
    list.forEach(function (i) {
      if (i == null) return;
      var p = PAGES[i];
      if (p.no) nos.push(p.no);
      else if (/^(Act|Finale)/.test(p.label)) title = p.label.split(':')[0];
      else if (!title) title = p.label;
    });
    if (title && /^(Act|Finale)/.test(title)) return title;
    if (nos.length) return 'No. <b>' + pad(nos[0]) + (nos.length > 1 ? '–' + pad(nos[nos.length - 1]) : '') + '</b>';
    return title || '';
  }

  // ---------- book mode ----------
  var mode = null, cur = 0, busy = null, k = 1;

  function layoutBook() {
    var short = window.innerHeight < 520;
    BAR = short ? 40 : 56;
    var mx = short ? 20 : 48, my = short ? 12 : 36;
    var W = window.innerWidth, H = window.innerHeight - BAR;
    k = view === 'one' ? Math.min((W - mx) / 960, (H - my) / 768) : Math.min((W - mx) / 1920, (H - my) / 768);
    book.classList.toggle('single', view === 'one');
    k = Math.max(k, 0.2);
    book.style.setProperty('--k', k);
  }
  function setClosed(s) {
    book.classList.toggle('closed-front', view === 'one' || s === 0);
    book.classList.toggle('closed-back', view !== 'one' && s === NS2 - 1);
  }
  function edges(n, dir, k) {
    var out = [], u = Math.max(1, k * 1.6);
    for (var i = 1; i <= n; i++) out.push((dir * i * u).toFixed(1) + 'px ' + (i * u * 0.55).toFixed(1) + 'px 0 ' + (i % 2 ? '#d8ccb0' : '#a99b7e'));
    if (n) out.push((dir * (n + 1) * u).toFixed(1) + 'px ' + ((n + 1) * u * 0.55).toFixed(1) + 'px 0 #6d6250');
    return out.join(',');
  }
  function stack(s) {
    var total = nspreads() - 1, f = total ? s / total : 0, max = 7;
    var closed = view === 'one' ? false : (s === 0 || s === NS2 - 1);
    var single = view === 'one';
    var nl = single || closed ? 0 : Math.max(1, Math.round(max * f));
    var nr = closed ? 0 : Math.max(1, Math.round(max * (1 - f)));
    sideL.style.boxShadow = edges(nl, -1, k);
    sideR.style.boxShadow = edges(nr, 1, k);
  }
  function renderSpread(s) {
    var sp = spreadPages(s);
    fill(sideL, sp[0]); fill(sideR, sp[1]);
    stack(s);
    setClosed(s);
    cur = s;
    updateChrome();
    preload(s + 1); preload(s + 2); preload(s - 1);
    nudgeSoon();
  }
  function updateChrome() {
    if (mode === 'book') {
      where.innerHTML = labelFor(spreadPages(cur));
      btnPrev.disabled = cur <= 0;
      btnNext.disabled = cur >= nspreads() - 1;
      var sp = spreadPages(cur), pi = sp[0] != null ? sp[0] : sp[1];
      var h = pi === 0 ? ' ' : '#page-' + pi;
      if (location.hash !== h) setHash(h === ' ' ? '' : h);
    }
  }
  var preloaded = {};
  function preload(s) {
    if (s < 0 || s >= nspreads()) return;
    spreadPages(s).forEach(function (i) {
      if (i == null) return;
      getPage(i);
      if (preloaded[i]) return;
      preloaded[i] = 1;
      var re = /src="([^"]+)"/g, m;
      while ((m = re.exec(PAGES[i].html))) { var im = new Image(); im.src = m[1]; }
    });
  }

  // ---------- "Enter if you dare" / "Flip" nudges ----------
  var nudge = $('#nudge'), nudgeTxt = nudge.querySelector('.nudge-txt'), nudgeT = null;
  function hideNudge() { clearTimeout(nudgeT); nudge.classList.remove('show'); nudge.hidden = true; }
  function nudgeSoon() { hideNudge(); nudgeT = setTimeout(placeNudge, 780); }
  function placeNudge() {
    var flipped = false; try { flipped = !!localStorage.getItem('fc-flipped'); } catch (e) {}
    var atEnd = cur === nspreads() - 1 && document.documentElement.classList.contains('has-box');
    var kind = mode !== 'book' || busy ? null : cur === 0 ? 'enter' : (cur === 1 && !flipped ? 'flip' : (atEnd ? 'order' : null));
    if (!kind) { hideNudge(); return; }
    var r = (kind === 'order' && view !== 'one' ? sideL : sideR).getBoundingClientRect(), W = window.innerWidth, H = window.innerHeight - BAR;
    if (!r.width) { hideNudge(); return; }
    nudgeTxt.textContent = kind === 'enter' ? 'Enter if you dare' : kind === 'order' ? 'Take one home' : 'Flip the page!';
    nudge.setAttribute('aria-label', kind === 'enter' ? 'Open the book' : kind === 'order' ? 'Order a print copy' : 'Turn the page');
    nudge.className = 'nudge ' + kind;
    nudge.hidden = false;
    var nw = nudge.offsetWidth, nh = nudge.offsetHeight, x, y, place;
    if (kind !== 'flip' && W - r.right >= nw + 24) { place = 'right'; x = r.right + 14; y = r.top + r.height * 0.42 - nh / 2; }
    else if (kind === 'flip' && H - r.bottom >= nh + 6) { place = 'below'; x = r.right - nw + 10; y = r.bottom + 4; }
    else { place = 'inside'; x = r.right - nw - 16; y = r.bottom - nh - 16; }
    nudge.classList.add('at-' + place);
    nudge.style.left = Math.max(8, Math.min(x, W - nw - 10)) + 'px'; nudge.style.top = Math.max(8, Math.min(y, H - nh - 4)) + 'px';
    requestAnimationFrame(function () { nudge.classList.add('show'); });
  }
  nudge.addEventListener('click', function (e) {
    e.stopPropagation();
    if (nudge.classList.contains('order')) { hideNudge(); if (window.openBoxOffice) window.openBoxOffice('order'); }
    else turn(1);
  });
  window.addEventListener('resize', function () { if (!nudge.hidden) nudgeSoon(); });

  function finishTurn() {
    if (!busy) return;
    var b = busy; busy = null;
    clearTimeout(b.t);
    if (b.leaf.parentNode) b.leaf.parentNode.removeChild(b.leaf);
    renderSpread(b.to);
  }
  function turn(dir) {
    if (dir > 0 && cur >= 1) { try { localStorage.setItem('fc-flipped', '1'); } catch (e) {} }
    hideNudge();
    if (busy) finishTurn();
    var to = cur + dir;
    if (to < 0 || to >= nspreads()) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { renderSpread(to); return; }
    if (view === 'one') { turnSingle(dir, to); return; }
    var now = spreadPages(cur), nxt = spreadPages(to);
    var leaf = document.createElement('div');
    leaf.className = 'leaf ' + (dir > 0 ? 'fwd' : 'back');
    var a = document.createElement('div'); a.className = 'face a';
    var b = document.createElement('div'); b.className = 'face b';
    leaf.appendChild(a); leaf.appendChild(b);
    if (dir > 0) {
      fill(a, now[1]); fill(b, nxt[0]);
      fill(sideR, nxt[1]);                 // revealed underneath
    } else {
      fill(a, now[0]); fill(b, nxt[1]);
      fill(sideL, nxt[0]);
    }
    [a, b].forEach(function (f) { var pg = f.firstChild; if (pg) pg.style.transform = 'scale(' + k + ')'; });
    book.appendChild(leaf);
    setClosed(to);
    busy = { leaf: leaf, to: to };
    void leaf.offsetWidth;
    leaf.classList.add('turning');
    busy.t = setTimeout(finishTurn, 900);
    cur = to; updateChrome(); cur = dir > 0 ? to - 1 : to + 1; // label early, state on finish
    leaf.addEventListener('transitionend', function (e) { if (e.target === leaf && e.propertyName === 'transform') finishTurn(); });
  }

  function turnSingle(dir, to) {
    var leaf = document.createElement('div');
    leaf.className = 'leaf fwd single-leaf';
    var a = document.createElement('div'); a.className = 'face a';
    var b = document.createElement('div'); b.className = 'face b paper-ch-l';
    leaf.appendChild(a); leaf.appendChild(b);
    if (dir > 0) { fill(a, cur); fill(sideR, to); }
    else { fill(a, to); }
    var pg = a.firstChild; if (pg) pg.style.transform = 'scale(' + k + ')';
    if (dir < 0) { leaf.style.transition = 'none'; leaf.classList.add('turning'); }
    book.appendChild(leaf);
    var from = cur;
    busy = { leaf: leaf, to: to };
    void leaf.offsetWidth;
    if (dir > 0) leaf.classList.add('turning');
    else { leaf.style.transition = ''; void leaf.offsetWidth; leaf.classList.remove('turning'); }
    busy.t = setTimeout(finishTurn, 900);
    cur = to; updateChrome(); cur = from;
    leaf.addEventListener('transitionend', function (e) { if (e.target === leaf && e.propertyName === 'transform') finishTurn(); });
  }

  function setView(v) {
    if (busy) finishTurn();
    var sp = spreadPages(cur), keep = sp[1] != null ? sp[1] : sp[0];
    if (view === 'two' && sp[0] != null && sp[1] != null && PAGES[sp[0]].no && !PAGES[sp[1]].no) keep = sp[0];
    view = v;
    try { localStorage.setItem('fc-view', v); } catch (e) {}
    btnView.textContent = v === 'one' ? 'Two pages' : 'One page';
    btnView.setAttribute('aria-label', v === 'one' ? 'Show two pages at a time' : 'Show one page at a time');
    if (mode === 'book') { layoutBook(); renderSpread(spreadOf(keep)); }
    laidOut();
  }
  function laidOut() { sideFlag(); try { window.dispatchEvent(new Event('fc:layout')); } catch (e) {} }

  // ---------- feed mode ----------
  var feedBuilt = false, fk = 1, io = null;
  function buildFeed() {
    if (feedBuilt) return;
    feedBuilt = true;
    var frag = document.createDocumentFragment();
    PAGES.forEach(function (p, i) {
      if (p.kind === 'pano-r') return;
      var slot = document.createElement('section');
      slot.className = 'slot';
      slot.id = 'feed-' + i;
      slot.dataset.page = i;
      var wide = p.kind === 'pano-l';
      slot.dataset.wide = wide ? 1 : 0;
      var pg = makePage(i, wide ? p.full : p.html);
      if (wide) pg.style.width = '1920px';
      pg.querySelectorAll('img').forEach(function (im) { im.setAttribute('loading', 'lazy'); });
      slot.appendChild(pg);
      frag.appendChild(slot);
    });
    var end = document.createElement('aside');
    end.className = 'feed-end';
    end.innerHTML = '<p>That&rsquo;s the show, folks</p>' +
      '<button type="button" class="bo-stub" data-booth="order"><span>Now accepting</span>Print orders</button>' +
      '<button type="button" class="bo-stub" data-booth="submit"><span>Volume II</span>Submit your freaks</button>';
    frag.appendChild(end);
    feed.appendChild(frag);
    io = new IntersectionObserver(function (ents) {
      ents.forEach(function (e) {
        if (e.isIntersecting) {
          var i = +e.target.dataset.page;
          where.innerHTML = labelFor([i]);
          var h = i === 0 ? '' : '#page-' + i;
          if (location.hash !== h) setHash(h);
        }
      });
    }, { rootMargin: '-45% 0px -45% 0px' });
    feed.querySelectorAll('.slot').forEach(function (s) { io.observe(s); });
  }
  function layoutFeed() {
    var w = Math.min(window.innerWidth, 960);
    feed.querySelectorAll('.slot').forEach(function (s) {
      var wide = s.dataset.wide === '1';
      var sc = w / (wide ? 1920 : 960);
      s.style.height = (768 * sc) + 'px';
      s.firstChild.style.transform = 'scale(' + sc + ')';
    });
  }
  function feedGo(i, smooth) {
    if (PAGES[i] && PAGES[i].kind === 'pano-r') i -= 1;
    var el = document.getElementById('feed-' + i);
    if (el) el.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'center' });
  }

  // ---------- mode switching ----------
  function wantMode() {
    if (SIDE) return 'book';
    var W = window.innerWidth, H = window.innerHeight;
    return (W >= 560 && W / H > 1.15) ? 'book' : 'feed';
  }
  function currentPage() {
    if (mode === 'book') { var sp = spreadPages(cur); return sp[0] != null ? sp[0] : sp[1]; }
    var best = 0, bd = 1e9, mid = window.innerHeight / 2;
    feed.querySelectorAll('.slot').forEach(function (s) {
      var r = s.getBoundingClientRect(), d = Math.abs(r.top + r.height / 2 - mid);
      if (d < bd) { bd = d; best = +s.dataset.page; }
    });
    return best;
  }
  function applyMode(page) {
    var m = wantMode();
    if (m !== mode) {
      var keep = page != null ? page : (mode ? currentPage() : null);
      mode = m;
      body.classList.toggle('mode-book', m === 'book');
      body.classList.toggle('mode-feed', m === 'feed');
      book.hidden = m !== 'book';
      feed.hidden = m !== 'feed';
      stage.style.position = m === 'book' ? 'fixed' : 'static';
      if (m === 'book') { layoutBook(); renderSpread(spreadOf(keep || 0)); }
      else { buildFeed(); layoutFeed(); if (keep) feedGo(keep, false); }
    } else if (m === 'book') { layoutBook(); renderSpread(cur); }
    else layoutFeed();
    laidOut();
  }

  function goPage(i, smooth) {
    i = Math.max(0, Math.min(LAST, i));
    if (mode === 'book') { if (busy) finishTurn(); renderSpread(spreadOf(i)); }
    else feedGo(i, smooth);
  }

  function fromHash() {
    var h = location.hash, m;
    if ((m = /^#page-(\d+)$/.exec(h))) return +m[1];
    if ((m = /^#exhibit-(\d+)$/.exec(h)) && exPage[+m[1]] != null) return exPage[+m[1]];
    return null;
  }

  // ---------- contents ----------
  var contents = $('#contents');
  (function buildContents() {
    var list = $('#contents-list');
    var items = [{ k: '', t: 'Cover', p: 0 }, { k: '', t: 'Welcome to the Freak Show', p: 3 }, { k: '', t: 'Forewarning', p: 6 }];
    PAGES.forEach(function (p, i) {
      if (/^(Act|Finale)/.test(p.label) && p.label.indexOf(':') > 0) {
        var parts = p.label.split(':');
        items.push({ k: parts[0].trim().toUpperCase(), t: parts[1].trim(), p: i });
      }
    });
    items.push({ k: '', t: 'Fin.', p: LAST - 3 }, { k: '', t: 'Back cover', p: LAST });
    items.forEach(function (it) {
      var li = document.createElement('li');
      li.innerHTML = '<a href="#page-' + it.p + '" data-goto="' + it.p + '"><span class="k">' + it.k + '</span><span class="t">' + it.t +
        '</span><span class="d"></span><span class="n">' + (it.p > 0 && it.p < LAST ? it.p - 1 : '') + '</span></a>';
      list.appendChild(li);
    });
  })();
  function openOverlay(el) { el.hidden = false; var c = el.querySelector('.close'); if (c) c.focus(); }
  function closeOverlay(el) { el.hidden = true; }

  // ---------- lightbox ----------
  var lb = $('#lightbox'), lbImg = $('#lb-img'), lbNo = $('#lb-no'), lbCur = null;
  lbImg.decoding = 'sync';
  function lbShow(no) {
    lbCur = no;
    var p = PAGES[exPage[no]];
    var img = (p.html.match(/<img [^>]*>/) || [''])[0];
    var alt = (img.match(/alt="([^"]*)"/) || ['', ''])[1];
    lbImg.src = 'img/exhibits/ex' + pad(no) + '.jpg';
    lbImg.alt = alt;
    lbNo.textContent = 'No. ' + pad(no);
    if (window.heckleShow) window.heckleShow(no);
    var i = exNos.indexOf(no);
    [exNos[i - 1], exNos[i + 1]].forEach(function (n) { if (n) { var im = new Image(); im.src = 'img/exhibits/ex' + pad(n) + '.jpg'; } });
  }
  function lbStep(d) {
    var i = exNos.indexOf(lbCur) + d;
    if (i < 0 || i >= exNos.length) return;
    lbShow(exNos[i]);
  }
  function lbOpen(no) { lbShow(no); openOverlay(lb); }
  function lbClose() {
    closeOverlay(lb);
    if (window.heckleHide) window.heckleHide();
    if (lbCur != null) {
      var pi = exPage[lbCur];
      if (mode === 'book' && spreadOf(pi) !== cur) goPage(pi);
      else if (mode === 'feed') feedGo(pi, false);
    }
  }
  $('.lb-prev').addEventListener('click', function () { lbStep(-1); });
  $('.lb-next').addEventListener('click', function () { lbStep(1); });

  // ---------- events ----------
  document.addEventListener('click', function (e) {
    var t = e.target;
    var z = t.closest && t.closest('.zoomable');
    if (z && !busy) { e.preventDefault(); lbOpen(+z.dataset.no); return; }
    var g = t.closest && t.closest('[data-goto]');
    if (g) { e.preventDefault(); closeOverlay(contents); goPage(+g.dataset.goto, true); return; }
    if (t.closest && t.closest('[data-close]')) { var ov = t.closest('.overlay'); if (ov === lb) lbClose(); else closeOverlay(ov); return; }
    if (t === lb || t === contents) { if (t === lb) lbClose(); else closeOverlay(contents); return; }
    if (mode === 'book' && lb.hidden && contents.hidden) {
      if (view === 'one' && t.closest('.side-r')) { var r = sideR.getBoundingClientRect(); turn(e.clientX < r.left + r.width * 0.3 ? -1 : 1); }
      else if (t.closest('.side-r') || t.closest('.leaf.fwd')) turn(1);
      else if (t.closest('.side-l') || t.closest('.leaf.back')) turn(-1);
    }
  });
  btnView.addEventListener('click', function () { setView(view === 'one' ? 'two' : 'one'); });
  btnPrev.addEventListener('click', function () { turn(-1); });
  btnNext.addEventListener('click', function () { turn(1); });
  $('#btn-contents').addEventListener('click', function () { openOverlay(contents); });
  $('#btn-random').addEventListener('click', function () {
    var no = exNos[Math.floor(Math.random() * exNos.length)];
    goPage(exPage[no], true);
  });

  function boxOpen() { return document.documentElement.classList.contains('bo-open'); }
  document.addEventListener('keydown', function (e) {
    if (sw) { if (e.key === 'Escape') closeSideways(); return; }
    if (e.metaKey || e.ctrlKey || e.altKey || boxOpen()) return;
    if (!lb.hidden) {
      if (e.key === 'Escape') lbClose();
      else if (e.key === 'ArrowRight') lbStep(1);
      else if (e.key === 'ArrowLeft') lbStep(-1);
      return;
    }
    if (!contents.hidden) { if (e.key === 'Escape') closeOverlay(contents); return; }
    if (SIDE && e.key === 'Escape' && !document.documentElement.classList.contains('hk-open')) { window.fcUpright(); return; }
    if (mode !== 'book') return;
    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') { e.preventDefault(); turn(1); }
    else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); turn(-1); }
    else if (e.key === 'Home') goPage(0);
    else if (e.key === 'End') goPage(LAST);
  });

  // swipe: book pages and lightbox
  var tx = null, ty = null;
  document.addEventListener('touchstart', function (e) { if (e.touches.length === 1) { tx = e.touches[0].clientX; ty = e.touches[0].clientY; } }, { passive: true });
  document.addEventListener('touchend', function (e) {
    if (tx == null) return;
    if (boxOpen() || !contents.hidden) { tx = null; return; }
    var dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty;
    tx = null;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (!lb.hidden) lbStep(dx < 0 ? 1 : -1);
    else if (mode === 'book') turn(dx < 0 ? 1 : -1);
  }, { passive: true });

  var rt;
  window.addEventListener('resize', function () { clearTimeout(rt); rt = setTimeout(function () { applyMode(); }, 120); });
  window.addEventListener('hashchange', function () { var p = fromHash(); if (p != null) goPage(p); });

  // ---------- loader ----------
  var loader = $('#loader'), ldNo = null;

  // in-app browsers (Instagram, Facebook, Threads, TikTok...) never turn, so the tip shows on every visit there
  var inApp = /Instagram|FBAN|FBAV|FB_IAB|FBIOS|Barcelona|Threads|TikTok|musical_ly|Bytedance|Snapchat|LinkedInApp/i.test(navigator.userAgent || '');
  function rotateHint() {
    var h = $('#rotate-hint');
    if (!h || !canSide()) return;
    if (!inApp) try { if (sessionStorage.getItem('fc-rot')) return; sessionStorage.setItem('fc-rot', '1'); } catch (e) {}
    h.hidden = false;
    requestAnimationFrame(function () { h.classList.add('show'); });
    var t = setTimeout(hide, inApp ? 15000 : 9000);
    function hide() {
      clearTimeout(t); window.removeEventListener('resize', onResize);
      h.classList.remove('show'); setTimeout(function () { h.hidden = true; }, 500);
    }
    function onResize() { if (window.innerWidth > window.innerHeight) hide(); }
    h.addEventListener('click', function () { hide(); openSideways(); });
    window.addEventListener('resize', onResize);
  }

  // ---------- sideways book ----------
  // Instagram's in-app browser (and any phone with rotation lock on) stays upright when the phone turns,
  // so the page never gets a landscape screen and never switches to the book. Instead we turn the book:
  // a frame the size of the screen, rotated 90 degrees, holding the site in book mode (?sideways).
  var touchy = !!(window.matchMedia && matchMedia('(hover: none)').matches && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window));
  function canSide() { return !SIDE && touchy && mode === 'feed' && window.innerHeight > window.innerWidth && window.innerHeight >= 460; }
  function sideFlag() { document.documentElement.classList.toggle('can-side', canSide()); }
  var sw = null, swPushed = false, swAfter = null;
  function swFit() {
    if (!sw) return;
    var W = sw.safe.clientWidth, H = sw.safe.clientHeight, st = sw.spin.style;
    st.width = H + 'px'; st.height = W + 'px';
    st.transform = 'translate(' + W + 'px,0) rotate(90deg)';
  }
  function swResize() {
    if (!sw) return;
    if (window.innerWidth > window.innerHeight) closeSideways();   // the browser turned after all: use the real thing
    else swFit();
  }
  function openSideways() {
    if (sw || SIDE) return;
    var p = currentPage();
    var q = location.search.replace(/([?&]boxoffice)=[^&]*/, '$1');
    var el = document.createElement('div');
    el.className = 'sw';
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'The book, sideways');
    el.innerHTML = '<div class="sw-safe"><div class="sw-spin"><div class="sw-wait"><b>Turn your phone sideways</b><span>The big top is going up&hellip;</span></div></div></div>';
    var f = document.createElement('iframe');
    f.className = 'sw-frame';
    f.title = 'Fakebook Circusplace, sideways';
    f.src = location.pathname + (q ? q + '&' : '?') + 'sideways' + (p ? '#page-' + p : '');
    var me = sw = { el: el, safe: el.firstChild, spin: el.firstChild.firstChild, frame: f, t0: Date.now() };
    function ready() {
      if (sw !== me || el.classList.contains('ready')) return;
      el.classList.add('ready');
      // nudge the frame's size for a moment: WebKit sometimes leaves a frame unpainted until it reflows
      f.style.height = 'calc(100% - 1px)';
      setTimeout(function () { f.style.height = ''; }, 60);
    }
    f.addEventListener('load', function () { setTimeout(ready, Math.max(0, 700 - (Date.now() - me.t0))); });
    setTimeout(ready, 6000);
    body.appendChild(el);
    document.documentElement.classList.add('sw-open');
    swFit();
    // only now add the frame: WebKit (Instagram's engine on iPhone) works out which part of a frame it has to
    // paint from its first layout, and doesn't redo it when the frame turns, leaving part of the book blank
    me.spin.appendChild(f);
    window.addEventListener('resize', swResize);
    try {                                   // the back button closes it; we put the reader on their page ourselves
      history.scrollRestoration = 'manual';
      history.pushState({ fcsw: 1 }, ''); swPushed = true;
    } catch (e) {}
  }
  function closeSideways(action, fromPop) {
    if (!sw) return;
    var p = null;
    try { p = sw.frame.contentWindow.fcPage(); } catch (e) {}       // the page they turned to
    window.removeEventListener('resize', swResize);
    if (sw.el.parentNode) sw.el.parentNode.removeChild(sw.el);
    sw = null;
    document.documentElement.classList.remove('sw-open');
    function after() {
      if (wantMode() !== mode) applyMode(p);
      else if (p != null) goPage(p);
      if (action && action.box && window.openBoxOffice) window.openBoxOffice(action.box);
      else if (action && action.heckle != null && window.heckleOpen) {
        if (action.heckle && exPage[action.heckle] != null) lbOpen(action.heckle);
        window.heckleOpen(action.heckle);
      }
    }
    if (swPushed && !fromPop) {          // take back the history entry we added, then land on the page
      swPushed = false; swAfter = after;
      history.back();
      setTimeout(function () { if (swAfter === after) { swAfter = null; after(); } }, 700);
    } else { swPushed = false; after(); }
  }
  window.addEventListener('popstate', function () {
    if (sw) { closeSideways(null, true); return; }
    if (swAfter) { var f = swAfter; swAfter = null; f(); }
  });
  if (SIDE) {
    // typing (heckles, the Box Office) happens upright: the keyboard can't turn sideways
    window.fcUpright = function (action) { try { window.parent.fcSideways.close(action || null); } catch (e) {} };
    window.fcPage = function () { return currentPage(); };
    $('#btn-upright').addEventListener('click', function (e) { e.stopPropagation(); window.fcUpright(); });
  } else {
    window.fcSideways = { close: function (a) { setTimeout(function () { closeSideways(a); }, 0); } };
    $('#btn-side').addEventListener('click', function (e) { e.stopPropagation(); openSideways(); });
  }

  // whimsical bouncy letters in the logo
  // big-top marquee arch on the first line of the logo
  document.querySelectorAll('.logo > span:first-child').forEach(function (s) {
    var t = s.textContent, n = t.length; s.textContent = '';
    t.split('').forEach(function (c, i) {
      var e = document.createElement('i'), x = (i - (n - 1) / 2) / ((n - 1) / 2); e.textContent = c;
      e.style.transform = 'translateY(' + (x * x * 0.18).toFixed(3) + 'em) rotate(' + (x * 9).toFixed(1) + 'deg)';
      s.appendChild(e);
    });
  });
  function runLoader() {
    if (SIDE) { loader.hidden = true; body.classList.remove('is-loading'); return; }
    var urls = ['img/wood.jpg', 'img/cover.jpg', 'img/panorama-outside.jpg', 'img/paper/charcoal-l.jpg', 'img/paper/charcoal-r.jpg',
      'img/paper/black.jpg', 'img/paper/red.jpg', 'img/paper/stripes.jpg', 'img/paper/glue.jpg'];
    var p0 = fromHash();
    if (p0) (PAGES[p0].html.match(/img\/exhibits\/ex\d+\.jpg/g) || []).forEach(function (u) { urls.push(u); });
    var done = 0, total = urls.length + 1, shown = 0, target = 0, t0 = Date.now(), finished = false;
    function tick() {
      if (shown < target) shown = Math.min(target, shown + 2);
      if (ldNo) ldNo.textContent = 'No. ' + pad(shown);
      if (shown >= 84 && Date.now() - t0 > 3300) { finish(); return; }
      requestAnimationFrame(tick);
    }
    function bump() { done++; target = Math.round(84 * done / total); }
    function finish() {
      if (finished) return; finished = true;
      setTimeout(rotateHint, 900);
      loader.classList.add('done');
      body.classList.remove('is-loading');
      setTimeout(function () { loader.hidden = true; }, 700);
    }
    urls.forEach(function (u) { var im = new Image(); im.onload = im.onerror = bump; im.src = u; });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(bump); else bump();
    requestAnimationFrame(tick);
    setTimeout(function () { target = 84; }, 8000);
  }

  // ---------- boot ----------
  btnView.textContent = view === 'one' ? 'Two pages' : 'One page';
  applyMode(fromHash() || 0);
  runLoader();
})();
