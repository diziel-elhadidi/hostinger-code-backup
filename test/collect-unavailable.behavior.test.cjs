'use strict';
// ============================================================================
// COLLECT-UNAVAILABLE — فشل قراءة الفواتير ٤٠٩ معرّف مش ٥٠٠
//   العيب: فشل قراءة الفواتير كان بيرمي Error خام ⇒ ٥٠٠ وشاشة بيضا عند إنشاء طلب الشحنة.
//   الإصلاح: خطأ معرّف ٤٠٩ بكود COLLECT_UNAVAILABLE ورسالة عربية، وبيتسجل في procsafe.
//   القياس سلوكي: بنكسر قراءة الفواتير (الجدول مش موجود) وبنشوف الخطأ اللي الحارس بيرميه:
//   الحالة والكود. على الأب الخطأ خام بلا حالة ⇒ ٥٠٠.
//   الإصلاح: 5e4ef9c4 · الأب: 5e4ef9c4^
//   node test/collect-unavailable.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('collect-unavail-');
const D = require('../db');
let pass = 0, fail = 0;
const CODE = 'COLLECT-UNAVAILABLE';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const C = require('../collect');
C.ensure && C.ensure();
// قراءة الفواتير هتفشل: قاعدة بترمي على أي استعلام (فشل قراءة حقيقي، مش جدول ناقص)
const realDb = D.db;
const failing = { prepare: () => { throw new Error('disk I/O error'); }, exec: () => { throw new Error('disk I/O error'); } };
C.setDb({ db: failing, getSettings: () => (D.getSettings() || {}), setSetting: () => {}, noTest: () => '', audit: () => {}, tx: (f) => f(), now: () => new Date().toISOString() });
const u = { id: 1, username: 'tester', role: 'admin', name: 'tester' };
let err = null, res = null;
try { res = C.status('CL-CU'); } catch (e) { err = e; }
ok('قراءة حالة العميل بترمي عند فشل الفواتير (مش بترجع فاضي)', !!err, res && ('RETURNED ' + JSON.stringify(res).slice(0, 120)));
ok('الحالة ٤٠٩ (مش ٥٠٠)', !!err && Number(err.status) === 409, err && { status: err.status, message: String(err.message).slice(0, 120) });
ok('الكود COLLECT_UNAVAILABLE', !!err && String(err.code) === 'COLLECT_UNAVAILABLE', err && err.code);
ok('الرسالة عربية ومفهومة (مش نص تقني)', !!err && /تعذّر|تعذر|جرّب|جرب/.test(String(err.message)), err && String(err.message).slice(0, 120));
ok('الخطأ مش خطأ سيرفر عام', !!err && Number(err.status) < 500, err && err.status);
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
