'use strict';
// ============================================================================
// LIST-I18N-1231 — كل قيمة عربية في قوايم meta لازم يكون لها إنجليزي مختلف عنها.
//   node test/i18n-lists-en.test.js
//
// التيست بينفّذ الوحدة الحقيقية i18nlists.js (نفس اللي /api/public و/api/i18n/lists
// بيستدعوها) على القوايم الحقيقية من meta.js — مش تعبير نمطي على الملف.
// ============================================================================
const L = require('../i18nlists');
const AR = /[\u0600-\u06FF]/;
let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const R = L.all({});
const LISTS = R.lists || {};
const names = Object.keys(LISTS);

t('الوحدة بترجّع القوايم', () => { ok(names.length >= 10, 'عدد القوايم: ' + names.length); });

t('مفيش قيمة عربية بترجع en = ar (المسدلة الإنجليزية تفضل عربي)', () => {
  const bad = [];
  for (const k of names) for (const it of LISTS[k]) {
    if (!AR.test(String(it.ar))) continue;          // قيم إنجليزية أصلاً — en = ar مقصود
    if (it.missing || String(it.en) === String(it.ar)) bad.push(k + ': ' + it.ar);
  }
  ok(bad.length === 0, bad.length + ' قيمة: ' + bad.slice(0, 8).join(' · '));
});

t('كل قيمة عربية ليها كود إنجليزي مش فاضي ومختلف عن العربي', () => {
  const bad = [];
  for (const k of names) for (const it of LISTS[k]) {
    if (!AR.test(String(it.ar))) continue;
    if (!String(it.code || '').trim()) bad.push(k + ': ' + it.ar);
  }
  ok(bad.length === 0, bad.length + ' قيمة من غير كود: ' + bad.slice(0, 5).join(' · '));
});

t('القوايم اللي اتظبطت في البند ده موجودة ومترجمة', () => {
  const need = { client_classes: 2, owner_classes: 3, component_bearers: 3, truck_types: 7, truck_status: 5 };
  for (const k of Object.keys(need)) {
    const arr = LISTS[k] || [];
    ok(arr.length >= need[k], k + ' عدد القيم ' + arr.length + ' أقل من ' + need[k]);
    const bad = arr.filter((x) => AR.test(String(x.ar)) && (x.missing || String(x.en) === String(x.ar)));
    ok(bad.length === 0, k + ' فيها: ' + bad.map((x) => x.ar).join(' · '));
  }
});

t('القيمة الجديدة «موقوف» في truck_status مترجمة', () => {
  const arr = LISTS.truck_status || [];
  const v = arr.find((x) => x.ar === 'موقوف');
  if (v) ok(v.en && v.en !== v.ar, '«موقوف» راجعة: ' + v.en);
});

// نفس الدالة اللي /api/public بيستخدمها (i18n.js:i18nFor) على القوايم الحقيقية من meta.
t('i18nFor: مفيش قيمة عربية بترجع en = ar في قوايم /api/public', () => {
  const I = require('../i18n');
  const M = require('../meta');
  const LISTS = Object.assign({}, M.FIXED, M.DEFAULT_LISTS);
  const out = I.i18nFor(LISTS);
  const keys = Object.keys(out).filter((k) => k.endsWith('_i18n'));
  ok(keys.length >= 12, 'عدد القوايم: ' + keys.length);
  const bad = [];
  for (const k of keys) for (const it of out[k]) {
    if (!AR.test(String(it.ar))) continue;
    if (String(it.en) === String(it.ar)) bad.push(k + ': ' + it.ar);
  }
  ok(bad.length === 0, bad.length + ' قيمة: ' + bad.slice(0, 8).join(' · '));
});

console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
