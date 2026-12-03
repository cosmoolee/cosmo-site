/* Cosmo — fills each page from /content/site.json and /content/projects.json.
   You never need to edit this file to change images or text: use /admin. */
(function () {
  'use strict';

  var page = document.body.getAttribute('data-page');
  var params = new URLSearchParams(location.search);

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  // *text* -> italic, blank line -> new paragraph
  function inline(s) { return esc(s).replace(/\*([^*]+)\*/g, '<i>$1</i>'); }
  function paras(text) {
    return String(text || '').split(/\n\s*\n/).filter(function (p) { return p.trim(); })
      .map(function (p) { return '<p>' + inline(p.trim()).replace(/\n/g, '<br>') + '</p>'; }).join('');
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function $(sel) { return document.querySelector(sel); }
  function getJSON(url) {
    return fetch(url, { cache: 'no-cache' }).then(function (r) {
      if (!r.ok) throw new Error(url + ' ' + r.status);
      return r.json();
    });
  }
  function nameBlock(site) {
    // set like the home page: EB Garamond, name over spaced pinyin
    // inner pages: just the name (the pinyin line is on the home page only)
    return '<span class="oh-cosmo">' + esc(site.name || 'Cosmo') + '</span>';
  }
  function findProject(data, slug) {
    var list = (data && data.projects) || [];
    for (var i = 0; i < list.length; i++) if (list[i].slug === slug) return list[i];
    return list[0];
  }

  var ICON_BOOK = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3"/><path d="M8 7h7"/></svg>';
  var ICON_CAMERA = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  // small image on a project / statement page: the project's own one, else the default
  function projectEmblem(site, p) {
    return (p && p.emblem) || (site.emblems && site.emblems[0] && site.emblems[0].image) || '';
  }
  // captioned images first, then the batch-added ones that are not already in that list
  function projectImages(p) {
    var list = (p.images || []).filter(function (x) { return x && (x.image || x.text); });
    var used = {};
    list.forEach(function (x) { if (x.image) used[x.image] = 1; });
    (p.more_images || []).forEach(function (src) {
      if (src && !used[src]) { used[src] = 1; list.push({ image: src }); }
    });
    return list;
  }

  /* ---------------- HOME (zero gravity) ---------------- */
  function renderHome(site, data) {
    if (site.name) $('#oh-cosmo').textContent = site.name;
    if (site.pinyin) $('#oh-pinyin').textContent = site.pinyin;
    $('#contact').href = 'mailto:' + (site.email || '');
    var tag = site.tagline == null ? 'everything here is slowly falling around the same small picture' : site.tagline;
    $('#tagline').textContent = tag;

    // one small picture in the centre: the first one in Settings
    var em = (site.emblems || []).filter(function (e) { return e && e.image; })[0];
    if (em) $('#emblem img').src = em.image; else $('#emblem').hidden = true;

    // every project gets an orbit of its own (add a project → one more ring);
    // books and zines share the innermost orbit and turn the other way
    var bodies = [], books = site.books || [], projects = data.projects || [];
    var ringCount = projects.length + (books.length ? 1 : 0);
    books.forEach(function (bk, i) {
      bodies.push({ title: bk.title, note: bk.note, href: bk.project ? '/project.html?p=' + encodeURIComponent(bk.project) : '',
        ring: 0, phase: i / books.length + 0.25, small: true });
    });
    projects.forEach(function (p, i) {
      bodies.push({ title: p.title, note: p.note, href: '/project.html?p=' + encodeURIComponent(p.slug),
        ring: i + (books.length ? 1 : 0), phase: (i * 0.382) % 1 });
    });
    // inner orbits turn faster; books go the other way round
    function period(r) { return 90 + 40 * r; }
    function dir(r) { return books.length && r === 0 ? -1 : 1; }

    $('#bodies').innerHTML = bodies.map(function (b) {
      var inner = '<span class="oh-title' + (b.small ? ' small' : '') + '">' + esc(b.title) + '</span>' +
        (b.note ? '<i class="oh-note">' + esc(b.note) + '</i>' : '');
      var body = b.href ? '<a class="oh-body" href="' + b.href + '">' + inner + '</a>' : '<span class="oh-body">' + inner + '</span>';
      return '<li class="oh-arm">' + body + '</li>';
    }).join('');
    var ringBox = $('#rings'), ringEls = [];
    for (var r = 0; r < ringCount; r++) { var d = document.createElement('span'); d.className = 'oh-ring'; ringBox.appendChild(d); ringEls.push(d); }

    var space = $('#space'), stage = $('#stage');
    var arms = Array.prototype.slice.call(document.querySelectorAll('.oh-arm'));
    bodies.forEach(function (b, i) { b.el = arms[i].firstChild; b.t = 0; b.held = false; });
    var phone = window.matchMedia('(max-width: 700px)');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');

    // orbit sizes for the current window. Desktop: circles. Phone: tall ellipses.
    // Each orbit stays wide enough that a name passing beside the picture never covers it.
    var geo = [];
    function measure() {
      var w = stage.clientWidth, h = stage.clientHeight, n = Math.max(1, ringCount - 1);
      var emHalf = $('#emblem').offsetWidth / 2;
      geo = [];
      if (phone.matches) {
        var lab = 66, rxMin = emHalf + lab + 6, rxMax = Math.max(rxMin, w / 2 - lab - 4);
        for (var i = 0; i < ringCount; i++) {
          var k = ringCount > 1 ? i / n : 1;
          geo.push({ rx: rxMin + (rxMax - rxMin) * k, ry: h * (0.16 + 0.29 * k) });
        }
      } else {
        var half = 110, rMin = emHalf + half + 12;
        var rMax = Math.max(rMin, Math.min(430, w / 2 - half - 20, h / 2 - 30));
        for (var j = 0; j < ringCount; j++) {
          var r2 = rMin + (rMax - rMin) * (ringCount > 1 ? j / n : 1);
          geo.push({ rx: r2, ry: r2 });
        }
      }
      ringEls.forEach(function (el, i) { el.style.width = 2 * geo[i].rx + 'px'; el.style.height = 2 * geo[i].ry + 'px'; });
    }
    function place() {
      bodies.forEach(function (b) {
        var g = geo[b.ring]; if (!g) return;
        var a = 2 * Math.PI * (b.phase + dir(b.ring) * b.t / period(b.ring));
        b.el.style.transform = 'translate(-50%, -50%) translate(' + (Math.cos(a) * g.rx).toFixed(1) + 'px, ' + (Math.sin(a) * g.ry).toFixed(1) + 'px)';
      });
    }
    var last = 0;
    function tick(now) {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // only the name under the pointer (or finger, or keyboard focus) stops; the rest keep moving
      bodies.forEach(function (b) { if (!b.held) b.t += dt; });
      place();
      if (!still.matches) requestAnimationFrame(tick); else last = 0;
    }
    function start() { measure(); place(); if (!still.matches) { last = 0; requestAnimationFrame(tick); } }

    bodies.forEach(function (b) {
      var el = b.el, timer;
      el.addEventListener('mouseenter', function () { b.held = true; });
      el.addEventListener('mouseleave', function () { b.held = false; });
      el.addEventListener('focus', function () { b.held = true; });
      el.addEventListener('blur', function () { b.held = false; });
      el.addEventListener('touchstart', function () { clearTimeout(timer); b.held = true; }, { passive: true });
      el.addEventListener('touchend', function () { timer = setTimeout(function () { b.held = false; }, 1500); });
    });
    window.addEventListener('resize', function () { measure(); place(); });
    (still.addEventListener ? still.addEventListener('change', start) : still.addListener(start));
    start();

    var social = '';
    if (site.xiaohongshu) social += '<a href="' + esc(site.xiaohongshu) + '" target="_blank" rel="noopener">Xiaohongshu</a>';
    if (site.instagram) social += '<a href="' + esc(site.instagram) + '" target="_blank" rel="noopener">Instagram</a>';
    if (site.email) social += '<a href="mailto:' + esc(site.email) + '">Email</a>';
    $('#social').innerHTML = social;
  }

  /* ---------------- PROJECT (statement + index of images) ---------------- */
  function caption(im) {
    var place = im.place ? '<i>' + esc(im.place) + '</i>' : '';
    return [place, esc(im.date || '')].filter(Boolean).join(', ');
  }
  function textThumb(im) { return '<span class="textcard"><span>' + paras(im.text) + '</span></span>'; }

  // each project can have its own text colour (set in /admin); the name top-left never changes
  function projectInk(p) {
    if (p && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(p.ink || '')) document.body.style.setProperty('--p-ink', p.ink);
  }

  function renderProject(site, data) {
    var p = findProject(data, params.get('p'));
    if (!p) return;
    projectInk(p);
    var slug = encodeURIComponent(p.slug);
    document.title = p.title + ' — ' + (site.name || 'Cosmo');
    $('#name').innerHTML = nameBlock(site);
    $('#v-name').innerHTML = nameBlock(site);
    $('#crumb-title').textContent = p.title;
    $('#v-title').textContent = p.title;
    $('#title').textContent = p.title;
    $('#year').textContent = p.year ? ', ' + p.year : '';

    // the statement sits at the top, all of it, like a wall text
    var st = p.statement || {};
    $('#statement').innerHTML = (st.pages || []).map(function (pg) { return paras(pg.text); }).join('');

    var imgs = projectImages(p);
    var first = imgs.filter(function (x) { return x.image; })[0];
    var coverSrc = p.cover || (first && first.image) || '';

    // the way into the online edition — only for projects marked as a book in /admin.
    // A tiny orbit, like the home page, beside a "See also" line.
    if (p.edition) {
      $('#aside').hidden = false;
      $('#book-link').href = '/book.html?p=' + slug;
    }

    // the index: small prints in rows, captions underneath
    $('#grid').innerHTML = imgs.map(function (im, i) {
      var inner = im.image ? '<img src="' + esc(im.image) + '" alt="' + esc(p.title + ', ' + (i + 1)) + '" loading="lazy">' : textThumb(im);
      var cap = caption(im) || String(i + 1);
      return '<figure class="wk-cell"><button type="button" data-i="' + i + '" aria-label="Open image ' + (i + 1) + '">' + inner + '</button><figcaption>' + cap + '</figcaption></figure>';
    }).join('');

    // one image at a time, opened on top of the index so going back keeps your place
    var viewer = $('#viewer'), cur = -1, lastBtn = null;
    function show(i) {
      cur = (i + imgs.length) % imgs.length;
      var im = imgs[cur];
      $('#v-media').innerHTML = im.image ? '<img src="' + esc(im.image) + '" alt="' + esc(p.title + ', ' + (cur + 1)) + '">' : textThumb(im);
      $('#v-num').textContent = (cur + 1) + '/' + imgs.length;
      var line = caption(im);
      $('#v-cap').innerHTML = (line ? '<p>' + line + ', from <i>' + esc(p.title) + '</i></p>' : '<p>from <i>' + esc(p.title) + '</i></p>') +
        (im.image && im.text ? '<div class="wk-v-text">' + paras(im.text) + '</div>' : '');
    }
    function open(i, push) {
      show(i); viewer.hidden = false; document.documentElement.classList.add('lock');
      if (push) history.pushState({ img: cur }, '', '#' + (cur + 1));
      $('#v-back').focus({ preventScroll: true });
    }
    function close(fromHistory) {
      viewer.hidden = true; document.documentElement.classList.remove('lock');
      if (!fromHistory && /^#\d+$/.test(location.hash)) history.back();
      if (lastBtn) lastBtn.focus({ preventScroll: true });
    }
    function step(d) { show(cur + d); history.replaceState({ img: cur }, '', '#' + (cur + 1)); }
    $('#grid').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-i]'); if (!b) return;
      lastBtn = b; open(+b.getAttribute('data-i'), true);
    });
    $('#v-back').addEventListener('click', function () { close(false); });
    $('#v-prev').addEventListener('click', function () { step(-1); });
    $('#v-next').addEventListener('click', function () { step(1); });
    document.addEventListener('keydown', function (e) {
      if (viewer.hidden) return;
      if (e.key === 'Escape') close(false);
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    });
    window.addEventListener('popstate', function () {
      var n = /^#\d+$/.test(location.hash) ? parseInt(location.hash.slice(1), 10) : 0;
      if (n >= 1 && n <= imgs.length) open(n - 1, false); else if (!viewer.hidden) close(true);
    });
    var start = /^#\d+$/.test(location.hash) ? parseInt(location.hash.slice(1), 10) : 0;
    if (start >= 1 && start <= imgs.length) open(start - 1, false);
  }

  /* ---------------- BOOK (online edition, page by page) ---------------- */
  function renderBook(site, data) {
    var p = findProject(data, params.get('p'));
    if (!p) return;
    projectInk(p);
    var slug = encodeURIComponent(p.slug), back = '/project.html?p=' + slug;
    document.title = p.title + ' — online edition — ' + (site.name || 'Cosmo');
    var imgs = projectImages(p), st = p.statement || {};
    var first = imgs.filter(function (x) { return x.image; })[0];
    var coverSrc = p.cover || (first && first.image) || '';

    // the pages: title page, the statement, then every image with its words, then the colophon
    var pages = [];
    pages.push('<div class="bk-title-page"><h1>' + esc(p.title) + '</h1><p>' + esc(site.name || 'Cosmo') + (p.year ? '<br>' + esc(p.year) : '') + '</p></div>');
    (st.pages || []).forEach(function (pg) { if (pg.text) pages.push('<div class="bk-text">' + paras(pg.text) + '</div>'); });
    imgs.forEach(function (im, i) {
      if (!im.image) { pages.push('<div class="bk-text">' + paras(im.text) + '</div>'); return; }
      pages.push('<figure class="bk-fig"><img src="' + esc(im.image) + '" alt="' + esc(p.title + ', ' + (i + 1)) + '">' +
        '<figcaption>' + (caption(im) ? '<span class="bk-cap">' + caption(im) + '</span>' : '') + (im.text ? '<div class="bk-words">' + paras(im.text) + '</div>' : '') + '</figcaption></figure>');
    });
    pages.push('<div class="bk-text bk-colophon"><p><a href="' + back + '">close the book</a></p></div>');

    // closed book
    if (coverSrc) $('#cover-img').src = coverSrc; else $('#cover').classList.add('no-img');
    $('#cover-title').textContent = p.title;
    $('#cover-by').textContent = [site.name || 'Cosmo', p.year].filter(Boolean).join('   ');
    $('#under-text').textContent = p.title;
    $('#leave').href = back;
    $('#back').href = back;
    $('#back').textContent = p.title;

    var still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var cur = 0, busy = false, pageEl = $('#page'), bookEl = $('#book');
    function hashPage() { var n = /^#\d+$/.test(location.hash) ? parseInt(location.hash.slice(1), 10) : 0; return n >= 1 && n <= pages.length ? n - 1 : -1; }
    function paint(el, i) { el.innerHTML = pages[i]; }
    function status() {
      $('#num').textContent = (cur + 1) + ' / ' + pages.length;
      $('#prev').disabled = cur === 0;
      $('#next').disabled = cur === pages.length - 1;
    }
    function go(i) {
      if (busy || i < 0 || i >= pages.length || i === cur) return;
      history.replaceState(null, '', '#' + (i + 1));
      if (still) { cur = i; paint(pageEl, cur); status(); scrollTo(0, 0); return; }
      // a leaf turns over: forward, the current page lifts away from the right edge to the left;
      // back, the previous page swings in from the left and settles over the current one
      busy = true;
      var fwd = i > cur, leaf = document.createElement('article');
      leaf.className = 'bk-page bk-leaf ' + (fwd ? 'out' : 'in');
      if (fwd) { paint(leaf, cur); cur = i; paint(pageEl, cur); }
      else { cur = i; paint(leaf, cur); }
      bookEl.appendChild(leaf);
      status(); scrollTo(0, 0);
      leaf.addEventListener('animationend', function () {
        if (!fwd) paint(pageEl, cur);
        leaf.remove(); busy = false;
      });
    }
    function openBook(i) {
      $('#closed').hidden = true; $('#open').hidden = false;
      cur = i; paint(pageEl, cur); status();
      history.replaceState(null, '', '#' + (cur + 1));
    }
    $('#volume').addEventListener('click', function () {
      if (still) { openBook(0); return; }
      $('#closed').classList.add('opening');
      setTimeout(function () { openBook(0); }, 1300);
    });
    $('#prev').addEventListener('click', function () { go(cur - 1); });
    $('#next').addEventListener('click', function () { go(cur + 1); });
    document.addEventListener('keydown', function (e) {
      if ($('#open').hidden) { if (e.key === 'Enter' || e.key === 'ArrowRight') $('#volume').click(); return; }
      if (e.key === 'ArrowLeft') go(cur - 1);
      if (e.key === 'ArrowRight') go(cur + 1);
      if (e.key === 'Escape') location.href = back;
    });
    var start = hashPage();
    if (start >= 0) openBook(start);
  }

  function renderPaged(site, pages, tail) {
    var n = pages.length + (tail ? 1 : 0), cur = 0;
    function draw() {
      var html = cur < pages.length ? '<div class="body">' + paras(pages[cur].text) + '</div>' : tail;
      $('#pages').innerHTML = html;
      $('#pgnum').textContent = pad(cur + 1) + ' / ' + pad(n);
      $('#prev').setAttribute('aria-disabled', cur === 0 ? 'true' : 'false');
      $('#next').setAttribute('aria-disabled', cur === n - 1 ? 'true' : 'false');
    }
    $('#prev').addEventListener('click', function () { if (cur > 0) { cur--; draw(); scrollTo(0, 0); } });
    $('#next').addEventListener('click', function () { if (cur < n - 1) { cur++; draw(); scrollTo(0, 0); } });
    draw();
  }

  function renderStatement(site, data) {
    var p = findProject(data, params.get('p'));
    if (!p) return;
    document.title = 'Statement — ' + p.title + ' — ' + (site.name || 'Cosmo');
    $('#name').innerHTML = nameBlock(site);
    $('#emblem').href = '/project.html?p=' + encodeURIComponent(p.slug) + '#images';
    $('#emblem img').src = projectEmblem(site, p);
    $('#h-title').textContent = p.title;
    $('#h-year').textContent = p.year || '';
    var st = p.statement || {};
    var info = (st.info || []).map(function (r) { return '<dt>' + esc(r.label) + '</dt><dd>' + inline(r.value) + '</dd>'; }).join('');
    var notes = (st.notes || []).map(function (r) { return '<li>' + inline(r.text) + '</li>'; }).join('');
    var tail = '<div style="display:flex;flex-direction:column;gap:32px">' +
      (info ? '<dl class="info">' + info + '</dl>' : '') +
      (notes ? '<ol class="notes">' + notes + '</ol>' : '') +
      '<a href="/project.html?p=' + encodeURIComponent(p.slug) + '#images">← Back to the images</a></div>';
    renderPaged(site, st.pages && st.pages.length ? st.pages : [{ text: '' }], tail);
  }

  function renderAbout(site) {
    $('#name').innerHTML = nameBlock(site);
    $('#emblem img').src = (site.emblems && site.emblems[0] && site.emblems[0].image) || '';
    $('#about').innerHTML = paras(site.about);
    $('#about-email').href = 'mailto:' + (site.email || '');
    $('#about-email').textContent = site.email || '';
  }

  Promise.all([getJSON('/content/site.json'), getJSON('/content/projects.json')]).then(function (r) {
    var site = r[0], data = r[1];
    if (page === 'home') renderHome(site, data);
    if (page === 'project') renderProject(site, data);
    if (page === 'book') renderBook(site, data);
    if (page === 'statement') renderStatement(site, data);
    if (page === 'about') renderAbout(site);
  }).catch(function (err) {
    console.error(err);
  });
})();
