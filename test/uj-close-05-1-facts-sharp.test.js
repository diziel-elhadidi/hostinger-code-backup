'use strict';
// UJ-CLOSE-05-1-FACTS — closeFacts بترسم الحقائق الستة، واللي مش موجود يبان «غير متاح» مش يختفي.
//   node test/uj-close-05-1-facts-sharp.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const i0 = APP.indexOf('function closeFacts(c, s, mny) {');
ok(i0 > -1, 'closeFacts موجودة في public/app.js');
let src = 'function closeFacts(){return null;}', i1 = -1;
if (i0 > -1) { let d = 0; for (let k = APP.indexOf('{', i0); k < APP.length; k++) { if (APP[k] === '{') d++; else if (APP[k] === '}') { d--; if (!d) { i1 = k + 1; break; } } } if (i1 > i0) src = APP.slice(i0, i1); }
ok(i1 > i0, 'استخرجت جسم closeFacts');
const el = (tag, attrs, ...kids) => { const e = { tag, attrs: attrs || {}, children: [], textContent: '' }; e.append = (...xs) => { for (const x of xs) { const n = (x && typeof x === 'object') ? x : { tag: '#text', textContent: String(x), children: [] }; if (n.tag === '#text') e.textContent += n.textContent; e.children.push(n); } return e; }; if (kids.length) e.append(...kids); return e; };
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && (n.textContent || (n.children || []).map(textOf).join(''))) || '');
const flat = (n) => walk(n).map(textOf).join(' | ');
const money = (v) => (v == null ? 'غير متاح' : Number(v).toLocaleString('en-US') + ' EGP');
const build = (c, s) => { const target = {}; const G = { h: el, console, Number, String, Object, Array, globalThis: target }; const h2 = { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k in G ? G[k] : ((...a) => el('div')))), set: (t, k, v) => { t[k] = v; return true; } }; const ctx = vm.createContext(new Proxy(target, h2)); vm.runInContext(src + '\n; globalThis.__f = closeFacts;', ctx); return target.__f(c, s, money); };

const full = { code: 'OP-77', pod: { ok: true, via: 'bol' }, owner: { locked: true, amount: 42000 }, diff: { agreed: 50000, final: 52000, delta: 2000 } };
const t1 = flat(build(full, { code: 'OP-77' }));
['النقلة', 'OP-77', 'المتفق عليه', '50,000', 'المستحق النهائي (اللي عليه)', '52,000', 'الفرق', '2,000', 'إثبات التسليم', 'بوليصة موقّعة', 'حق صاحب العربية', 'محجوز', '42,000'].forEach((n) => ok(t1.indexOf(n) >= 0, 'الحالة الكاملة: ' + n, t1));

const t2 = flat(build({ diff: {} }, { code: 'OP-9' }));
ok((t2.match(/غير متاح/g) || []).length >= 4, 'الناقص بيبان «غير متاح» (مش فاضي)', t2);
ok(t2.indexOf('غير محجوز') >= 0, 'حق صاحب العربية غير المحجوز بيبان بالنص');
ok(t2.indexOf('OP-9') >= 0, 'كود النقلة من s لو مش في c');

const t3 = flat(build({ code: 'OP-5', pod: { ok: true, via: 'pod' }, owner: { locked: false }, diff: { agreed: 1000, final: 1000, delta: 0 } }, {}));
ok(t3.indexOf('مستند POD') >= 0, 'إثبات التسليم من مستند POD');
ok(t3.indexOf('غير محجوز') >= 0, 'حق صاحب العربية مش محجوز');

ok(/closeFacts\(c, s, mny\)/.test(APP), 'closeBox بتنادي closeFacts');
ok(/const factsBox = closeFacts\(c, s, mny\);/.test(APP) && /factsBox/.test(APP), 'النتيجة مركّبة في الشاشة');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
