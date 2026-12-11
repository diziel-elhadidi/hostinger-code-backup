/* Diziel site search — overlay + live results over /search-index.json */
(function () {
  if (window.dzSearch) return;
  var IDX = null, IDX_URL = '/search-index.json?v=b21365bc', loading = null, cur = 0, rows = [];

  function norm(s) {
    return (s || '')
      .replace(/[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g, '')
      .replace(/[\u0623\u0625\u0622]/g, '\u0627')
      .replace(/\u0629/g, '\u0647')
      .replace(/\u0649/g, '\u064A')
      .replace(/\u0624/g, '\u0648')
      .replace(/\u0626/g, '\u064A')
      .toLowerCase();
  }

  function esc(s) {
    return (s || '').replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function build() {
    var wrap = document.createElement('div');
    wrap.className = 'dzs';
    wrap.setAttribute('role', 'dialog');
    wrap.setAttribute('aria-modal', 'true');
    wrap.setAttribute('aria-label', '\u0628\u062D\u062B \u0641\u064A \u0627\u0644\u0645\u0648\u0642\u0639');
    wrap.innerHTML =
      '<div class="dzs-bd" data-dzs-close></div>' +
      '<div class="dzs-p" role="document">' +
      '<div class="dzs-bar"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M10.5 3a7.5 7.5 0 1 1-4.6 13.4l-3.2 3.2-1.4-1.4 3.2-3.2A7.5 7.5 0 0 1 10.5 3Zm0 2a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11Z" fill="currentColor"/></svg>' +
      '<input class="dzs-in" type="search" autocomplete="off" spellcheck="false" placeholder="\u0627\u0628\u062D\u062B \u0639\u0646 \u0635\u0641\u062D\u0629 \u0623\u0648 \u062E\u062F\u0645\u0629\u2026" aria-label="\u0627\u0644\u0628\u062D\u062B" />' +
      '<button class="dzs-x" type="button" data-dzs-close aria-label="\u0625\u063A\u0644\u0627\u0642">Esc</button></div>' +
      '<div class="dzs-r" role="listbox" aria-live="polite"></div>' +
      '<div class="dzs-h"><span><b>/</b> \u0623\u0648 <b>Ctrl</b>+<b>K</b> \u0644\u0644\u0641\u062A\u062D</span><span><b>\u2191\u2193</b> \u0644\u0644\u062A\u0646\u0642\u0644 \u00B7 <b>Enter</b> \u0644\u0644\u0641\u062A\u062D \u00B7 <b>Esc</b> \u0644\u0644\u0625\u063A\u0644\u0627\u0642</span></div>' +
      '</div>';
    document.body.appendChild(wrap);
    wrap.querySelector('.dzs-in').addEventListener('input', onType);
    wrap.querySelector('.dzs-in').addEventListener('keydown', onKey);
    wrap.addEventListener('click', function (e) {
      if (e.target.closest('[data-dzs-close]')) close();
      var a = e.target.closest('.dzs-it');
      if (a) go(+a.getAttribute('data-i'));
    });
    return wrap;
  }

  var el = null;

  function open() {
    if (!el) el = build();
    el.classList.add('on');
    document.documentElement.style.overflow = 'hidden';
    var inp = el.querySelector('.dzs-in');
    inp.value = '';
    inp.focus();
    if (!IDX) {
      el.querySelector('.dzs-r').innerHTML = '<div class="dzs-em">\u0628\u062A\u062D\u0645\u0651\u0644 \u0627\u0644\u0641\u0647\u0631\u0633\u2026</div>';
      load();
    } else render('');
  }

  function close() {
    if (!el) return;
    el.classList.remove('on');
    document.documentElement.style.overflow = '';
  }

  function load() {
    if (loading) return loading;
    loading = fetch(IDX_URL, { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (d) { IDX = d.items || []; if (el) render(el.querySelector('.dzs-in').value); })
      .catch(function () {
        if (el) el.querySelector('.dzs-r').innerHTML = '<div class="dzs-em">\u0645\u0634 \u0642\u0627\u062F\u0631 \u0623\u062D\u0645\u0651\u0644 \u0627\u0644\u0641\u0647\u0631\u0633. \u062C\u0631\u0651\u0628 \u062A\u0627\u0646\u064A.</div>';
      });
    return loading;
  }

  function score(it, toks) {
    var t = norm(it.t + ' ' + it.h), b = norm(it.p + ' ' + (it.s || []).join(' ') + ' ' + (it.x || '') + ' ' + it.u), s = 0;
    for (var i = 0; i < toks.length; i++) {
      var k = toks[i], inT = t.indexOf(k) > -1, inB = b.indexOf(k) > -1;
      if (!inT && !inB) return -1;
      s += (inT ? 3 : 0) + (inB ? 1 : 0);
    }
    if (norm(it.h) === norm(it.t)) s -= 0.5;
    return s;
  }

  function render(q) {
    if (!el) return;
    var box = el.querySelector('.dzs-r');
    var toks = norm(q).split(/\s+/).filter(Boolean);
    var list;
    if (!toks.length) {
      list = IDX.filter(function (i) { return i.l === 'ar'; }).slice(0, 6);
      box.innerHTML = '<div class="dzs-lb">\u0635\u0641\u062D\u0627\u062A \u0645\u0642\u062A\u0631\u062D\u0629</div>';
    } else {
      list = IDX.map(function (i) { return { i: i, s: score(i, toks) }; })
        .filter(function (x) { return x.s > 0; })
        .sort(function (a, b) { return b.s - a.s; })
        .slice(0, 8).map(function (x) { return x.i; });
      box.innerHTML = '';
    }
    rows = list;
    if (!list.length) {
      box.innerHTML += '<div class="dzs-em">\u0645\u0641\u064A\u0634 \u0646\u062A\u0627\u0626\u062C \u0644\u0640 \u00AB' + esc(q) + '\u00BB</div>';
      cur = 0; return;
    }
    var html = box.innerHTML;
    list.forEach(function (it, n) {
      var snip = it.p || (it.s && it.s[0]) || (it.x || '').slice(0, 160);
      html += '<button type="button" class="dzs-it' + (n === cur ? ' on' : '') + '" data-i="' + n + '" role="option">' +
        '<span class="dzs-t">' + esc(it.h || it.t) + '</span>' +
        '<span class="dzs-u">' + esc(it.u) + '</span>' +
        (snip ? '<span class="dzs-s">' + esc(snip) + '</span>' : '') +
        '</button>';
    });
    box.innerHTML = html;
  }

  function onType(e) { cur = 0; render(e.target.value); }

  function move(d) {
    if (!rows.length) return;
    cur = (cur + d + rows.length) % rows.length;
    var box = el.querySelector('.dzs-r');
    var its = box.querySelectorAll('.dzs-it');
    for (var i = 0; i < its.length; i++) its[i].classList.toggle('on', i === cur);
    if (its[cur]) its[cur].scrollIntoView({ block: 'nearest' });
  }

  function onKey(e) {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); go(cur); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  }

  function go(i) {
    var it = rows[i];
    if (!it) return;
    close();
    location.href = it.u;
  }

  document.addEventListener('keydown', function (e) {
    var tag = (e.target.tagName || '').toLowerCase();
    var typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); open(); return; }
    if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); return; }
    if (e.key === 'Escape' && el && el.classList.contains('on')) close();
  }, true);

  document.addEventListener('click', function (e) {
    if (e.target.closest('[data-dzsearch]')) { e.preventDefault(); open(); }
  }, true);

  window.dzSearch = { open: open, close: close };
})();
