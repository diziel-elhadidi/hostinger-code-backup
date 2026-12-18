/* i18n client runtime — BUILD: scripts/i18n-build.js. متعدّلوش بإيدكم.
   نفس منطق محرك الترجمة اللي في public/app.js (look + compound + قوالب {}).
   بيتحمّل بس لما الصفحة تكون إنجليزي. */
(function () {
  'use strict';
  if (typeof window === 'undefined' || !window.I18N_EN) return;
  var AR_RE = /[\u0600-\u06FF]/;
  var dict = Object.create(null), idx = new Map(), memo = new Map();
  var miss = new Set();
  var SKIP_TAG = { SCRIPT: 1, STYLE: 1, PRE: 1, CODE: 1, TEXTAREA: 1, NOSCRIPT: 1 };
  var TR_ATTR = ['placeholder', 'title', 'aria-label', 'alt'];

  function buildIdx() {
    var src = window.I18N_EN || {};
    for (var k in src) {
      if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
      var v = src[k];
      if (k.indexOf('{}') === -1) { dict[k] = v; continue; }
      var parts = k.split('{}');
      var re = new RegExp('^' + parts.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('(.+?)') + '$');
      var pat = { re: re, en: v, lit: parts.join('').replace(/[^\u0600-\u06FF]/g, '').length };
      var words = parts.join(' ').split(/[\s،,:.()\-–—•|\/؟?!«»"']+/).filter(function (w) { return w && AR_RE.test(w); }).sort(function (a, b) { return b.length - a.length; });
      var w0 = words[0] || '';
      if (!idx.has(w0)) idx.set(w0, []);
      idx.get(w0).push(pat);
    }
  }

  function fillT(en, caps) {
    var i = 0;
    return en.replace(/\{(\d*)\}/g, function (_, n) {
      var v = n === '' ? caps[i++] : caps[+n];
      return v == null ? '' : v;
    });
  }

  function look(key) {
    var d = dict[key];
    if (d !== undefined) return d;
    var best = null, bm = null, seen = new Set();
    var cands = key.split(/[\s،,:.()\-–—•|\/؟?!«»"']+/).filter(function (x) { return x && AR_RE.test(x); }).concat(['']);
    for (var ci = 0; ci < cands.length; ci++) {
      var ps = idx.get(cands[ci]) || [];
      for (var pi = 0; pi < ps.length; pi++) {
        var p = ps[pi];
        if (seen.has(p)) continue;
        seen.add(p);
        if (best && p.lit <= best.lit) continue;
        var m = p.re.exec(key);
        if (!m) continue;
        if (p.lit <= 4 && m.slice(1).some(function (c) { return AR_RE.test(c) && dict[c.trim()] === undefined; })) continue;
        best = p; bm = m;
      }
    }
    return best ? fillT(best.en, bm.slice(1).map(function (c) { return trq(c, 1); })) : undefined;
  }

  var SEPS = [[' • ', ' • '], [' · ', ' · '], [' — ', ' — '], ['، ', ', '], [' ← ', ' → '], [' | ', ' | '], [' / ', ' / ']];

  function compound(key, dep) {
    if (dep > 3) return undefined;
    var m = /^([+＋−\-←→⚠⏳•✓✔✕×]+\s*)(.+)$/.exec(key);
    if (m) {
      var r = trq(m[2], dep + 1, true);
      return r === undefined ? undefined : m[1].replace('←', '→') + r;
    }
    for (var si = 0; si < SEPS.length; si++) {
      var sep = SEPS[si][0], rep = SEPS[si][1];
      if (key.indexOf(sep) === -1) continue;
      var any = false;
      var out = key.split(sep).map(function (x) {
        var t = x.trim();
        var rr = trq(t, dep + 1, true);
        if (rr !== undefined) { if (rr !== t || !AR_RE.test(t)) any = true; return rr; }
        return t;
      });
      if (any) return out.join(rep);
    }
    m = /^(.+?)\s*\(([^()]+)\)$/.exec(key);
    if (m) {
      var a = trq(m[1], dep + 1, true), b = trq('(' + m[2] + ')', dep + 1, true);
      if (b === undefined || b === null) b = trq(m[2], dep + 1, true);
      if (a !== undefined) return a + ' ' + (b !== undefined && b !== null && b.charAt(0) === '(' ? b : '(' + (b == null ? m[2] : b) + ')');
    }
    m = /^([^:]{1,40}):\s*(.+)$/.exec(key);
    if (m) {
      var x1 = trq(m[1] + ':', dep + 1, true);
      var x2 = x1 === undefined ? trq(m[1], dep + 1, true) : undefined;
      var y1 = trq(m[2], dep + 1, true);
      if (x1 !== undefined || x2 !== undefined) return (x1 !== undefined ? x1 : x2 + ':') + ' ' + (y1 == null ? m[2] : y1);
    }
    return undefined;
  }

  function trq(s, dep, strict) {
    var key = String(s).replace(/\s+/g, ' ').trim();
    if (!AR_RE.test(key)) return key;
    var r = look(key);
    if (r === undefined) r = compound(key, dep || 0);
    return (r === undefined && !strict) ? key : r;
  }

  function tr(s) {
    if (s == null) return s;
    var str = String(s);
    if (!AR_RE.test(str)) return str;
    var hit = memo.get(str);
    if (hit !== undefined) return hit;
    var key = str.replace(/\s+/g, ' ').trim();
    var out = look(key);
    if (out === undefined) out = compound(key, 0);
    if (out === undefined) { miss.add(key); out = key; }
    out = str.match(/^\s*/)[0] + out + str.match(/\s*$/)[0];
    memo.set(str, out);
    return out;
  }

  buildIdx();

  window.DZ_I18N = { tr: tr, t: tr, lang: 'en', misses: function () { return Array.from(miss); }, dictSize: Object.keys(dict).length };

  // الترجمة بتحصل على عُقد النص بس — مش على الـattributes (غير القائمة المسموحة) ولا على script/style.
  function skipEl(el) {
    if (!el || el.nodeType !== 1) return false;
    if (SKIP_TAG[el.tagName]) return true;
    try { if (el.closest && el.closest('[data-i18n-skip]')) return true; } catch (e) {}
    return false;
  }

  function walk(node) {
    if (!node) return;
    if (node.nodeType === 3) {
      var p = node.parentNode;
      if (!p || p.nodeType !== 1 || skipEl(p)) return;
      var s = node.nodeValue;
      if (!s || !AR_RE.test(s)) return;
      var t = tr(s);
      if (t !== s) node.nodeValue = t;
      return;
    }
    if (node.nodeType !== 1) return;
    if (skipEl(node)) return;
    for (var i = 0; i < TR_ATTR.length; i++) {
      var a = TR_ATTR[i], v = node.getAttribute && node.getAttribute(a);
      if (v && AR_RE.test(v)) { var tv = tr(v); if (tv !== v) node.setAttribute(a, tv); }
    }
    for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
  }

  function setDir() {
    var el = document.documentElement;
    el.lang = 'en';
    el.dir = 'ltr';
  }

  function run() {
    setDir();
    try { walk(document.body || document.documentElement); } catch (e) {}
  }

  function auto() {
    if (!window.DZ_I18N_AUTO) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true });
    else run();
    // أي عُقدة تتضاف بعد كده بتتترجم برضه — الترجمة متطابقة (idempotent): النص الإنجليزي مش مفتاح في القاموس.
    try {
      var mo = new MutationObserver(function (recs) {
        for (var i = 0; i < recs.length; i++) {
          var added = recs[i].addedNodes;
          for (var j = 0; j < added.length; j++) walk(added[j]);
        }
      });
      var start = function () { mo.observe(document.body || document.documentElement, { childList: true, subtree: true, characterData: true }); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
      else start();
    } catch (e) {}
  }

  auto();
})();
