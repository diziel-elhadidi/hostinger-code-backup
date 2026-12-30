'use strict';
// UJ-XSS-01 — تشغيل dzSafeHtml فعلًا على شجرة DOM جاهزة (مش grep على السورس).
//   node test/uj-xss-01-dzsafehtml-behavior.test.js
// بنبني الشجرة اللي المتصفح كان هيبنيها من الماركب، ونشوف الحمايـة عملت إيه فيها:
// أي تاج مش في القايمة لازم يتشال، وأي on* أو href/src/xlink:href بـjavascript: لازم يتشال.
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i0 = APP.indexOf('function dzSafeHtml(');
ok(i0 > -1, 'dzSafeHtml موجودة في public/app.js');
let src = 'function dzSafeHtml(){return "";}';
if (i0 > -1) { let d = 0; for (let k = APP.indexOf('{', i0); k < APP.length; k++) { if (APP[k] === '{') d++; else if (APP[k] === '}') { d--; if (!d) { src = APP.slice(i0, k + 1); break; } } } }

// شجرة مصغّرة: العقدة بتسجل كل نداء remove/removeAttribute عشان الفحص يقرا القرار
function mk(tag, attrs, kids) {
  const n = { tagName: tag, attributes: (attrs || []).map(([name, value]) => ({ name, value })), _kids: [], removed: false, dropped: [], parent: null };
  Object.defineProperty(n, 'children', { get() { return n._kids.filter((c) => c.tagName !== '#text'); } });   // DOM: children = العناصر بس، مش نصوص
  (kids || []).forEach((c) => { c.parent = n; n._kids.push(c); });
  n.removeAttribute = (name) => { n.dropped.push(name); n.attributes = n.attributes.filter((a) => a.name !== name); };
  n.remove = () => { n.removed = true; };
  return n;
}
function mkText(t) { const n = { tagName: '#text', _kids: [], attributes: [], textContent: t, removed: false }; n.remove = () => { n.removed = true; }; n.removeAttribute = () => { }; return n; }
const ser = (n) => { if (n.removed) return ''; if (n.tagName === '#text') return String(n.textContent || ''); return '<' + n.tagName + n.attributes.map((a) => ' ' + a.name + '="' + a.value + '"').join('') + '>' + (n._kids || n.children || []).map(ser).join('') + '</' + n.tagName + '>'; };
function run(rootKids, allowTags) {
  const root = mk('div', [['id', 'dzroot']], rootKids);
  root.remove = () => { };
  const node = { children: root._kids, get innerHTML() { return root._kids.map(ser).join(''); } };
  const doc = { getElementById: (id) => (id === 'dzroot' ? node : null) };
  const ctx = vm.createContext({ DOMParser: class { parseFromString() { return doc; } }, Set, String, Array, console });
  vm.runInContext(src + '\n; globalThis.__dz = dzSafeHtml;', ctx);
  return { out: String(ctx.__dz('x', allowTags)), kids: rootKids };
}

// ١) المحتوى المسموح بيفضل زي ما هو
{ const b = mk('b', [], [mkText('نص')]);
  const r = run([b]);
  ok(!b.removed && b.dropped.length === 0, 'b المسموح بيفضل ومفيش أي حذف', r.out);
  ok(r.out.indexOf('<b>') === 0, 'والتاج لسه في الخرج', r.out); }

// ٢) on* بيتشال والتاج بيفضل
{ const b = mk('b', [['onclick', 'alert(1)']], []);
  run([b]);
  ok(!b.removed && b.dropped.indexOf('onclick') > -1, 'onclick بيتشال من التاج المسموح', b.dropped); }

// ٣) تاج مش مسموح بيتشال بالكامل
{ const s = mk('script', [], []);
  run([s]);
  ok(s.removed, 'script بيتشال بالكامل'); }
{ const f = mk('iframe', [['src', 'x']], []);
  run([f]);
  ok(f.removed, 'iframe مش في القايمة = يتشال'); }

// ٤) javascript: في href/src/xlink:href بيتشال
{ const a = mk('a', [['href', 'javascript:alert(1)']], []);
  run([a]);
  ok(!a.removed && a.dropped.indexOf('href') > -1, 'href javascript: بيتشال والتاج بيفضل', a.dropped); }
{ const a = mk('a', [['href', 'https://diziel.app/privacy']], []);
  run([a]);
  ok(a.dropped.length === 0, 'href سليم بيفضل'); }
{ const a = mk('a', [['xlink:href', ' javascript:alert(1)']], []);
  run([mk('svg', [], [a])], ['svg', 'a']);
  ok(a.dropped.indexOf('xlink:href') > -1, 'xlink:href javascript: بيتشال في SVG', a.dropped); }

// ٥) المسموح حوالين المشيل بيفضل
{ const ifr = mk('iframe', [], []); const txt = mkText('نص');
  const d = mk('div', [], [ifr, txt]);
  const r = run([d]);
  ok(ifr.removed && !d.removed && r.out.indexOf('نص') > -1, 'div بيفضل وiframe بيتشال والنص بيفضل', r.out); }

// ٦) قايمة تاجات مخصّصة بتحترم
{ const p = mk('p', [], []); const b2 = mk('b', [], []);
  run([p, b2], ['b']);
  ok(p.removed && !b2.removed, 'القايمة المخصّصة: p يتشال وb يفضل'); }

// ٧) الفاضي مايرميش
{ const r = run([]); ok(r.out === '', 'ماركب فاضي = خرج فاضي'); }
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
