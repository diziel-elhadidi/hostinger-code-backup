'use strict';
// test/uj-exp-01-5-ack-ui.test.js — UJ-EXP-01-5-ACK-UI
//   إقرار العميل بدفع العهدة: الراوت موجود (WP-13) والواجهة مكانتش بتناديه.
//   الاسم من الحساب (مش خانة نص حر) · المفوَّض من قايمة المسجّلين بس ·
//   ولو ماينفعش يقرّ، الشاشة تقول السبب مش تسيب زرار ميت.
//   node test/uj-exp-01-5-ack-ui.test.js
const fs = require('node:fs'); const path = require('node:path'); const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : '')); } else { pass++; console.log('✓ ' + l); } };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

const el = (tag, attrs, ...kids) => {
  const e = { tag, attrs: attrs || {}, children: [], _cls: new Set(), textContent: '', style: {}, value: '', disabled: false };
  if (attrs && attrs.class) String(attrs.class).split(/\s+/).filter(Boolean).forEach((c) => e._cls.add(c));
  e.append = (...xs) => { for (const x of xs) { if (Array.isArray(x)) { e.append(...x); continue; } if (x == null) continue; const n = (x && typeof x === 'object') ? x : { tag: '#text', textContent: String(x), children: [], _cls: new Set() }; if (n.tag === '#text') e.textContent += n.textContent; e.children.push(n); } return e; };
  if (kids.length) e.append(...kids);
  return e;
};
const walk = (n, out) => { out = out || []; if (!n) return out; out.push(n); (n.children || []).forEach((c) => walk(c, out)); return out; };
const textOf = (n) => String((n && (n.textContent || (n.children || []).map(textOf).join(''))) || '');
const flat = (n) => walk(n).map(textOf).join(' | ');
const findBtn = (n, t) => walk(n).find((x) => x.tag === 'button' && textOf(x).includes(t));

// ---- استخراج custodyAckBox ----
const i0 = APP.indexOf('function custodyAckBox(s) {');
ok(i0 > -1, 'لقيت custodyAckBox في public/app.js');
let depth = 0, i1 = -1;
for (let k = APP.indexOf('{', i0); k < APP.length && i0 > -1; k++) {
  if (APP[k] === '{') depth++;
  else if (APP[k] === '}') { depth--; if (depth === 0) { i1 = k + 1; break; } }
}
ok(i1 > i0, 'استخرجت جسم custodyAckBox');
const src = i0 > -1 ? APP.slice(i0, i1) : 'function custodyAckBox(){return null;}';
const calls = [];
const build = (s) => {
  const target = {};
  const G = {
    h: el, console, Number, String, Object, Array, encodeURIComponent,
    pMoney: (v) => (v == null ? '—' : Number(v).toLocaleString('en-US') + ' EGP'),
    pTime: (v) => String(v || '').slice(0, 16),
    api: async (p, o) => { calls.push({ path: p, method: (o && o.method) || 'GET', body: o && o.body }); return { ok: true }; },
    toast: () => {}, fail: () => {}, portalRoute: () => {}, PORTAL: {},
  };
  G.globalThis = target;
  const h2 = { has: () => true, get: (t, k) => (k in t ? t[k] : (typeof k === 'string' && k in G ? G[k] : ((...a) => el('div')))), set: (t, k, v) => { t[k] = v; return true; } };
  vm.runInContext(src + '\n; globalThis.__b = custodyAckBox;', vm.createContext(new Proxy(target, h2)));
  return target.__b(s);
};

// ---- ١) مش مطلوب → مفيش صندوق ----
ok(build({ code: 'OP-1', custody_ack: { required: false } }) === null, 'لو العهدة مش مطلوبة، مفيش صندوق');

