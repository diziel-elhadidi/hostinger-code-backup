'use strict';
// ============================================================================
// test/uj-price-09-10-12-quotes-roles.test.js — UJ-PRICE-09/10/12
//   قرار محمد ٢٢ ديسمبر (أ): admin · executive · sales · operations كلهم يشوفوا ويجهّزوا
//   قوائم النشر وطلبات عروض الموردين في /api/quotes. البوابة والعميل ممنوعين.
//   الدليل: على release 5cb92cf480 العمليات مش قادرة تدخل (READERS = admin/executive/sales بس).
//   node test/uj-price-09-10-12-quotes-roles.test.js
// ============================================================================
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (cond, label, extra) => { if (!cond) { fails++; console.log('✗ ' + label + (extra ? ' — ' + extra : '')); } else console.log('✓ ' + label); };

const db = new DatabaseSync(':memory:');
// جداول بيقراها التحميل نفسه (onboard.js) — مش موضوع التيست، بس لازم تبقى موجودة
db.exec('CREATE TABLE signup_docs(id INTEGER PRIMARY KEY AUTOINCREMENT, signup INTEGER, signup_id INTEGER, title TEXT, kind TEXT, status TEXT, optional INTEGER, stored TEXT)');
const D = {
  db, DATA_DIR: '/tmp/dz-test-data', dir: '/tmp/dz-test-data',
  now: () => '2026-12-22T09:00:00.000Z', audit: () => {}, bump: () => {}, getSettings: () => ({}), getRow: () => null,
  noTest: () => '', tx: (f) => f(),
};
const p = require.resolve('../db');
require.cache[p] = { id: p, filename: p, loaded: true, exports: D };
// موديولات بتعمل استعلامات وقت التحميل ومش لها علاقة بحراسة الأدوار
const stub = (rel, ex) => { try { const q = require.resolve(rel); require.cache[q] = { id: q, filename: q, loaded: true, exports: ex }; } catch (e) { /* مش موجود */ } };
stub('../onboard', { ensure: () => {}, route: async () => false });

let Q;
try { Q = require(process.env.QUOTES_JS || '../quotes'); } catch (e) { console.log('✗ تحميل quotes فشل: ' + e.message); process.exit(1); }
ok(typeof Q.route === 'function', '٠) quotes.route موجودة');
ok(Array.isArray(Q.READERS) && Array.isArray(Q.REQUESTERS), '٠) قوائم الأدوار مصدَّرة للفحص');
const READERS = Q.READERS || [], REQUESTERS = Q.REQUESTERS || [];
if (typeof Q.route !== 'function') { console.log('\nFAILED: ' + fails); process.exit(1); }

// ١) الأربعة يشوفوا
for (const role of ['admin', 'executive', 'sales', 'operations']) ok(READERS.includes(role), '١) ' + role + ' بيشوف /api/quotes');
// ٢) البوابة والعميل لأ
for (const role of ['portal', 'client', 'supplier', 'driver']) ok(!READERS.includes(role), '٢) ' + role + ' ممنوع من /api/quotes');
// ٣) الأربعة يجهّزوا قوائم النشر وطلبات عروض الموردين
for (const role of ['admin', 'executive', 'sales', 'operations']) ok(REQUESTERS.includes(role), '٣) ' + role + ' بيجهّز وينشر طلب عروض موردين');
for (const role of ['portal', 'client']) ok(!REQUESTERS.includes(role), '٣) ' + role + ' ممنوع من نشر الطلبات');

// ٣-ب) تسجيل رد المورد بالنيابة: للأدمن والتنفيذي والتشغيل بس — المبيعات مابتعملوش
ok(Array.isArray(Q.ENTER), '٣-ب) قائمة ENTER مصدَّرة');
{ const E = Q.ENTER || [];
  for (const role of ['admin', 'executive', 'operations']) ok(E.includes(role), '٣-ب) ' + role + ' بيسجّل رد المورد');
  ok(!E.includes('sales'), '٣-ب) المبيعات مابيسجّلوش رد مورد (قرار محمد)');
  ok(!E.includes('portal') && !E.includes('client'), '٣-ب) البوابة والعميل ممنوعين'); }

// ٤) الراوت نفسه: الحراسة قبل أي شغل
const mk = (role, pathArr) => {
  const forbid = (m) => { const e = new Error(m || 'forbidden'); e.code = 'FORBID'; throw e; };
  const nf = (m) => { const e = new Error(m || 'not found'); e.code = 'NF'; throw e; };
  const bad = (m) => { const e = new Error(m || 'bad'); e.code = 'BAD'; throw e; };
  const pa = pathArr || ['quotes', '__probe'];
  return { u: role == null ? undefined : { role, username: 'u-' + role, perms: {} }, p: pa, method: 'GET', url: new URL('http://x/api/' + pa.join('/') + '?offer=X'), forbid, nf, bad, send: () => true, res: {}, req: {}, readBody: async () => ({}) };
};
const outcome = async (ctx) => { try { const r = await Q.route(ctx); return r === false ? 'PASSED' : 'HANDLED'; } catch (e) { return e.code === 'FORBID' ? 'FORBID' : 'PASSED'; } };

(async () => {
  for (const role of ['admin', 'executive', 'sales', 'operations']) { const o = await outcome(mk(role)); ok(o === 'PASSED', '٤) الراوت بيعدّي حراسة الدور لـ' + role, o); }
  for (const role of ['portal', 'client', 'supplier']) { const o = await outcome(mk(role)); ok(o === 'FORBID', '٤) الراوت بيرفض ' + role, o); }

  // ٥) مسار طلب عروض الموردين (candidates) بيعدّي للمبيعات والتشغيل
  for (const role of ['sales', 'operations']) { const o = await outcome(mk(role, ['quotes', 'candidates'])); ok(o !== 'FORBID', '٥) ' + role + ' بيطلب عروض من الموردين', o); }
  for (const role of ['portal', 'client']) { const o = await outcome(mk(role, ['quotes', 'candidates'])); ok(o === 'FORBID', '٥) ' + role + ' ممنوع من طلب عروض الموردين', o); }

  console.log(fails ? ('\nFAILED: ' + fails) : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
