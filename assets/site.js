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

  /* ---------------- LANGUAGES: English (default), Русский, 中文 ----------------
     Only the site's own words are translated. Project names stay as they are;
     statements, the tagline and About use their Russian / Chinese versions when /admin has them. */
  var LANGS = ['en', 'ru', 'zh'];
  var LANG = (function () {
    var q = params.get('lang'), s = '';
    try { s = localStorage.getItem('lang') || ''; } catch (e) {}
    var l = LANGS.indexOf(q) >= 0 ? q : (LANGS.indexOf(s) >= 0 ? s : 'en');
    if (q && LANGS.indexOf(q) >= 0) { try { localStorage.setItem('lang', q); } catch (e) {} }
    return l;
  })();
  var T = {
    ru: {
      about: 'О себе', contact: 'Связаться', guestbook: 'Гостевая книга', thanks: 'с благодарностью',
      copy: '© {y} Li Yihong · все права защищены',
      rights: 'Все фотографии и тексты на этом сайте © Li Yihong. Пожалуйста, спросите разрешения, прежде чем использовать их.',
      sat: 'открытки<span class="oh-sat-more"> издалека</span>',
      another: 'ещё одну →', see_all: 'все открытки →',
      in_print: 'в печати', in_print_caps: 'В ПЕЧАТИ', ask_copy: 'хочу экземпляр →',
      online_edition: 'онлайн-издание', see_project: 'к проекту →', more: 'ещё →',
      index: 'оглавление', edition_link: '<i>онлайн-издание</i> · листать страницы →', from: 'из <i>{t}</i>',
      touch_cover: 'коснитесь обложки, чтобы открыть', close: 'закрыть',
      prev: '<span aria-hidden="true">‹</span> Назад', next: 'Дальше <span aria-hidden="true">›</span>', close_book: 'закрыть книгу',
      pc_intro: '<i>открытки издалека</i> — отдельные снимки оттуда, где мне довелось оказаться.',
      postcards: 'открытки', by_place: 'по местам', by_time: 'по времени', all_of_them: 'все ({n})', nothing_yet: 'пока ничего',
      statement: 'Текст', prev_arrow: '← Назад', next_arrow: 'Дальше →', contact_colon: 'Связь:',
      gb_title: 'Оставьте пару слов', gb_intro: 'Всё, что вы напишете, медленно дрейфует здесь вместе с остальными. Я читаю каждое.',
      gb_name: 'ваше имя (можно не писать)', gb_place: 'где вы сейчас', gb_text: 'несколько слов…',
      gb_send: 'отправить в космос →', gb_note: 'появится, когда я прочитаю',
      gb_thanks: 'Получено. Сообщение появится здесь, когда я его прочитаю.', gb_error: 'Что-то пошло не так. Попробуйте позже.',
      gb_empty: 'Здесь пока пусто.', gb_many: 'Слишком много сообщений. Попробуйте через час.', gb_write: 'напишите хоть пару слов',
      Xiaohongshu: 'Xiaohongshu', Instagram: 'Instagram', Email: 'Почта',
      Asia: 'Азия', Europe: 'Европа', Africa: 'Африка', Oceania: 'Океания', 'North America': 'Северная Америка',
      'South America': 'Южная Америка', Antarctica: 'Антарктида', Elsewhere: 'Где-то ещё'
    },
    zh: {
      about: '关于', contact: '联系', guestbook: '留言', thanks: '谢谢',
      copy: '© {y} 李奕宏 · 保留所有权利',
      rights: '本网站所有照片和文字版权归李奕宏所有，使用前请先征得我的同意。',
      sat: '<span class="oh-sat-more">远方寄来的</span>明信片',
      another: '再来一张 →', see_all: '全部明信片 →',
      in_print: '纸本', in_print_caps: '纸本', ask_copy: '想要一本 →',
      online_edition: '线上版', see_project: '看这个项目 →', more: '更多 →',
      index: '目录', edition_link: '<i>线上版</i> · 翻页阅读 →', from: '出自 <i>{t}</i>',
      touch_cover: '轻触封面翻开', close: '合上',
      prev: '<span aria-hidden="true">‹</span> 上一页', next: '下一页 <span aria-hidden="true">›</span>', close_book: '合上这本书',
      pc_intro: '<i>远方寄来的明信片</i>——走到哪里，就在哪里拍下的单张。',
      postcards: '明信片', by_place: '按地点', by_time: '按时间', all_of_them: '全部（{n}）', nothing_yet: '还没有',
      statement: '阐述', prev_arrow: '← 上一页', next_arrow: '下一页 →', contact_colon: '联系：',
      gb_title: '留一句话', gb_intro: '你写下的话，会和其他人的一起慢慢漂在这里。每一条我都会读。',
      gb_name: '你的名字（也可以不写）', gb_place: '你在哪里', gb_text: '写几句……',
      gb_send: '扔进太空 →', gb_note: '我读过之后才会显示',
      gb_thanks: '收到了。等我读过，它就会出现在这里。', gb_error: '出了点问题，请稍后再试。',
      gb_empty: '这里还没有留言。', gb_many: '留言太频繁了，请一小时后再试。', gb_write: '请写点什么',
      Xiaohongshu: '小红书', Instagram: 'Instagram', Email: '邮箱',
      Asia: '亚洲', Europe: '欧洲', Africa: '非洲', Oceania: '大洋洲', 'North America': '北美洲',
      'South America': '南美洲', Antarctica: '南极洲', Elsewhere: '别处'
    }
  };
  var EN = {
    about: 'About', contact: 'Contact', guestbook: 'Guestbook', thanks: 'with thanks to',
    copy: '© {y} Li Yihong · all rights reserved',
    rights: 'All photographs and texts on this site are © Li Yihong. Please ask before using them.', another: 'another one →', see_all: 'see them all →',
    in_print: 'in print', in_print_caps: 'IN PRINT', ask_copy: 'ask for a copy →', online_edition: 'online edition',
    see_project: 'see the project →', more: 'more →', index: 'index', from: 'from <i>{t}</i>', close_book: 'close the book',
    postcards: 'postcards', all_of_them: 'all of them ({n})', nothing_yet: 'nothing yet',
    gb_thanks: 'Thank you — it will appear here once I have read it.', gb_error: 'Something went wrong. Please try again later.',
    gb_empty: 'No words here yet.', gb_many: 'Too many messages — please try again in an hour.', gb_write: 'please write a few words'
  };
  // t('key', {n: 3}) → the word in the current language (English if there is no translation)
  function t(key, vars) {
    var s = (T[LANG] && T[LANG][key] != null) ? T[LANG][key] : (EN[key] != null ? EN[key] : key);
    if (vars) Object.keys(vars).forEach(function (k) { s = s.split('{' + k + '}').join(vars[k]); });
    return s;
  }
  // a field in the current language: tr(site, 'tagline') reads tagline_ru / tagline_zh, else tagline
  function tr(obj, field) {
    if (!obj) return '';
    if (LANG !== 'en' && obj[field + '_' + LANG]) return obj[field + '_' + LANG];
    return obj[field];
  }
  (function setupLanguage() {
    document.documentElement.lang = LANG === 'zh' ? 'zh-Hans' : LANG;
    // the Russian and Chinese fonts are only fetched when someone picks that language
    var fonts = { ru: 'Cormorant+Garamond:ital,wght@0,400;0,500;1,400', zh: 'Noto+Serif+SC:wght@400;500' };
    if (fonts[LANG]) {
      var l = document.createElement('link');
      l.rel = 'stylesheet';
      l.href = 'https://fonts.googleapis.com/css2?family=' + fonts[LANG] + '&display=swap';
      document.head.appendChild(l);
    }
    if (LANG !== 'en') {
      Array.prototype.forEach.call(document.querySelectorAll('[data-i18n]'), function (el) {
        var v = T[LANG][el.getAttribute('data-i18n')];
        if (v != null) el.innerHTML = v;
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-i18n-ph]'), function (el) {
        var v = T[LANG][el.getAttribute('data-i18n-ph')];
        if (v != null) el.setAttribute('placeholder', v);
      });
    }
    // EN · RU · 中 — under About / Contact on the home page, top right everywhere else
    // © line: in the home footer, and at the foot of every other page (not inside the book)
    var year = new Date().getFullYear();
    var copyEl = document.querySelector('.oh-copy');
    if (!copyEl && !document.querySelector('.bk')) {
      copyEl = document.createElement('small');
      copyEl.className = 'site-copy site-copy-page';
      document.body.appendChild(copyEl);
    }
    if (copyEl) copyEl.textContent = t('copy', { y: year });
    var rightsEl = document.getElementById('rights');
    if (rightsEl) rightsEl.textContent = t('rights');

    // the photographs: no right-click "save image", no dragging them out, no long-press save on phones.
    // (This only stops casual copying; the © line and the server's hotlink guard do the rest.)
    document.addEventListener('contextmenu', function (e) { if (e.target.closest && e.target.closest('img, .pc-light, .wk-view')) e.preventDefault(); });
    document.addEventListener('dragstart', function (e) { if (e.target.tagName === 'IMG') e.preventDefault(); });

    var sw = document.createElement('nav');
    sw.className = 'lang-sw';
    sw.setAttribute('aria-label', 'Language');
    sw.innerHTML = [['en', 'EN'], ['ru', 'RU'], ['zh', '中']].map(function (x) {
      return '<button type="button" data-lang="' + x[0] + '" lang="' + (x[0] === 'zh' ? 'zh-Hans' : x[0]) + '"' +
        (x[0] === LANG ? ' aria-current="true"' : '') + '>' + x[1] + '</button>';
    }).join('<span aria-hidden="true">·</span>');
    var spot = document.querySelector('.oh-nav');
    if (spot) spot.appendChild(sw); else document.body.appendChild(sw);
    sw.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-lang]'); if (!b) return;
      try { localStorage.setItem('lang', b.getAttribute('data-lang')); } catch (err) {}
      params.delete('lang');
      var q = params.toString();
      location.href = location.pathname + (q ? '?' + q : '') + location.hash;
    });
  })();

  var ICON_BOOK = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4.5A1.5 1.5 0 0 1 5.5 3H19v15H5.5A1.5 1.5 0 0 0 4 19.5z"/><path d="M4 19.5A1.5 1.5 0 0 0 5.5 21H19v-3"/><path d="M8 7h7"/></svg>';
  var ICON_CAMERA = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/></svg>';

  // small image on a project / statement page: the project's own one, else the default
  function projectEmblem(site, p) {
    return (p && p.emblem) || (site.emblems && site.emblems[0] && site.emblems[0].image) || '';
  }
  // the project's pictures, in upload order, numbered 1, 2, 3 …
  // Words for picture N come from the "captions" list (n = its number).
  // Older projects that still use the "images" list keep working.
  function projectImages(p) {
    var list = [], used = {};
    (p.images || []).forEach(function (x) {
      if (!x) return;
      if (x.image) { if (used[x.image]) return; used[x.image] = 1; }
      if (x.image || x.text) list.push({ image: x.image || '', place: x.place, date: x.date, text: x.text });
    });
    (p.more_images || []).forEach(function (src) {
      if (src && !used[src]) { used[src] = 1; list.push({ image: src }); }
    });
    (p.captions || []).forEach(function (c) {
      var n = parseInt(c && c.n, 10), im = list[n - 1];
      if (!im) return;
      if (c.place) im.place = c.place;
      if (c.date) im.date = c.date;
      if (c.text) im.text = c.text;
    });
    return list;
  }

  /* ---------------- HOME (zero gravity) ---------------- */
  function renderHome(site, data) {
    if (site.name) $('#oh-cosmo').textContent = site.name;
    if (site.pinyin) $('#oh-pinyin').textContent = site.pinyin;
    $('#contact').href = 'mailto:' + (site.email || '');
    var tag = site.tagline == null ? 'everything here is slowly falling around the same small picture' : tr(site, 'tagline');
    $('#tagline').textContent = tag;
    // a small line of thanks under it — shown only once a name is filled in under Settings in /admin
    if (site.thanks_name) {
      var phrase = (LANG === 'en' ? site.thanks_text : site['thanks_text_' + LANG]) || t('thanks');
      $('#thanks').textContent = phrase + ' ' + site.thanks_name;
      $('#thanks').hidden = false;
    }

    // one small picture in the centre: the first one in Settings
    var em = (site.emblems || []).filter(function (e) { return e && e.image; })[0];
    if (em) $('#emblem img').src = em.image; else $('#emblem').hidden = true;

    // every project gets an orbit of its own (add a project → one more ring)
    var bodies = [], projects = data.projects || [];
    var ringCount = projects.length;
    projects.forEach(function (p, i) {
      bodies.push({ title: p.title, note: p.note, href: '/project.html?p=' + encodeURIComponent(p.slug),
        ring: i, phase: (i * 0.382) % 1 });
    });
    // inner orbits turn faster
    function period(r) { return 90 + 40 * r; }
    function dir(r) { return 1; }

    $('#bodies').innerHTML = bodies.map(function (b) {
      var inner = '<span class="oh-title' + (b.small ? ' small' : '') + '">' + esc(b.title) + '</span>' +
        (b.note ? '<i class="oh-note">' + esc(b.note) + '</i>' : '');
      var body = b.href ? '<a class="oh-body" href="' + b.href + '">' + inner + '</a>' : '<span class="oh-body">' + inner + '</span>';
      return '<li class="oh-arm">' + body + '</li>';
    }).join('');
    // the rings are drawn as lines in one SVG, recomputed as the system turns and tilts
    var ringBox = $('#rings'), NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'oh-ring-svg'); svg.setAttribute('aria-hidden', 'true');
    ringBox.appendChild(svg);
    var ringEls = [];
    for (var r = 0; r < ringCount; r++) {
      var path = document.createElementNS(NS, 'path');
      path.setAttribute('class', 'oh-ring-path');
      svg.appendChild(path); ringEls.push(path);
    }

    var space = $('#space'), stage = $('#stage'), emblem = $('#emblem');
    var arms = Array.prototype.slice.call(document.querySelectorAll('.oh-arm'));
    bodies.forEach(function (b, i) { b.el = arms[i].firstChild; b.t = 0; b.held = false; b.op = 1; });
    var phone = window.matchMedia('(max-width: 700px)');
    var still = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* 3D: every project circles the picture on its own ring. On a computer each ring leans a little its own way,
       so the rings cross; on a phone they stay flat and nested, like the 2D version.
       We look at the whole system from slightly above; names behind the picture get smaller, paler
       and slip behind it, names in front come forward. Moving the mouse (or a finger) tilts the view.
       On a phone the system stands on its side so the rings are tall. */
    var rings = [];                      // radius, inclination and node of each ring
    var W = 0, H = 0, emHalf = 60, F = 1400;
    var view = { tilt: 0.86, goal: 0.86, yaw: 0, yawGoal: 0 };
    var sat = { el: $('#sat'), t: 0, held: false, on: false, rx: 0, ry: 0 }, satRing = $('#sat-ring');

    function proj(r, a, inc, node) {
      var x = r * Math.cos(a), z = r * Math.sin(a);
      var cn = Math.cos(node), sn = Math.sin(node);
      var x1 = x * cn + z * sn, z1 = -x * sn + z * cn;
      var y1 = -z1 * Math.sin(inc), z2 = z1 * Math.cos(inc);
      var x2 = x1 * cn - z2 * sn, z3 = x1 * sn + z2 * cn;
      var cy = Math.cos(view.yaw), sy = Math.sin(view.yaw);
      var x4 = x2 * cy + z3 * sy, z4 = -x2 * sy + z3 * cy;
      var ct = Math.cos(view.tilt), st = Math.sin(view.tilt);
      var y5 = y1 * st - z4 * ct, z5 = y1 * ct + z4 * st;   // z5 > 0: behind the picture
      var s = F / (F + z5);
      if (phone.matches) return { x: -y5 * s, y: x4 * s, z: z5, s: s };
      return { x: x4 * s, y: y5 * s, z: z5, s: s };
    }

    function measure() {
      W = stage.clientWidth; H = stage.clientHeight;
      emHalf = emblem.offsetWidth / 2;
      F = phone.matches ? 900 : 1400;
      var rMin, rMax, maxInc;
      if (phone.matches) {
        // phone: the tidy upright ellipses, one inside the other, never crossing
        var lab = 60, rxMin = emHalf + lab + 12, rxMax = Math.max(rxMin, W / 2 - lab - 4), nn = Math.max(1, ringCount - 1);
        rings = [];
        for (var pi = 0; pi < ringCount; pi++) {
          var kk = ringCount > 1 ? pi / nn : 1;
          rings.push({ a: rxMin + (rxMax - rxMin) * kk, b: H * (0.17 + 0.28 * kk) });
        }
        svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
        bodies.forEach(function (b) { b.w = b.el.offsetWidth; b.h = b.el.offsetHeight; });
        sat.rx = Math.max(120, W / 2 - 52); sat.ry = Math.max(150, H / 2 - 16);
        satRing.style.width = 2 * sat.rx + 'px'; satRing.style.height = 2 * sat.ry + 'px';
        return;
      } else {
        // the innermost ring stays far enough out that, however the view tilts, no ring line
        // and no name crosses the picture in the middle
        maxInc = 0.08;   // each ring leans a little its own way, so the rings cross
        rMin = Math.max(emHalf + 130, (emHalf + 40) / (Math.cos(0.95 + maxInc) * 0.86));
        rMax = Math.min((H / 2 - 44) / (Math.cos(0.7) * 1.16), (W / 2 - 125) / 1.16, 520);
      }
      rMax = Math.max(rMax, rMin + 14 * (ringCount - 1));
      // the gaps between rings are uneven, but the same on every visit
      var gaps = [0], total = 0;
      for (var g0 = 1; g0 < ringCount; g0++) {
        var f = Math.sin(g0 * 12.9898 + 4.1414) * 43758.5453; f -= Math.floor(f);
        total += 0.7 + 1.3 * f; gaps.push(total);
      }
      rings = [];
      for (var j = 0; j < ringCount; j++) {
        var h2 = Math.sin((j + 1) * 78.233 + 1.7) * 12543.17; h2 -= Math.floor(h2);
        rings.push({ r: ringCount > 1 ? rMin + (rMax - rMin) * gaps[j] / total : rMin, inc: (h2 - 0.5) * 2 * maxInc, node: h2 * 6.283 });
      }
      svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
      bodies.forEach(function (b) { b.w = b.el.offsetWidth; b.h = b.el.offsetHeight; });
      // the satellite's orbit: a wide, tilted ellipse round everything, reaching towards the edges of the window
      sat.rx = phone.matches ? Math.max(120, W / 2 - 52) : Math.max(300, W / 2 - 150);
      sat.ry = phone.matches ? Math.max(150, H / 2 - 16) : Math.max(180, H / 2 - 20);
      satRing.style.width = 2 * sat.rx + 'px'; satRing.style.height = 2 * sat.ry + 'px';
    }

    function place() {
      if (sat.on) {
        var sa = 2 * Math.PI * (0.62 + sat.t / 80), tilt = (phone.matches ? -6 : -12) * Math.PI / 180;
        var x = Math.cos(sa) * sat.rx, y = Math.sin(sa) * sat.ry;
        sat.el.style.transform = 'translate(-50%, -50%) translate(' + (x * Math.cos(tilt) - y * Math.sin(tilt)).toFixed(1) + 'px, ' +
          (x * Math.sin(tilt) + y * Math.cos(tilt)).toFixed(1) + 'px)';
      }
      var cx = W / 2, cy = H / 2;
      if (phone.matches) { placePhone(cx, cy); return; }
      rings.forEach(function (g, i) {
        var d = '';
        for (var q = 0; q <= 120; q++) {
          var p = proj(g.r, q / 120 * 2 * Math.PI, g.inc, g.node);
          d += (q ? 'L' : 'M') + (cx + p.x).toFixed(1) + ' ' + (cy + p.y).toFixed(1);
        }
        ringEls[i].setAttribute('d', d);
      });
      bodies.forEach(function (b) {
        var g = rings[b.ring]; if (!g) return;
        var ang = 2 * Math.PI * (b.phase + b.t / period(b.ring));
        var p = proj(g.r, ang, g.inc, g.node);
        var depth = Math.max(-1, Math.min(1, p.z / g.r));   // -1 in front … +1 behind
        var sc = p.s * (phone.matches ? 1 : 1);
        // a name that would sit over the picture fades almost away
        var hw = b.w * sc / 2, hh = b.h * sc / 2, pad = 6;
        var over = Math.abs(p.x) < emHalf + hw + pad && Math.abs(p.y) < emHalf + hh + pad;
        var goal = over ? 0.08 : 0.4 + 0.6 * (1 - (depth + 1) / 2);
        b.op += (goal - b.op) * 0.15;
        b.el.style.transform = 'translate(-50%, -50%) translate(' + p.x.toFixed(1) + 'px, ' + p.y.toFixed(1) + 'px) scale(' + sc.toFixed(3) + ')';
        b.el.style.opacity = (b.held ? 1 : b.op).toFixed(2);
        b.el.style.zIndex = p.z > 0 ? 1 : 4;
        b.el.style.pointerEvents = over ? 'none' : '';
      });
    }

    // phone: flat, tidy ellipses with a hint of depth — names near the top are further away
    // (smaller, paler, behind the picture), names near the bottom come closer
    function placePhone(cx, cy) {
      rings.forEach(function (g, i) {
        ringEls[i].setAttribute('d', 'M' + (cx - g.a).toFixed(1) + ' ' + cy.toFixed(1) + 'a' + g.a.toFixed(1) + ' ' + g.b.toFixed(1) + ' 0 1 0 ' + (2 * g.a).toFixed(1) + ' 0' +
          'a' + g.a.toFixed(1) + ' ' + g.b.toFixed(1) + ' 0 1 0 ' + (-2 * g.a).toFixed(1) + ' 0');
      });
      bodies.forEach(function (b) {
        var g = rings[b.ring]; if (!g) return;
        var ang = 2 * Math.PI * (b.phase + b.t / period(b.ring)), sn = Math.sin(ang);
        var x = Math.cos(ang) * g.a, y = sn * g.b, sc = 1 + 0.1 * sn;
        // a name that would sit over the picture fades almost away, as on the computer
        var over = Math.abs(x) < emHalf + b.w * sc / 2 + 4 && Math.abs(y) < emHalf + b.h * sc / 2 + 4;
        var goal = over ? 0.08 : 0.5 + 0.5 * (sn + 1) / 2;
        b.op += (goal - b.op) * 0.15;
        b.el.style.transform = 'translate(-50%, -50%) translate(' + x.toFixed(1) + 'px, ' + y.toFixed(1) + 'px) scale(' + sc.toFixed(3) + ')';
        b.el.style.opacity = (b.held ? 1 : b.op).toFixed(2);
        b.el.style.zIndex = sn < 0 ? 1 : 4;
        b.el.style.pointerEvents = over ? 'none' : '';
      });
    }

    // the view follows the pointer, slowly
    function aim(x, y) {
      var rect = stage.getBoundingClientRect();
      var fx = Math.max(0, Math.min(1, (x - rect.left) / rect.width)), fy = Math.max(0, Math.min(1, (y - rect.top) / rect.height));
      if (phone.matches) return;
      { view.goal = 0.68 + fy * 0.27; view.yawGoal = (fx - 0.5) * 0.6; }
    }
    window.addEventListener('pointermove', function (e) { aim(e.clientX, e.clientY); }, { passive: true });

    var last = 0;
    function tick(now) {
      var dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      last = now;
      // only the name under the pointer (or finger, or keyboard focus) stops; the rest keep moving
      bodies.forEach(function (b) { if (!b.held) b.t += dt; });
      if (!sat.held) sat.t += dt;
      view.tilt += (view.goal - view.tilt) * 0.04;
      view.yaw += (view.yawGoal - view.yaw) * 0.04;
      place();
      if (!still.matches) requestAnimationFrame(tick); else last = 0;
    }
    function start() {
      view.tilt = view.goal = phone.matches ? 0.48 : 0.86;
      measure(); bodies.forEach(function (b) { b.op = 1; }); place();
      if (!still.matches) { last = 0; requestAnimationFrame(tick); }
    }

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

    // the satellite only appears once there is at least one postcard
    getJSON('/content/postcards.json').then(function (pc) {
      var cards = ((pc && pc.postcards) || []).filter(function (c) { return c && c.image; });
      if (!cards.length) return;
      sat.on = true; sat.el.hidden = false; satRing.hidden = false; measure(); place();
      var timer;
      sat.el.addEventListener('mouseenter', function () { sat.held = true; });
      sat.el.addEventListener('mouseleave', function () { sat.held = false; });
      sat.el.addEventListener('focus', function () { sat.held = true; });
      sat.el.addEventListener('blur', function () { sat.held = false; });
      sat.el.addEventListener('touchstart', function () { clearTimeout(timer); sat.held = true; }, { passive: true });
      sat.el.addEventListener('touchend', function () { timer = setTimeout(function () { sat.held = false; }, 1500); });

      // a shuffled deck: every postcard comes up once before any comes back,
      // and a new round never starts with the one just shown
      var seen = {};
      cards = cards.filter(function (c) { if (seen[c.image]) return false; seen[c.image] = 1; return true; });
      var pop = $('#pc-pop'), deck = [], shown = -1;
      function shuffle() {
        deck = cards.map(function (c, i) { return i; });
        for (var i = deck.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = deck[i]; deck[i] = deck[j]; deck[j] = t; }
        if (deck.length > 1 && deck[deck.length - 1] === shown) { var t2 = deck[0]; deck[0] = deck[deck.length - 1]; deck[deck.length - 1] = t2; }
      }
      function another() {
        if (!deck.length) shuffle();
        shown = deck.pop();
        showCard($('#pc-pop-img'), $('#pc-pop-cap'), $('#pc-pop-line'), cards[shown]);
      }
      function close() { pop.hidden = true; document.documentElement.classList.remove('lock'); sat.el.focus({ preventScroll: true }); }
      sat.el.addEventListener('click', function () { another(); pop.hidden = false; document.documentElement.classList.add('lock'); $('#pc-pop-x').focus({ preventScroll: true }); });
      $('#pc-pop-again').addEventListener('click', another);
      $('#pc-pop-x').addEventListener('click', close);
      pop.addEventListener('click', function (e) { if (e.target === pop) close(); });
      document.addEventListener('keydown', function (e) { if (!pop.hidden && e.key === 'Escape') close(); });
    }).catch(function () {});

    // the printed books: a small black slab floats at the bottom of the page (like 2001's monolith);
    // click it and the books come up over the page
    var books = (site.books || []).filter(function (b) { return b && (b.title || b.cover); });
    if (books.length) {
      var pr = $('#print'), prPop = $('#pr-pop'), projs = data.projects || [];
      pr.hidden = false;
      $('#pr-list').innerHTML = books.map(function (b, k) {
        var pics = [b.cover].concat(b.photos || []).filter(Boolean);
        var pj = b.project ? findProject(data, b.project) : null;
        var links = '';
        if (site.email) links += '<a href="mailto:' + esc(site.email) + '?subject=' + encodeURIComponent(b.title || 'Book') + '">' + t('ask_copy') + '</a>';
        if (pj && pj.edition) links += '<a href="/book.html?p=' + encodeURIComponent(pj.slug) + '"><i>' + t('online_edition') + '</i> →</a>';
        else if (pj) links += '<a href="/project.html?p=' + encodeURIComponent(pj.slug) + '">' + t('see_project') + '</a>';
        if (b.link) links += '<a href="' + esc(b.link) + '" target="_blank" rel="noopener">' + esc(tr(b, 'link_label') || t('more')) + '</a>';
        return '<article class="pr-book">' +
          '<div class="pr-pics">' + (pics.length ? '<img class="pr-main" src="' + esc(pics[0]) + '" alt="' + esc(b.title || '') + '">' : '') +
            (pics.length > 1 ? '<div class="pr-thumbs">' + pics.map(function (src, i) {
              return '<button type="button" data-src="' + esc(src) + '"' + (i ? '' : ' aria-current="true"') + ' aria-label="Picture ' + (i + 1) + '"><img src="' + esc(src) + '" alt="" loading="lazy"></button>';
            }).join('') + '</div>' : '') + '</div>' +
          '<div class="pr-text"><span class="pr-k">' + t('in_print_caps') + (books.length > 1 ? ' · ' + (k + 1) + '/' + books.length : '') + '</span>' +
            '<h2>' + esc(b.title || '') + '</h2>' + (b.note ? '<i class="pr-note">' + esc(tr(b, 'note')) + '</i>' : '') +
            (b.specs ? '<div class="pr-specs">' + paras(tr(b, 'specs')) + '</div>' : '') +
            (links ? '<div class="pc-acts pr-acts">' + links + '</div>' : '') + '</div></article>';
      }).join('');
      $('#pr-list').addEventListener('click', function (e) {
        var t = e.target.closest('.pr-thumbs button'); if (!t) return;
        var book = t.closest('.pr-book');
        book.querySelector('.pr-main').src = t.getAttribute('data-src');
        Array.prototype.forEach.call(book.querySelectorAll('.pr-thumbs button'), function (x) { x.removeAttribute('aria-current'); });
        t.setAttribute('aria-current', 'true');
      });
      var prClose = function () { prPop.hidden = true; document.documentElement.classList.remove('lock'); pr.focus({ preventScroll: true }); };
      pr.addEventListener('click', function () { prPop.hidden = false; prPop.scrollTop = 0; document.documentElement.classList.add('lock'); $('#pr-pop-x').focus({ preventScroll: true }); });
      $('#pr-pop-x').addEventListener('click', prClose);
      prPop.addEventListener('click', function (e) { if (e.target === prPop || e.target.id === 'pr-list') prClose(); });
      document.addEventListener('keydown', function (e) { if (!prPop.hidden && e.key === 'Escape') prClose(); });
    }

    var social = '';
    if (site.xiaohongshu) social += '<a href="' + esc(site.xiaohongshu) + '" target="_blank" rel="noopener">' + t('Xiaohongshu') + '</a>';
    if (site.instagram) social += '<a href="' + esc(site.instagram) + '" target="_blank" rel="noopener">Instagram</a>';
    if (site.email) social += '<a href="mailto:' + esc(site.email) + '">' + t('Email') + '</a>';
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
    $('#statement').innerHTML = (st.pages || []).map(function (pg) { return paras(tr(pg, 'text')); }).join('');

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
      return '<figure class="wk-cell"><button type="button" data-i="' + i + '" aria-label="Open image ' + (i + 1) + '">' + inner + '</button><figcaption>' + (i + 1) + '</figcaption></figure>';
    }).join('');

    // one image at a time, opened on top of the index so going back keeps your place
    var viewer = $('#viewer'), cur = -1, lastBtn = null;
    function show(i) {
      cur = (i + imgs.length) % imgs.length;
      var im = imgs[cur];
      $('#v-media').innerHTML = im.image ? '<img src="' + esc(im.image) + '" alt="' + esc(p.title + ', ' + (cur + 1)) + '">' : textThumb(im);
      $('#v-num').textContent = (cur + 1) + '/' + imgs.length;
      var line = caption(im);
      $('#v-cap').innerHTML = '<p>' + (line ? line + ', ' : '') + t('from', { t: esc(p.title) }) + '</p>' +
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
    (st.pages || []).forEach(function (pg) { if (pg.text) pages.push('<div class="bk-text">' + paras(tr(pg, 'text')) + '</div>'); });
    imgs.forEach(function (im, i) {
      if (!im.image) { pages.push('<div class="bk-text">' + paras(im.text) + '</div>'); return; }
      pages.push('<figure class="bk-fig"><img src="' + esc(im.image) + '" alt="' + esc(p.title + ', ' + (i + 1)) + '">' +
        '<figcaption>' + (caption(im) ? '<span class="bk-cap">' + caption(im) + '</span>' : '') + (im.text ? '<div class="bk-words">' + paras(im.text) + '</div>' : '') + '</figcaption></figure>');
    });
    pages.push('<div class="bk-text bk-colophon"><p><a href="' + back + '">' + t('close_book') + '</a></p></div>');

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
      var html = cur < pages.length ? '<div class="body">' + paras(tr(pages[cur], 'text')) + '</div>' : tail;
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
    $('#about').innerHTML = paras(tr(site, 'about'));
    $('#about-email').href = 'mailto:' + (site.email || '');
    $('#about-email').textContent = site.email || '';
  }

  /* ---------------- POSTCARDS ---------------- */
  function cardCaption(c) {
    return [[c.city, c.country].filter(Boolean).join(', '), c.date].filter(Boolean).join(' · ');
  }
  function showCard(img, cap, line, c) {
    img.src = c.image;
    img.alt = [c.city, c.country].filter(Boolean).join(', ');
    cap.textContent = cardCaption(c);
    line.textContent = c.line || '';
  }

  // dates can be written any way (2026.3.4, 2026-03, March 2026 …): the year is the first 4-digit number
  function cardYear(c) { var m = String(c.date || '').match(/\d{4}/); return m ? m[0] : '—'; }
  function cardKey(c) {
    var d = String(c.date || ''), y = d.match(/\d{4}/);
    if (!y) return '0000';
    var rest = d.replace(y[0], ' ').match(/\d{1,2}/g) || [];
    return y[0] + rest.slice(0, 2).map(function (n) { return ('0' + n).slice(-2); }).join('');
  }

  function renderPostcards(site) {
    $('#name').innerHTML = nameBlock(site);
    getJSON('/content/postcards.json').then(function (pc) {
      var cards = ((pc && pc.postcards) || []).filter(function (c) { return c && c.image; })
        .sort(function (a, b) { return cardKey(b).localeCompare(cardKey(a)); });
      var country = params.get('country'), year = params.get('year'), all = params.get('all');
      var here = '<a href="/">' + t('index') + '</a> · ';

      if (!country && !year && !all) {
        // the ways in
        $('#crumb').innerHTML = here + '<i>' + t('postcards') + '</i>';
        var regions = {}, years = {};
        cards.forEach(function (c) {
          var r = c.region || 'Elsewhere', n = c.country || 'Elsewhere', y = cardYear(c);
          regions[r] = regions[r] || {};
          regions[r][n] = (regions[r][n] || 0) + 1;
          years[y] = (years[y] || 0) + 1;
        });
        $('#by-place').innerHTML = Object.keys(regions).sort().map(function (r) {
          var list = Object.keys(regions[r]).sort().map(function (n) {
            return '<li><a href="?country=' + encodeURIComponent(n) + '">' + esc(n) + '</a> <span class="pc-n">' + regions[r][n] + '</span></li>';
          }).join('');
          return '<h3 class="pc-region">' + esc(t(r)) + '</h3><ul class="pc-list">' + list + '</ul>';
        }).join('') || '<p class="pc-empty">' + t('nothing_yet') + '</p>';
        $('#by-time').innerHTML = Object.keys(years).sort().reverse().map(function (y) {
          return '<li><a href="?year=' + encodeURIComponent(y) + '">' + esc(y) + '</a> <span class="pc-n">' + years[y] + '</span></li>';
        }).join('');
        $('#all-link').textContent = t('all_of_them', { n: cards.length });
        $('#index').hidden = false;
        return;
      }

      // only the pictures of one place, one year, or all
      var title = country || year || 'all';
      var list = cards.filter(function (c) {
        if (country) return c.country === country;
        if (year) return cardYear(c) === year;
        return true;
      });
      document.title = title + ' — Postcards — Cosmo';
      $('#crumb').innerHTML = here + '<a href="/postcards.html">' + t('postcards') + '</a> · <i>' + esc(title === 'all' ? t('all_of_them', { n: '' }).replace(/\s*[（(]\s*[)）]/, '') : title) + '</i> <span class="pc-n">' + list.length + '</span>';
      $('#grid').innerHTML = list.map(function (c, i) {
        return '<button type="button" class="pc-cell" data-i="' + i + '" aria-label="' + esc(cardCaption(c)) + '">' +
          '<img src="' + esc(c.image) + '" alt="" loading="lazy"></button>';
      }).join('');
      $('#grid').hidden = false;

      // one picture over the page; × (or Esc, or a click outside it) closes it and you carry on where you were
      var light = $('#light'), cur = 0, from = null;
      function show(i) { cur = (i + list.length) % list.length; showCard($('#light-img'), $('#light-cap'), $('#light-line'), list[cur]); }
      function close() { light.hidden = true; document.documentElement.classList.remove('lock'); if (from) from.focus({ preventScroll: true }); }
      $('#grid').addEventListener('click', function (e) {
        var b = e.target.closest('.pc-cell'); if (!b) return;
        from = b; show(+b.getAttribute('data-i'));
        light.hidden = false; document.documentElement.classList.add('lock');
        $('#light-x').focus({ preventScroll: true });
      });
      $('#light-x').addEventListener('click', close);
      light.addEventListener('click', function (e) { if (e.target === light) close(); });
      document.addEventListener('keydown', function (e) {
        if (light.hidden) return;
        if (e.key === 'Escape') close();
        if (e.key === 'ArrowRight') show(cur + 1);
        if (e.key === 'ArrowLeft') show(cur - 1);
      });
    });
  }

  /* ---------------- GUESTBOOK ---------------- */
  function when(ms) {
    var d = new Date(ms);
    return d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate());
  }
  function gbRow(m, admin) {
    var by = [m.name || '—', m.place].filter(Boolean).map(esc).join(', ');
    return '<li class="gb-msg' + (admin && !m.approved ? ' gb-pending' : '') + '" data-id="' + m.id + '">' +
      '<span class="gb-date">' + when(m.created) + '</span>' +
      '<div><p class="gb-text">' + esc(m.text).replace(/\n/g, '<br>') + '</p><i class="gb-by">— ' + by + '</i>' +
      (admin ? '<div class="gb-tools">' + (m.approved ? '<button type="button" data-act="hide">hide</button>' : '<button type="button" data-act="approve">approve ✓</button>') +
        '<button type="button" data-act="delete">delete</button>' + (m.approved ? '' : '<span class="gb-flag">waiting</span>') + '</div>' : '') +
      '</div></li>';
  }
  function renderGuestbook(site) {
    $('#name').innerHTML = nameBlock(site);
    $('#crumb').innerHTML = '<a href="/">' + t('index') + '</a> · <i>' + t('guestbook') + '</i>';
    var list = $('#gb-list'), form = $('#gb-form'), status = $('#gb-status');
    function load() {
      return fetch('/api/guestbook', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (d) {
        var ms = (d && d.messages) || [];
        list.innerHTML = ms.length ? ms.map(function (m) { return gbRow(m, false); }).join('') : '<li class="gb-none">' + t('gb_empty') + '</li>';
      }).catch(function () { list.innerHTML = ''; });
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var text = form.text.value.trim();
      if (!text) { status.textContent = t('gb_write'); form.text.focus(); return; }
      var btn = form.querySelector('button[type=submit]');
      btn.disabled = true; status.textContent = '…';
      fetch('/api/guestbook', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.who.value, place: form.where.value, text: text, website: form.website.value, lang: LANG }) })
        .then(function (r) {
          if (r.status === 429) throw new Error('many');
          if (!r.ok) throw new Error('bad');
          form.reset(); status.textContent = t('gb_thanks');
        })
        .catch(function (err) { status.textContent = err.message === 'many' ? t('gb_many') : t('gb_error'); })
        .then(function () { btn.disabled = false; });
    });

    // you: cosmolee.work/guestbook.html#admin → type your secret once (kept only in this browser tab)
    if (location.hash !== '#admin') { load(); return; }
    var box = $('#gb-admin'); box.hidden = false;
    var key = '';
    try { key = sessionStorage.getItem('gb-key') || ''; } catch (e) {}
    function adminLoad() {
      return fetch('/api/guestbook/admin', { headers: { Authorization: 'Bearer ' + key }, cache: 'no-store' }).then(function (r) {
        if (r.status === 401) throw new Error('key');
        return r.json();
      }).then(function (d) {
        var ms = (d && d.messages) || [], waiting = ms.filter(function (m) { return !m.approved; }).length;
        $('#gb-admin-note').textContent = waiting + ' waiting · ' + ms.length + ' in all';
        $('#gb-admin-key').hidden = true;
        list.innerHTML = ms.length ? ms.map(function (m) { return gbRow(m, true); }).join('') : '<li class="gb-none">No messages yet.</li>';
      }).catch(function (err) {
        $('#gb-admin-key').hidden = false;
        $('#gb-admin-note').textContent = err.message === 'key' ? 'That secret did not work.' : 'Could not reach the guestbook.';
      });
    }
    $('#gb-admin-key').addEventListener('submit', function (e) {
      e.preventDefault();
      key = $('#gb-admin-key').secret.value;
      try { sessionStorage.setItem('gb-key', key); } catch (err) {}
      $('#gb-admin-key').secret.value = '';
      adminLoad();
    });
    list.addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]'); if (!b) return;
      var id = b.closest('[data-id]').getAttribute('data-id'), act = b.getAttribute('data-act');
      if (act === 'delete' && !confirm('Delete this message for good?')) return;
      fetch('/api/guestbook/admin', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ id: id, action: act }) }).then(adminLoad);
    });
    if (key) adminLoad(); else $('#gb-admin-key').hidden = false;
  }

  Promise.all([getJSON('/content/site.json'), getJSON('/content/projects.json')]).then(function (r) {
    var site = r[0], data = r[1];
    if (page === 'home') renderHome(site, data);
    if (page === 'project') renderProject(site, data);
    if (page === 'book') renderBook(site, data);
    if (page === 'statement') renderStatement(site, data);
    if (page === 'about') renderAbout(site);
    if (page === 'postcards') renderPostcards(site);
    if (page === 'guestbook') renderGuestbook(site);
  }).catch(function (err) {
    console.error(err);
  });
})();