// ---- ٢) مستني الإقرار → الاسم من الحساب وزرار ----
const s2 = { code: 'OP-2', currency: 'EGP', custody_ack: { required: true, amount: 3000, can: true, me: 'أحمد محمد', delegates: [], client: null } };
const n2 = build(s2); const t2 = flat(n2);
ok(t2.includes('مستني إقرارك'), 'قبل الإقرار: «مستني إقرارك»');
ok(t2.includes('أحمد محمد'), 'الاسم معروض من الحساب');
ok(!!findBtn(n2, 'أقرّيت'), 'فيه زرار إقرار');
ok(t2.includes('3,000'), 'مبلغ العهدة ظاهر');
const btn = findBtn(n2, 'أقرّيت');
(async () => {
  if (btn && btn.attrs && typeof btn.attrs.onclick === 'function') await btn.attrs.onclick();   // على الأساس مفيش زرار — الفحص بيفشل مش بيكراش
  const c = calls[calls.length - 1] || {};
  ok(c.path === 'portal/ops/OP-2/custody-ack', 'الزرار بينادي الراوت الصح', c.path);
  ok(c.method === 'POST', 'بـPOST');
  ok(c.body && c.body.signer_kind === 'client', 'signer_kind = client لما يقرّ بنفسه', c.body);
  ok(c.body && c.body.signer_name === 'أحمد محمد', 'الاسم من الحساب مش من خانة نص', c.body);

  // ---- ٣) مفوَّضين: قايمة اختيار مش نص حر ----
  const s3 = { code: 'OP-3', currency: 'EGP', custody_ack: { required: true, amount: 1000, can: true, me: 'أحمد', delegates: [{ name: 'سامي' }, { name: 'هدى' }] } };
  const n3 = build(s3); const t3 = flat(n3);
  ok(t3.includes('مفوَّض: سامي') && t3.includes('مفوَّض: هدى'), 'المفوَّضين في قايمة اختيار', t3);
  ok(!walk(n3).some((x) => x.tag === 'input' && String((x.attrs || {}).type || '') === 'text'), 'مفيش خانة نص حر للاسم');

  // ---- ٤) ممنوع يقرّ → السبب بيبان، مفيش زرار ----
  for (const why of ['الرحلة ملغاة — مفيش إقرار عليها', 'إقرار العهدة على الورق في الإعدادات الحالية — مش إلكتروني', 'الإعدادات بتطلب إقرار من مفوَّض، ومفيش مفوَّض مسجّل على حسابكم']) {
    const n4 = build({ code: 'OP-4', currency: 'EGP', custody_ack: { required: true, amount: 500, can: false, why, me: 'أحمد' } });
    ok(flat(n4).includes(why), 'السبب ظاهر: ' + why.slice(0, 32) + '…');
    ok(!findBtn(n4, 'أقرّيت'), 'ومفيش زرار ميت في الحالة دي');
  }

  // ---- ٥) بعد الإقرار → «أقرّيت» بالاسم والوقت ----
  const n5 = build({ code: 'OP-5', currency: 'EGP', custody_ack: { required: true, amount: 2000, client: { at: '2026-12-22T10:00:00', name: 'أحمد محمد', kind: 'client' }, me: 'أحمد' } });
  const t5 = flat(n5);
  ok(t5.includes('أقرّيت') && t5.includes('أحمد محمد'), 'بعد الإقرار: «أقرّيت» بالاسم');
  ok(!findBtn(n5, 'أقرّيت إني'), 'مفيش زرار تاني بعد الإقرار');

  // ---- ٦) التوصيل في صفحة الرحلة + السيرفر ----
  ok(/custodyAckBox\(s\)/.test(APP), 'الصندوق متوصل في صفحة الرحلة');
  ok(/custody_ack = \{/.test(PORTAL), 'السيرفر بيبعت custody_ack في استجابة الرحلة');
  ok(/require\('\.\/custodyack'\)\.state|_CA\.state\(_row\)/.test(PORTAL), 'الحالة من custodyack.state');
  ok(/require\('\.\/custodyflow'\)\.summary|_CF\.summary\(o\.code\)/.test(PORTAL), 'والإعدادات/الإقرار من custodyflow.summary');
  ok(/p\[1\] === 'ops' && p\[2\] && p\[3\] === 'custody-ack'/.test(PORTAL), 'الراوت نفسه موجود على السيرفر');

  console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
  process.exit(fail === 0 ? 0 : 1);
})();
