/* Cosmo — the editor at /admin.
   Everything saves by itself a moment after you change it; pictures upload the moment you pick them
   (made smaller in the browser first, four at a time, retried if the connection drops). */
(function () {
  'use strict';
  var KEY = '', DATA = { site: null, projects: null, postcards: null };
  var $ = function (s, el) { return (el || document).querySelector(s); };
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function h(html) { var t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; }
  function toast(msg, ms) { var el = $('#toast'); el.textContent = msg; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { el.hidden = true; }, ms || 2400); }

  /* ---------------- sign in ---------------- */
  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ Authorization: 'Bearer ' + KEY }, opts.headers || {});
    return fetch('/api/admin/' + path, opts);
  }
  function getKey() { try { return localStorage.getItem('cosmo-admin') || sessionStorage.getItem('cosmo-admin') || ''; } catch (e) { return ''; } }
  function showLogin(msg) { $('#app').hidden = true; $('#login').hidden = false; $('#login-err').textContent = msg || ''; $('#login-form').token.focus(); }
  $('#login-form').addEventListener('submit', function (e) {
    e.preventDefault();
    var f = e.target; KEY = f.token.value.trim();
    api('ping').then(function (r) {
      if (r.status === 401) throw new Error('密钥不对');
      if (!r.ok) throw new Error('连不上服务器（' + r.status + '）');
      try { (f.remember.checked ? localStorage : sessionStorage).setItem('cosmo-admin', KEY); } catch (er) {}
      f.token.value = '';
      return r.json();
    }).then(start).catch(function (er) { $('#login-err').textContent = er.message; });
  });
  $('#logout').addEventListener('click', function () {
    try { localStorage.removeItem('cosmo-admin'); sessionStorage.removeItem('cosmo-admin'); } catch (e) {}
    KEY = ''; showLogin();
  });

  function start(info) {
    if (info && !info.storage) toast('还没连上存储（KV），上传和保存暂时用不了', 6000);
    return Promise.all(['site', 'projects', 'postcards'].map(function (n) {
      return fetch('/content/' + n + '.json', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; });
    })).then(function (r) {
      DATA.site = r[0] || {};
      DATA.projects = r[1] || {}; DATA.projects.projects = (DATA.projects.projects || []).map(normalise);
      DATA.postcards = r[2] || {}; DATA.postcards.postcards = DATA.postcards.postcards || [];
      DATA.site.books = DATA.site.books || [];
      $('#login').hidden = true; $('#app').hidden = false;
      route();
    });
  }
  // one list of pictures per project: [{image, place, date, text}] (older files kept them in three lists)
  function normalise(p) {
    var list = [], used = {};
    (p.images || []).forEach(function (x) {
      if (!x) return;
      if (typeof x === 'string') x = { image: x };
      if (x.image) { if (used[x.image]) return; used[x.image] = 1; }
      if (x.image || x.text) list.push({ image: x.image || '', place: x.place || '', date: x.date || '', text: x.text || '' });
    });
    (p.more_images || []).forEach(function (src) { if (src && !used[src]) { used[src] = 1; list.push({ image: src, place: '', date: '', text: '' }); } });
    (p.captions || []).forEach(function (c) {
      var im = list[parseInt(c && c.n, 10) - 1]; if (!im) return;
      ['place', 'date', 'text'].forEach(function (k) { if (c[k]) im[k] = c[k]; });
    });
    p.images = list; delete p.more_images; delete p.captions;
    p.book_images = (p.book_images || []).map(function (x) { return typeof x === 'string' ? { image: x, place: '', date: '', text: '' } : x; });
    p.statement = p.statement || {}; p.statement.pages = p.statement.pages || [];
    return p;
  }

  /* ---------------- saving: by itself, a moment after the last change ---------------- */
  var dirty = {}, timer = null, saving = false;
  function changed(name) { dirty[name] = true; state('…', ''); clearTimeout(timer); timer = setTimeout(flush, 900); }
  function state(text, cls) { var el = $('#save-state'); el.textContent = text; el.className = 'save ' + (cls || ''); }
  function flush() {
    if (saving) { timer = setTimeout(flush, 400); return; }
    var names = Object.keys(dirty); if (!names.length) return;
    if (uploading > 0) { state('图片上传中…', ''); timer = setTimeout(flush, 800); return; }
    saving = true; dirty = {}; state('保存中…', '');
    Promise.all(names.map(function (n) {
      return api('content/' + n, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(DATA[n]) })
        .then(function (r) { if (r.status === 401) throw new Error('key'); if (!r.ok) throw new Error('bad'); });
    })).then(function () { state('已保存 ✓', 'ok'); })
      .catch(function (er) {
        names.forEach(function (n) { dirty[n] = true; });
        state('保存失败，点这里重试', 'bad');
        if (er.message === 'key') showLogin('密钥失效了，请重新输入');
      }).then(function () { saving = false; });
  }
  $('#save-state').addEventListener('click', function () { if (Object.keys(dirty).length) flush(); });
  window.addEventListener('beforeunload', function (e) { if (Object.keys(dirty).length || uploading) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- pictures: smaller in the browser, then up, four at a time ---------------- */
  var uploading = 0, queue = [], running = 0;
  function loadImage(file) {
    if (window.createImageBitmap) {
      return createImageBitmap(file, { imageOrientation: 'from-image' }).catch(function () { return viaImg(file); });
    }
    return viaImg(file);
  }
  function viaImg(file) {
    return new Promise(function (ok, no) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { ok(im); }; im.onerror = function () { no(new Error('这张图打不开')); };
      im.src = u;
    });
  }
  function shrink(file, opt) {
    opt = opt || {};
    var max = opt.max || 2400;
    if (/gif|svg/.test(file.type)) return Promise.resolve(file);
    return loadImage(file).then(function (im) {
      var w = im.width, hh = im.height, k = Math.min(1, max / Math.max(w, hh));
      if (k === 1 && /jpe?g|webp/.test(file.type) && file.size < 1.6e6 && !opt.type) return file;
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(hh * k);
      var x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height);
      if (im.close) im.close();
      function blob(type, q) { return new Promise(function (ok) { c.toBlob(ok, type, q); }); }
      if (opt.type) return blob(opt.type, 0.95);
      return blob('image/webp', 0.85).then(function (b) {
        return b && b.type === 'image/webp' ? b : blob('image/jpeg', 0.88);   // older Safari cannot write webp
      });
    });
  }
  function send(blob, name, progress) {
    return new Promise(function (ok, no) {
      var x = new XMLHttpRequest();
      x.open('POST', '/api/admin/upload?name=' + encodeURIComponent(name || 'image'));
      x.setRequestHeader('Authorization', 'Bearer ' + KEY);
      x.setRequestHeader('Content-Type', blob.type || 'image/jpeg');
      x.upload.onprogress = function (e) { if (e.lengthComputable && progress) progress(e.loaded / e.total); };
      x.onload = function () {
        var d = {}; try { d = JSON.parse(x.responseText); } catch (e) {}
        if (x.status === 200 && d.url) ok(d.url); else no(new Error(d.error || ('上传失败 ' + x.status)));
      };
      x.onerror = function () { no(new Error('网络断了')); };
      x.ontimeout = function () { no(new Error('超时')); };
      x.timeout = 120000;
      x.send(blob);
    });
  }
  // job: {file, opt, progress(f), done(url), fail(err)}; three tries before asking you to tap "retry"
  function enqueue(job) { uploading++; queue.push(job); pump(); }
  function pump() {
    while (running < 4 && queue.length) run(queue.shift());
  }
  function run(job) {
    running++;
    var tries = 0;
    function go() {
      tries++;
      job.progress && job.progress(0.03);
      (job.blob ? Promise.resolve(job.blob) : shrink(job.file, job.opt)).then(function (b) {
        job.blob = b;
        return send(b, job.file.name, function (f) { job.progress && job.progress(0.05 + f * 0.95); });
      }).then(function (url) {
        running--; uploading--; job.done(url); pump();
      }).catch(function (er) {
        if (tries < 3 && !/只能|too big|only/.test(er.message)) { setTimeout(go, 800 * tries); return; }
        running--; uploading--;
        job.fail && job.fail(er, function retry() { enqueue(job); });
        pump();
      });
    }
    go();
  }
  function pick(multiple, cb) {
    var inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = !!multiple;
    inp.addEventListener('change', function () { cb([].slice.call(inp.files)); });
    inp.click();
  }
  function dropZone(el, cb) {
    el.addEventListener('dragover', function (e) { if (e.dataTransfer && [].indexOf.call(e.dataTransfer.types, 'Files') >= 0) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', function () { el.classList.remove('drop'); });
    el.addEventListener('drop', function (e) {
      el.classList.remove('drop');
      var files = [].slice.call((e.dataTransfer && e.dataTransfer.files) || []).filter(function (f) { return /^image\//.test(f.type) || /\.(heic|heif)$/i.test(f.name); });
      if (files.length) { e.preventDefault(); cb(files); }
    });
  }

  /* a grid of pictures: drag to reorder, ✎ words, ★ cover, × remove, + add (or drop files on it) */
  function pictureGrid(list, file, opt) {
    opt = opt || {};
    function mark() { if (opt.onChange) opt.onChange(); changed(file); }
    var wrap = h('<div></div>'), grid = h('<div class="grid"></div>');
    var bar = h('<div class="selbar"><button type="button" class="btn ghost small" data-sel>批量选择</button>' +
      '<span class="selon"><span class="count">已选 0 张</span><button type="button" class="link" data-all>全选</button>' +
      '<button type="button" class="btn danger small" data-delsel>删除所选</button><button type="button" class="link" data-cancel>取消</button></span></div>');
    wrap.appendChild(bar); wrap.appendChild(grid);
    var selecting = false, chosen = {}, sortable;
    function setSel(on) {
      selecting = on; chosen = {}; wrap.classList.toggle('selecting', on);
      if (sortable) sortable.option('disabled', on); draw();
    }
    function count() {
      var n = Object.keys(chosen).length;
      bar.querySelector('.count').textContent = '已选 ' + n + ' 张';
      bar.querySelector('[data-delsel]').disabled = !n;
    }
    bar.addEventListener('click', function (e) {
      if (e.target.closest('[data-sel]')) setSel(true);
      if (e.target.closest('[data-cancel]')) setSel(false);
      if (e.target.closest('[data-all]')) {
        var all = Object.keys(chosen).length === list.length; chosen = {};
        if (!all) list.forEach(function (x, i) { chosen[i] = 1; });
        draw();
      }
      if (e.target.closest('[data-delsel]')) {
        var idx = Object.keys(chosen).map(Number).sort(function (a, b) { return b - a; });
        if (!idx.length || !confirm('删除选中的 ' + idx.length + ' 张？')) return;
        idx.forEach(function (i) { var gone = list.splice(i, 1)[0]; if (opt.cover && gone && opt.cover() === gone.image) opt.setCover(''); });
        mark(); setSel(false); toast('已删除 ' + idx.length + ' 张');
      }
    });
    function draw() {
      grid.innerHTML = '';
      bar.hidden = !list.length && !selecting;
      list.forEach(function (im, i) {
        var t = h('<div class="tile' + (im.image ? '' : ' text') + (chosen[i] ? ' chosen' : '') + (opt.cover && opt.cover() && opt.cover() === im.image ? ' cover' : '') + '" data-i="' + i + '">' +
          (im.image ? '<img src="' + esc(im.image) + '" alt="" loading="lazy">' : '<span>' + esc((im.text || '').slice(0, 80)) + '</span>') +
          ((im.place || im.date) ? '<span class="cap">' + esc([im.place, im.date].filter(Boolean).join(' · ')) + '</span>' : '') +
          '<span class="n">' + (i + 1) + (im.text && im.image ? ' · 文' : '') + '</span>' +
          '<span class="tools">' + (opt.cover && im.image ? '<button type="button" data-a="cover" title="设为封面">★</button>' : '') +
          '<button type="button" data-a="edit" title="文字">✎</button><button type="button" data-a="del" title="删除">×</button></span></div>');
        grid.appendChild(t);
      });
      count();
      if (selecting) return;
      var add = h('<button type="button" class="tile add">＋ 添加图片<br><span class="muted" style="font-size:12px">可多选 · 也可直接拖进来</span></button>');
      add.addEventListener('click', function () { pick(true, upload); });
      grid.appendChild(add);
      if (opt.text) {
        var addT = h('<button type="button" class="tile add">＋ 一页文字</button>');
        addT.addEventListener('click', function () { list.push({ image: '', place: '', date: '', text: '' }); mark(); draw(); edit(list.length - 1); });
        grid.appendChild(addT);
      }
    }
    function edit(i) {
      var im = list[i];
      openModal('<div class="big">' + (im.image ? '<img src="' + esc(im.image) + '" alt="">' : '<span class="muted">（文字页）</span>') + '</div>' +
        '<div class="side"><h3>第 ' + (i + 1) + ' 张</h3>' +
        '<label class="f"><span>地点</span><input name="place" value="' + esc(im.place) + '" placeholder="例如 Kenitra, Morocco"></label>' +
        '<label class="f"><span>时间</span><input name="date" value="' + esc(im.date) + '" placeholder="例如 2026.3"></label>' +
        '<label class="f"><span>配的文字（可空）</span><textarea name="text" rows="7">' + esc(im.text) + '</textarea></label>' +
        '<div class="actions"><button type="button" class="btn primary" data-close>完成</button>' +
        (im.image ? '<button type="button" class="btn ghost small" data-replace>换一张图</button>' : '') + '</div></div>', function (card) {
        ['place', 'date', 'text'].forEach(function (k) {
          card.querySelector('[name=' + k + ']').addEventListener('input', function (e) { im[k] = e.target.value; mark(); });
        });
        var rep = card.querySelector('[data-replace]');
        if (rep) rep.addEventListener('click', function () {
          pick(false, function (fs) {
            if (!fs[0]) return;
            rep.textContent = '上传中…'; rep.disabled = true;
            enqueue({ file: fs[0], done: function (url) {
              var was = im.image; im.image = url; if (opt.cover && opt.cover() === was) opt.setCover(url);
              mark(); card.querySelector('.big img').src = url; rep.textContent = '换一张图'; rep.disabled = false; draw();
            }, fail: function (er) { rep.textContent = '失败：' + er.message + '，再试'; rep.disabled = false; } });
          });
        });
      }, draw);
    }
    function upload(files) {
      files.forEach(function (f) {
        var tile = h('<div class="tile up"><img alt=""><span class="bar"><i></i></span></div>');
        var u = URL.createObjectURL(f); tile.querySelector('img').src = u;
        grid.insertBefore(tile, grid.querySelector('.add'));
        var entry = { image: '', place: '', date: '', text: '' };
        list.push(entry);
        enqueue({ file: f, opt: opt.shrink,
          progress: function (p) { tile.querySelector('.bar i').style.width = Math.round(p * 100) + '%'; },
          done: function (url) {
            entry.image = url;
            if (opt.cover && !opt.cover()) opt.setCover(url);
            mark();
            tile.classList.remove('up'); tile.querySelector('.bar').remove();
            if (!uploading) draw();
          },
          fail: function (er, retry) {
            tile.classList.add('fail');
            var s = h('<span class="state">' + esc(er.message) + '<br>点这里重试</span>');
            tile.appendChild(s);
            s.addEventListener('click', function () { s.remove(); tile.classList.remove('fail'); retry(); });
          } });
      });
    }
    grid.addEventListener('click', function (e) {
      if (selecting) {
        var ts = e.target.closest('.tile[data-i]'); if (!ts) return;
        var k = +ts.getAttribute('data-i');
        if (chosen[k]) delete chosen[k]; else chosen[k] = 1;
        ts.classList.toggle('chosen', !!chosen[k]); count(); return;
      }
      var b = e.target.closest('button[data-a]'); if (!b) { var t0 = e.target.closest('.tile[data-i]'); if (t0 && !e.target.closest('.tools')) edit(+t0.getAttribute('data-i')); return; }
      var i = +b.closest('.tile').getAttribute('data-i'), a = b.getAttribute('data-a');
      if (a === 'edit') edit(i);
      if (a === 'cover') { opt.setCover(list[i].image); mark(); draw(); toast('已设为封面'); }
      if (a === 'del' && confirm('从这里删掉第 ' + (i + 1) + ' 张？')) {
        var gone = list.splice(i, 1)[0];
        if (opt.cover && opt.cover() === gone.image) opt.setCover('');
        mark(); draw();
      }
    });
    dropZone(wrap, upload);
    sortable = Sortable.create(grid, { animation: 160, draggable: '.tile[data-i]', filter: '.tools, .add', preventOnFilter: false, delay: 180, delayOnTouchOnly: true,
      onEnd: function (ev) {
        if (ev.oldDraggableIndex === ev.newDraggableIndex) return;
        var m = list.splice(ev.oldDraggableIndex, 1)[0]; list.splice(ev.newDraggableIndex, 0, m);
        mark(); draw();
      } });
    draw();
    return wrap;
  }

  // one picture (a cover, the picture in the middle, the night picture, a QR code)
  function onePicture(get, set, file, label, opt) {
    opt = opt || {};
    var el = h('<div class="one"><div class="pic' + (opt.round ? ' round' : '') + '"></div><div class="actions" style="flex-direction:column;align-items:flex-start;gap:6px">' +
      '<strong style="font-weight:500">' + esc(label) + '</strong>' + (opt.note ? '<span class="muted" style="font-size:12px">' + opt.note + '</span>' : '') +
      '<div class="actions"><button type="button" class="btn small" data-up>选择图片</button><button type="button" class="btn ghost small" data-rm>移除</button></div></div></div>');
    var pic = el.querySelector('.pic');
    function draw() { pic.innerHTML = get() ? '<img src="' + esc(get()) + '" alt="">' : '<span>' + esc(opt.empty || '还没有') + '</span>'; el.querySelector('[data-rm]').hidden = !get(); }
    el.querySelector('[data-up]').addEventListener('click', function () {
      pick(false, function (fs) {
        if (!fs[0]) return;
        pic.innerHTML = '<img src="' + URL.createObjectURL(fs[0]) + '" alt="" style="opacity:.5"><span class="bar"><i></i></span>';
        enqueue({ file: fs[0], opt: opt.shrink, progress: function (p) { var b = pic.querySelector('.bar i'); if (b) b.style.width = Math.round(p * 100) + '%'; },
          done: function (url) { set(url); changed(file); draw(); },
          fail: function (er, retry) { pic.innerHTML = '<span style="color:var(--bad)">' + esc(er.message) + '</span>'; toast('上传失败：' + er.message); } });
      });
    });
    el.querySelector('[data-rm]').addEventListener('click', function () { set(''); changed(file); draw(); });
    draw();
    return el;
  }

  // a text field bound to obj[key]
  function field(obj, key, label, file, o) {
    o = o || {};
    var tag = o.area ? '<textarea rows="' + (o.rows || 4) + '"' : '<input type="' + (o.type || 'text') + '"';
    var el = h('<label class="f' + (o.wide ? ' wide' : '') + '"><span>' + esc(label) + '</span>' + tag + ' placeholder="' + esc(o.ph || '') + '">' + (o.area ? '</textarea>' : '') +
      (o.help ? '<span class="muted" style="font-size:12px">' + o.help + '</span>' : '') + '</label>');
    var inp = el.querySelector('input,textarea');
    inp.value = obj[key] == null ? '' : obj[key];
    inp.addEventListener('input', function () { obj[key] = inp.value; changed(file); if (o.onInput) o.onInput(inp.value); });
    return el;
  }
  function select(obj, key, label, choices, file, o) {
    o = o || {};
    var el = h('<label class="f' + (o.wide ? ' wide' : '') + '"><span>' + esc(label) + '</span><select>' + choices.map(function (c) {
      return '<option value="' + esc(c[0]) + '">' + esc(c[1]) + '</option>'; }).join('') + '</select></label>');
    var s = el.querySelector('select'); s.value = obj[key] || choices[0][0];
    s.addEventListener('change', function () { obj[key] = s.value; changed(file); if (o.onChange) o.onChange(s.value); });
    return el;
  }
  // the same text in three languages, side by side
  function threeLangs(obj, key, label, file, rows) {
    var el = h('<div class="langs"></div>');
    [['', 'English'], ['_ru', 'Русский'], ['_zh', '中文']].forEach(function (l) {
      el.appendChild(field(obj, key + l[0], label + ' · ' + l[1], file, { area: true, rows: rows || 6 }));
    });
    return el;
  }

  function openModal(html, wire, onClose) {
    var m = $('#modal'), card = $('#modal-card');
    card.innerHTML = html; m.hidden = false; document.body.style.overflow = 'hidden';
    function close() { m.hidden = true; document.body.style.overflow = ''; m.onclick = null; document.removeEventListener('keydown', key); if (onClose) onClose(); }
    function key(e) { if (e.key === 'Escape') close(); }
    m.onclick = function (e) { if (e.target === m || e.target.closest('[data-close]')) close(); };
    document.addEventListener('keydown', key);
    if (wire) wire(card);
    var first = card.querySelector('input,textarea'); if (first) first.focus();
  }

  /* ---------------- pages ---------------- */
  function route() {
    var hash = location.hash.replace(/^#\/?/, ''), parts = hash.split('/');
    var tab = parts[0] === 'p' || !parts[0] ? 'projects' : parts[0];
    [].forEach.call(document.querySelectorAll('#tabs a[data-tab]'), function (a) { a.classList.toggle('on', a.getAttribute('data-tab') === tab); });
    var main = $('#main'); main.innerHTML = ''; scrollTo(0, 0);
    if (parts[0] === 'p') return projectPage(main, decodeURIComponent(parts[1] || ''), parts[2] || 'images');
    ({ projects: projectsPage, postcards: postcardsPage, shop: shopPage, home: homePage, about: aboutPage }[tab] || projectsPage)(main);
  }
  window.addEventListener('hashchange', function () { if (DATA.site) route(); });

  function slugify(s) {
    var x = String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 40);
    return x || 'project-' + Date.now().toString(36);
  }

  // 作品项目: cards; drag to change the order of the orbits on the home page
  function projectsPage(main) {
    var list = DATA.projects.projects;
    main.appendChild(h('<div class="head"><div><h2>作品项目</h2><p class="sub">点卡片进入项目；按住卡片拖动可以调整顺序（越靠前，首页轨道越靠里）。手机上长按一下再拖。</p></div></div>'));
    var cards = h('<div class="cards"></div>'); main.appendChild(cards);
    list.forEach(function (p, i) {
      var pic = p.cover || (p.images.filter(function (x) { return x.image; })[0] || {}).image;
      var c = h('<div class="card" role="link" tabindex="0" data-slug="' + esc(p.slug) + '" data-i="' + i + '"><span class="grip" title="拖动排序">⠿</span>' +
        (p.edition ? '<span class="badge">在线书</span>' : '') +
        '<div class="pic">' + (pic ? '<img src="' + esc(pic) + '" alt="" loading="lazy">' : '还没有图片') + '</div>' +
        '<div class="t">' + esc(p.title || '（未命名）') + '</div><div class="m">' + p.images.length + ' 张' + (p.book_images.length ? ' · 书 ' + p.book_images.length + ' 张' : '') + (p.year ? ' · ' + esc(p.year) : '') + '</div></div>');
      cards.appendChild(c);
    });
    var add = h('<button type="button" class="card new"><div class="pic">＋ 新建项目</div></button>');
    add.addEventListener('click', function () {
      var title = prompt('新项目的名字'); if (!title) return;
      var slug = slugify(title), n = 2; while (list.some(function (p) { return p.slug === slug; })) slug = slugify(title) + '-' + n++;
      list.push(normalise({ title: title, slug: slug, note: '', year: String(new Date().getFullYear()), ink: '', edition: false, cover: '' }));
      changed('projects'); location.hash = '#/p/' + encodeURIComponent(slug);
    });
    cards.appendChild(add);
    // drag a card (anywhere on it) to move it; a plain click opens it
    var dragged = 0;
    function openCard(e) {
      var c = e.target.closest('.card[data-slug]'); if (!c || Date.now() - dragged < 300) return;
      location.hash = '#/p/' + encodeURIComponent(c.getAttribute('data-slug'));
    }
    cards.addEventListener('click', openCard);
    cards.addEventListener('keydown', function (e) { if (e.key === 'Enter') openCard(e); });
    Sortable.create(cards, { animation: 180, draggable: '.card[data-i]', forceFallback: true, fallbackTolerance: 6,
      delay: 200, delayOnTouchOnly: true, ghostClass: 'sortable-ghost', chosenClass: 'sortable-chosen',
      onEnd: function (ev) {
        dragged = Date.now();
        if (ev.oldDraggableIndex === ev.newDraggableIndex) return;
        var m = list.splice(ev.oldDraggableIndex, 1)[0]; list.splice(ev.newDraggableIndex, 0, m);
        changed('projects'); toast('顺序已更新'); setTimeout(route, 50);
      } });
  }

  function projectPage(main, slug, sub) {
    var p = DATA.projects.projects.filter(function (x) { return x.slug === slug; })[0];
    if (!p) { location.hash = '#/'; return; }
    var head = h('<div class="head"><div><a class="crumb" href="#/">← 全部项目</a><h2>' + esc(p.title || '（未命名）') + '</h2></div>' +
      '<div class="actions"><a class="btn ghost small" target="_blank" rel="noopener" href="/project.html?p=' + encodeURIComponent(p.slug) + '">看项目页 ↗</a>' +
      (p.edition ? '<a class="btn ghost small" target="_blank" rel="noopener" href="/book.html?p=' + encodeURIComponent(p.slug) + '">看在线书 ↗</a>' : '') + '</div></div>');
    main.appendChild(head);
    var tabs = [['images', '项目图片 (' + p.images.length + ')'], ['book', '在线书 (' + p.book_images.length + ')'], ['text', '阐述'], ['settings', '设置']];
    var st = h('<div class="subtabs">' + tabs.map(function (t) { return '<button type="button" data-s="' + t[0] + '"' + (t[0] === sub ? ' class="on"' : '') + '>' + t[1] + '</button>'; }).join('') + '</div>');
    st.addEventListener('click', function (e) { var b = e.target.closest('button[data-s]'); if (b) location.hash = '#/p/' + encodeURIComponent(p.slug) + '/' + b.getAttribute('data-s'); });
    main.appendChild(st);
    var body = h('<div></div>'); main.appendChild(body);

    if (sub === 'images') {
      body.appendChild(onePicture(function () { return p.homepage_preview || ''; },
        function (url) { p.homepage_preview = url; }, 'projects', 'Homepage Preview · 首页预览图',
        { empty: '自动选图', shrink: { max: 1280 }, note: '用于 Orbit 与 List。移除后依次使用项目封面、第一张照片。不会改变正文或书籍封面。' }));
      body.appendChild(h('<p class="hint">选了图片就直接上传（浏览器先自动压缩到长边 2400px）。拖动调整顺序；点图片写地点、时间和文字；★ 设为封面（首页未指定预览图时优先使用这张）。</p>'));
      body.appendChild(pictureGrid(p.images, 'projects', { text: true, cover: function () { return p.cover; }, setCover: function (u) { p.cover = u; } }));
    }
    if (sub === 'book') {
      var box = h('<div class="box"><h3>在线书</h3></div>');
      var sw = h('<label class="switch"><input type="checkbox"' + (p.edition ? ' checked' : '') + '> 这个项目有一本在线书（项目页会出现“online edition”入口）</label>');
      sw.querySelector('input').addEventListener('change', function (e) { p.edition = e.target.checked; changed('projects'); });
      box.appendChild(sw);
      box.appendChild(h('<div style="height:16px"></div>'));
      box.appendChild(onePicture(function () { return p.book_cover || ''; }, function (u) { p.book_cover = u; }, 'projects', '书的封面',
        { note: '翻开硫酸纸之后看到的就是这张。不传就用项目封面。', empty: '用项目封面' }));
      body.appendChild(box);
      body.appendChild(h('<p class="hint">书里的图片和项目图片分开管理。这里一张都没有时，在线书会直接用项目图片。</p>'));
      body.appendChild(pictureGrid(p.book_images, 'projects', { text: true }));
    }
    if (sub === 'text') {
      body.appendChild(h('<p class="hint">阐述按“页”分：在线书里每页单独一面，项目页上连成一整段。英文必填，俄文、中文可空（空着就显示英文）。</p>'));
      var pages = p.statement.pages;
      function drawPages() {
        var wrap = body.querySelector('.pages') || body.appendChild(h('<div class="pages"></div>')); wrap.innerHTML = '';
        pages.forEach(function (pg, i) {
          var b = h('<div class="box"><h3>第 ' + (i + 1) + ' 页 <span class="actions">' + (i ? '<button type="button" class="btn ghost small" data-up>上移</button>' : '') +
            '<button type="button" class="btn ghost small danger" data-del>删除</button></span></h3></div>');
          b.appendChild(threeLangs(pg, 'text', '文字', 'projects', 8));
          b.querySelector('[data-del]').addEventListener('click', function () { if (confirm('删除这一页？')) { pages.splice(i, 1); changed('projects'); drawPages(); } });
          var up = b.querySelector('[data-up]'); if (up) up.addEventListener('click', function () { var x = pages.splice(i, 1)[0]; pages.splice(i - 1, 0, x); changed('projects'); drawPages(); });
          wrap.appendChild(b);
        });
        var add = h('<button type="button" class="btn">＋ 加一页</button>');
        add.addEventListener('click', function () { pages.push({ text: '', text_ru: '', text_zh: '' }); changed('projects'); drawPages(); });
        wrap.appendChild(add);
      }
      drawPages();
    }
    if (sub === 'settings') {
      var f = h('<div class="form"></div>');
      f.appendChild(field(p, 'title', '标题', 'projects', { onInput: function (v) { head.querySelector('h2').textContent = v; } }));
      f.appendChild(field(p, 'year', '年份', 'projects'));
      f.appendChild(field(p, 'note', '首页名字下的小字（地点、年份等）', 'projects', { wide: true, ph: 'Ongoing, Beijing, China, 2024' }));
      var ink = h('<label class="f"><span>文字颜色（项目页和在线书）</span><span class="row"><input type="color"><button type="button" class="link">用默认的酒红</button></span></label>');
      var ci = ink.querySelector('input'); ci.value = /^#[0-9a-f]{6}$/i.test(p.ink || '') ? p.ink : '#9a2236';
      ci.addEventListener('input', function () { p.ink = ci.value; changed('projects'); });
      ink.querySelector('button').addEventListener('click', function () { p.ink = ''; ci.value = '#9a2236'; changed('projects'); });
      f.appendChild(ink);
      f.appendChild(field(p, 'slug', '网址里的名字（slug）', 'projects', { help: '改了以后旧链接会失效，一般不用动。', onInput: function () { history.replaceState(null, '', '#/p/' + encodeURIComponent(p.slug) + '/settings'); } }));
      body.appendChild(f);
      var del = h('<div class="box" style="margin-top:40px;max-width:860px"><h3>删除项目</h3><p class="muted">只从网站上拿掉，已上传的图片不会被删。</p><button type="button" class="btn danger">删除“' + esc(p.title) + '”</button></div>');
      del.querySelector('button').addEventListener('click', function () {
        if (!confirm('确定删除“' + p.title + '”？')) return;
        DATA.projects.projects.splice(DATA.projects.projects.indexOf(p), 1); changed('projects'); location.hash = '#/';
      });
      body.appendChild(del);
    }
  }

  // 旅途札记: one card per picture
  var REGIONS = [['Asia', '亚洲'], ['Europe', '欧洲'], ['Africa', '非洲'], ['Oceania', '大洋洲'], ['North America', '北美洲'], ['South America', '南美洲'], ['Antarctica', '南极洲'], ['Elsewhere', '别处']];
  function postcardsPage(main) {
    var list = DATA.postcards.postcards;
    var head = h('<div class="head"><div><h2>旅途札记</h2><p class="sub">一张图一张卡。网站上按时间自动排序，按国家/年份分组。</p></div><div class="actions"><button type="button" class="btn primary">＋ 添加图片</button></div></div>');
    main.appendChild(head);
    var grid = h('<div class="pcs"></div>'); main.appendChild(grid);
    function card(c) {
      var el = h('<div class="pcc"><div class="pic">' + (c.image ? '<img src="' + esc(c.image) + '" alt="" loading="lazy">' : '') +
        '<span class="tools"><button type="button" class="btn ghost small" style="background:#fff">删除</button></span></div><div class="fields"></div></div>');
      var fs = el.querySelector('.fields');
      fs.appendChild(field(c, 'city', '城市 / 地点', 'postcards'));
      fs.appendChild(field(c, 'country', '国家', 'postcards'));
      fs.appendChild(select(c, 'region', '洲', REGIONS, 'postcards'));
      fs.appendChild(field(c, 'date', '时间', 'postcards', { ph: '2026.3' }));
      fs.appendChild(field(c, 'line', '一句话（可空）', 'postcards', { wide: true }));
      el.querySelector('.tools button').addEventListener('click', function () {
        if (!confirm('删掉这张？')) return; list.splice(list.indexOf(c), 1); changed('postcards'); el.remove();
      });
      return el;
    }
    list.slice().reverse().forEach(function (c) { grid.appendChild(card(c)); });
    if (!list.length) grid.appendChild(h('<div class="empty">还没有。点右上角添加，或者把图片直接拖进这页。</div>'));
    function upload(files) {
      var e = grid.querySelector('.empty'); if (e) e.remove();
      files.forEach(function (f) {
        var c = { image: '', city: '', country: '', region: 'Asia', date: '', line: '' };
        var el = card(c); el.querySelector('.pic').innerHTML = '<img src="' + URL.createObjectURL(f) + '" alt="" style="opacity:.5">';
        var bar = h('<span class="bar" style="position:absolute;left:10px;right:10px;bottom:10px;height:4px;background:#fff;border-radius:2px;overflow:hidden"><i style="display:block;height:100%;width:0;background:var(--ink)"></i></span>');
        el.querySelector('.pic').appendChild(bar);
        grid.insertBefore(el, grid.firstChild);
        enqueue({ file: f, progress: function (p) { bar.firstChild.style.width = Math.round(p * 100) + '%'; },
          done: function (url) { c.image = url; list.push(c); changed('postcards'); bar.remove(); el.querySelector('.pic img').style.opacity = 1; },
          fail: function (er, retry) {
            bar.outerHTML = '<span class="state" style="position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.8);color:var(--bad);cursor:pointer">' + esc(er.message) + ' · 点这里重试</span>';
            el.querySelector('.state').addEventListener('click', function () { this.remove(); retry(); });
          } });
      });
    }
    head.querySelector('.btn').addEventListener('click', function () { pick(true, upload); });
    dropZone(main, upload);
  }

  // 纸上之物: books, postcard sets, anything else to ask for
  function shopPage(main) {
    var list = DATA.site.books;
    main.appendChild(h('<div class="head"><div><h2>纸上之物</h2><p class="sub">首页下方 “printed matter →” 打开的页面。访客点“写信给我 / 加我微信”来问。</p></div></div>'));
    var intro = h('<div class="box"><h3>页面开头的一段话（可空，空着用默认的）</h3></div>');
    intro.appendChild(threeLangs(DATA.site, 'shop_intro', '开头', 'site', 3));
    main.appendChild(intro);
    var wrap = h('<div></div>'); main.appendChild(wrap);
    var open = {};
    function draw() {
      wrap.innerHTML = '';
      list.forEach(function (b, i) {
        b.photos = b.photos || []; b.kind = b.kind || 'book';
        var kind = { book: '书', postcards: '明信片', other: '其他' }[b.kind];
        var box = h('<div class="box"><div class="item-h"><div class="pic">' + (b.cover ? '<img src="' + esc(b.cover) + '" alt="">' : '') + '</div>' +
          '<div style="flex:1"><div class="t">' + esc(b.title || '（未命名）') + '</div><div class="k">' + kind + (b.price ? ' · ' + esc(b.price) : '') + '</div></div>' +
          '<span class="actions">' + (i ? '<button type="button" class="btn ghost small" data-up>上移</button>' : '') + '<button type="button" class="btn ghost small" data-t>' + (open[i] ? '收起' : '编辑') + '</button></span></div></div>');
        box.querySelector('[data-t]').addEventListener('click', function () { open[i] = !open[i]; draw(); });
        var up = box.querySelector('[data-up]'); if (up) up.addEventListener('click', function () { var x = list.splice(i, 1)[0]; list.splice(i - 1, 0, x); changed('site'); open = {}; draw(); });
        if (open[i]) {
          var f = h('<div class="form" style="margin-top:18px"></div>');
          f.appendChild(select(b, 'kind', '类别', [['book', '书'], ['postcards', '明信片'], ['other', '其他']], 'site'));
          f.appendChild(field(b, 'title', '名字', 'site'));
          f.appendChild(field(b, 'note', '一句说明（英文）', 'site', { ph: 'photobook, hand-bound' }));
          f.appendChild(field(b, 'note_zh', '一句说明（中文，可空）', 'site'));
          f.appendChild(field(b, 'price', '价格（可空，原样显示）', 'site', { ph: '¥ 280 / € 35' }));
          f.appendChild(field(b, 'status', '现状（可空）', 'site', { ph: '3 copies left / sample only' }));
          var projs = [['', '（不关联）']].concat(DATA.projects.projects.map(function (p) { return [p.slug, p.title]; }));
          f.appendChild(select(b, 'project', '关联的项目（有在线书时会出现“online edition”）', projs, 'site', { wide: true }));
          box.appendChild(f);
          var sp = h('<div style="margin-top:16px"></div>'); sp.appendChild(threeLangs(b, 'specs', '规格 / 介绍', 'site', 4)); box.appendChild(sp);
          var cv = h('<div style="margin-top:18px"></div>');
          cv.appendChild(onePicture(function () { return b.cover || ''; }, function (u) { b.cover = u; }, 'site', '主图'));
          box.appendChild(cv);
          box.appendChild(h('<p class="hint" style="margin-top:18px">更多图片（内页、细节）：</p>'));
          var photos = b.photos.map(function (src) { return { image: src, place: '', date: '', text: '' }; });
          box.appendChild(pictureGrid(photos, 'site', { onChange: function () { b.photos = photos.map(function (x) { return x.image; }).filter(Boolean); } }));
          var del = h('<div class="actions" style="margin-top:18px"><button type="button" class="btn danger small">删除这一项</button></div>');
          del.querySelector('button').addEventListener('click', function () { if (confirm('删除“' + (b.title || '') + '”？')) { list.splice(i, 1); changed('site'); open = {}; draw(); } });
          box.appendChild(del);
        }
        wrap.appendChild(box);
      });
      var add = h('<button type="button" class="btn primary">＋ 新增一项</button>');
      add.addEventListener('click', function () { list.push({ kind: 'book', title: '', note: '', cover: '', photos: [], specs: '', price: '', status: '', project: '', link: '', link_label: '' }); open = {}; open[list.length - 1] = true; changed('site'); draw(); });
      wrap.appendChild(add);
    }
    draw();
  }

  // 首页 · 夜间
  function homePage(main) {
    var s = DATA.site;
    s.emblems = s.emblems && s.emblems.length ? s.emblems : [{ image: '', label: '' }];
    main.appendChild(h('<div class="head"><div><h2>首页 · 夜间</h2><p class="sub">点首页中间的图，它会像卡片一样翻过来，整个网站进入夜间（黑底、星星）。</p></div></div>'));
    var b1 = h('<div class="box"><h3>中间的两张图</h3><div class="form"></div></div>'), f1 = b1.querySelector('.form');
    var a = h('<div></div>'); a.appendChild(onePicture(function () { return s.emblems[0].image; }, function (u) { s.emblems[0].image = u; }, 'site', '白天（正面）', { note: '方形最好，也用在 About 和阐述页。' }));
    var n = h('<div></div>'); n.appendChild(onePicture(function () { return s.night_emblem || ''; }, function (u) { s.night_emblem = u; }, 'site', '夜间（背面）', { note: '不传就用一颗小行星占位。', empty: '用小行星占位' }));
    f1.appendChild(a); f1.appendChild(n); main.appendChild(b1);
    // site colours: words and orbit lines, by day and by night, with a few ready-made pairings
    var DEF = { ink_day: '#9A2236', ring_day: '', ink_night: '#FF375F', ring_night: '' };
    var PRESETS = {
      day: [
        ['酒红（默认）', '#9A2236', ''],
        ['酒红字 · 石墨线', '#9A2236', '#6B6B6B'],
        ['酒红字 · 钴蓝线', '#9A2236', '#2D5BD2'],
        ['钴蓝', '#1E4FA8', '#5B82D9'],
        ['墨黑字 · 酒红线', '#1C1C1E', '#9A2236']
      ],
      night: [
        ['钴蓝夜（配蓝色花）', '#8FB4FF', '#3D6FE0'],
        ['蓝晒纸', '#DCE6FF', '#4E6FAE'],
        ['月光', '#E8E4DA', '#8192B8'],
        ['冷暖对比', '#FFB36B', '#3D6FE0'],
        ['电光蓝', '#7FA6FF', '#00C2FF'],
        ['玫红（原来的）', '#FF375F', '']
      ]
    };
    var bc = h('<div class="box"><h3>网站颜色</h3><p class="hint">文字和轨道线分开设置。轨道线留空就跟文字同色。点下面的“配色方案”一键套用，再按喜好微调。改完几秒后刷新网站就能看到。</p></div>');
    function part(mode, title, dark) {
      var ik = 'ink_' + mode, rk = 'ring_' + mode;
      var el = h('<div style="margin-top:14px"><h4 style="margin:0 0 10px;font-weight:500">' + title + '</h4>' +
        '<div class="presets" style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px"></div>' +
        '<div class="form" style="align-items:start"><div class="fields" style="display:flex;flex-direction:column;gap:14px"></div>' +
        '<svg class="pv" viewBox="0 0 420 220" style="width:100%;border-radius:10px;border:1px solid var(--line);background:' + (dark ? '#050608' : '#fff') + '">' +
          (dark ? [[40,30],[380,60],[90,190],[330,200],[220,20],[150,110],[300,140]].map(function (q) { return '<circle cx="' + q[0] + '" cy="' + q[1] + '" r="1" fill="#fff" opacity=".7"/>'; }).join('') : '') +
          '<g class="rings" fill="none" stroke-width="1.2" stroke-dasharray="1 4" stroke-linecap="round">' +
            '<ellipse cx="210" cy="112" rx="70" ry="30" transform="rotate(-8 210 112)"/><ellipse cx="210" cy="112" rx="125" ry="52" transform="rotate(5 210 112)"/><ellipse cx="210" cy="112" rx="185" ry="80" transform="rotate(-3 210 112)"/></g>' +
          '<rect x="186" y="88" width="48" height="48" fill="' + (dark ? '#1E4FA8' : '#C9A88F') + '"/>' +
          '<g class="words" font-family="EB Garamond, serif" text-anchor="middle"><text x="96" y="70" font-size="17">So Long and Thanks</text><text x="96" y="86" font-size="11" font-style="italic" opacity=".75">Beijing, China, 2025</text>' +
          '<text x="330" y="172" font-size="17">Babel</text><text x="330" y="188" font-size="11" font-style="italic" opacity=".75">China, 2024</text></g></svg></div></div>');
      var fields = el.querySelector('.fields'), pv = el.querySelector('.pv'), inputs = {};
      function val(k) { return s[k] || (k === rk ? (s[ik] || DEF[ik]) : DEF[k]); }
      function paint() {
        pv.querySelector('.words').setAttribute('fill', val(ik));
        pv.querySelector('.rings').setAttribute('stroke', val(rk));
        pv.querySelector('.rings').setAttribute('stroke-opacity', dark ? '.42' : '.24');
        [ik, rk].forEach(function (k) { inputs[k].inp.value = val(k).toLowerCase(); inputs[k].code.textContent = val(k).toUpperCase() + (k === rk && !s[rk] ? '（跟文字）' : ''); });
      }
      [[ik, '文字颜色'], [rk, '轨道线颜色']].forEach(function (x) {
        var f = h('<label class="f"><span>' + x[1] + '</span><span class="row"><input type="color"><code class="muted"></code><button type="button" class="link">' + (x[0] === rk ? '跟文字同色' : '恢复默认') + '</button></span></label>');
        inputs[x[0]] = { inp: f.querySelector('input'), code: f.querySelector('code') };
        inputs[x[0]].inp.addEventListener('input', function (e) { s[x[0]] = e.target.value; paint(); changed('site'); });
        f.querySelector('button').addEventListener('click', function () { s[x[0]] = ''; paint(); changed('site'); });
        fields.appendChild(f);
      });
      PRESETS[mode].forEach(function (pr) {
        var b = h('<button type="button" class="btn ghost small" style="gap:8px"><span style="display:inline-flex;gap:3px">' +
          '<i style="width:12px;height:12px;border-radius:50%;background:' + pr[1] + ';box-shadow:0 0 0 1px rgba(0,0,0,.15)"></i>' +
          '<i style="width:12px;height:12px;border-radius:50%;background:' + (pr[2] || pr[1]) + ';box-shadow:0 0 0 1px rgba(0,0,0,.15)"></i></span>' + pr[0] + '</button>');
        b.addEventListener('click', function () { s[ik] = pr[1] === DEF[ik] ? '' : pr[1]; s[rk] = pr[2]; paint(); changed('site'); toast('已套用「' + pr[0] + '」'); });
        el.querySelector('.presets').appendChild(b);
      });
      paint();
      return el;
    }
    bc.appendChild(part('day', '白天（白底）', false));
    bc.appendChild(part('night', '夜间（黑底）', true));
    main.appendChild(bc);
    var b2 = h('<div class="box"><h3>首页左下角的一句话</h3></div>'); b2.appendChild(threeLangs(s, 'tagline', '一句话', 'site', 2)); main.appendChild(b2);
    var b3 = h('<div class="box"><h3>致谢（可空）</h3><div class="form"></div></div>'), f3 = b3.querySelector('.form');
    f3.appendChild(field(s, 'thanks_name', '名字', 'site', { help: '空着就不显示' }));
    f3.appendChild(field(s, 'thanks_text', '前面那句（英文）', 'site', { ph: 'with thanks to' }));
    f3.appendChild(field(s, 'thanks_text_ru', '前面那句（俄文）', 'site'));
    f3.appendChild(field(s, 'thanks_text_zh', '前面那句（中文）', 'site'));
    main.appendChild(b3);
  }

  // 关于 · 联系
  function aboutPage(main) {
    var s = DATA.site;
    main.appendChild(h('<div class="head"><div><h2>关于 · 联系</h2><p class="sub">“Contact” 打开的小卡片里显示这些（没填的不显示）。</p></div></div>'));
    var b1 = h('<div class="box"><h3>联系方式</h3><div class="form"></div></div>'), f = b1.querySelector('.form');
    f.appendChild(field(s, 'email', '邮箱', 'site', { type: 'email' }));
    f.appendChild(field(s, 'wechat', '微信号', 'site', { help: '填了之后，联系卡片和纸上之物页面会出现“加我微信”。' }));
    f.appendChild(field(s, 'instagram', 'Instagram 链接', 'site', { type: 'url' }));
    f.appendChild(field(s, 'xiaohongshu', '小红书链接', 'site', { type: 'url' }));
    var qr = h('<div class="wide"></div>'); qr.appendChild(onePicture(function () { return s.wechat_qr || ''; }, function (u) { s.wechat_qr = u; }, 'site', '微信二维码（可空）', { shrink: { max: 1000, type: 'image/png' } }));
    f.appendChild(qr);
    main.appendChild(b1);
    var b2 = h('<div class="box"><h3>名字</h3><div class="form"></div></div>'), f2 = b2.querySelector('.form');
    f2.appendChild(field(s, 'name', '名字', 'site')); f2.appendChild(field(s, 'pinyin', '下面一行', 'site'));
    main.appendChild(b2);
    var b3 = h('<div class="box"><h3>About</h3></div>'); b3.appendChild(threeLangs(s, 'about', 'About', 'site', 16)); main.appendChild(b3);
  }

  /* ---------------- go ---------------- */
  KEY = getKey();
  if (!KEY) showLogin();
  else api('ping').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(start).catch(function () { showLogin(); });
})();
