'use strict';
// ============================================================================
// TEST-LIST-HIDDEN — تثبيت السلوك: صفوف التيست مخفية على برود بالتصميم
// ----------------------------------------------------------------------------
// الحكم (٢ يناير ٢٠٢٧): الفلتر **مقصود**. `db.js:_forceFilterAllowed` بيثبّت قرار محمد
//   ٢٦ ديسمبر (268521746): فلتر التيست شغال على برود افتراضيًا، والإطفاء بمفتاح
//   FORCE_TEST_FILTER=0 بس. والمسار الوحيد لعرض صفوف التيست هو ?show_test=1 من جلسة admin
//   (scope.js:testAllowed) أو D.withTest() من الكود — مش علم is_test على الحساب.
// التيست بيثبت التلاتة: جلسة عادية مابتشوفش · admin + show_test=1 بيشوف · غير الأدمن مش بيشوف
//   حتى بالعلم. وأي محاولة تخفيف الفلتر بتكسر التيست ده.
//
// node test/TEST-LIST-HIDDEN.test.js
// ============================================================================
const H = require('./_evharness').boot('testlist');
const D = H.D;
const now = D.now();
for (const [t, c, ty] of [['users', 'it_officer', 'TEXT'], ['tasks', 'verified_at', 'TEXT'], ['tasks', 'verified_by', 'TEXT']]) {
  try { D.db.exec('ALTER TABLE ' + t + ' ADD COLUMN ' + c + ' ' + ty); } catch (e) { /* موجود */ }
}

let PASS = 0; const FAILS = [];
const ok = (cond, label, x) => {
  if (cond) { PASS++; console.log('✓ ' + label); }
  else { FAILS.push(label + ' :: ' + JSON.stringify(x === undefined ? null : x)); console.log('✗ ' + label + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); }
};

H.ins('parties', { code: 'CD-REAL-1', name: 'عميل حقيقي', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'شركة', is_test: 0, created_at: now });
H.ins('parties', { code: 'CD-TEST-1', name: 'عميل تيست', type: 'عميل', status: 'نشط', approval: 'معتمد', client_class: 'شركة', is_test: 1, created_at: now });
H.ins('offers', { code: 'ORD-2027-900001', client: 'CD-REAL-1', status: 'جديد', is_test: 0, created_at: now, cargo: 'بضائع' });
H.ins('offers', { code: 'ORD-2027-900002', client: 'CD-TEST-1', status: 'جديد', is_test: 1, created_at: now, cargo: 'بضائع' });
try { D.bump(); } catch (e) {}

const ADMIN = H.sess(H.user('tl_admin', 'admin', { is_test: 0 }));
const SALES = H.sess(H.user('tl_sales', 'accountant', { is_test: 0 }));   // محاسب: بيشوف الأطراف العادية

const codes = (r) => {
  const j = r.json || {};
  const arr = j.parties || j.rows || j.items || j.data || (Array.isArray(j) ? j : []);
  return (Array.isArray(arr) ? arr : []).map((x) => String((x && (x.code || x.id)) || ''));
};

(async () => {
  console.log('\n=== ٠) البيئة: فلتر التيست شغال (مش بيئة تيست) ===');
  ok(D.isTestEnv() === false, 'isTestEnv = false ⇒ الفلتر مفعّل (ده شرط كل اللي تحت)', D.isTestEnv());

  console.log('\n=== ١) جلسة عادية: صفوف التيست مخفية من القايمة ===');
  const pA = await H.call('GET', '/api/parties?show_test=0', { cookie: ADMIN });   // العلم مقفول صراحةً: ده الوضع الافتراضي للمستخدم
  const cA = codes(pA);
  ok(cA.indexOf('CD-REAL-1') >= 0, 'بتشوف الصف الحقيقي', cA.slice(0, 6));
  ok(cA.indexOf('CD-TEST-1') < 0, 'مابتشوفش صف التيست', cA.slice(0, 6));

  console.log('\n=== ٢) admin + ?show_test=1: بيشوف صفوف التيست ===');
  const pB = await H.call('GET', '/api/parties?show_test=1', { cookie: ADMIN });
  const cB = codes(pB);
  ok(cB.indexOf('CD-TEST-1') >= 0, 'الأدمن بالعلم بيشوف صف التيست', cB.slice(0, 6));
  ok(cB.indexOf('CD-REAL-1') >= 0, 'وبيشوف الحقيقي كمان', cB.slice(0, 6));

  console.log('\n=== ٣) غير الأدمن بالعلم: لسه مابيشوفش (العلم مش كفاية لوحده) ===');
  const pC = await H.call('GET', '/api/parties?show_test=1', { cookie: SALES });
  const cC = codes(pC);
  ok(cC.indexOf('CD-TEST-1') < 0, 'جلسة مبيعات + show_test=1 مابتشوفش صف التيست', cC.slice(0, 6));

  console.log('\n=== ٤) نفس القاعدة على الطلبات (offers) ===');
  const oA = await H.call('GET', '/api/offers?show_test=0', { cookie: ADMIN });
  const _arr = (j) => Array.isArray(j) ? j : ((j && (j.offers || j.rows || j.data)) || []);
  const oA_c = _arr(oA.json).map((x) => String((x && x.code) || ''));
  ok(oA_c.indexOf('ORD-2027-900002') < 0, 'الطلبات: صف التيست مخفي للجلسة العادية', oA_c.slice(0, 6));
  const oB = await H.call('GET', '/api/offers?show_test=1', { cookie: ADMIN });
  const oB_c = _arr(oB.json).map((x) => String((x && x.code) || ''));
  ok(oB_c.indexOf('ORD-2027-900002') >= 0, 'الطلبات: الأدمن بالعلم بيشوف صف التيست', oB_c.slice(0, 6));

  console.log('\nالنتيجة: نجح ' + PASS + ' · فشل ' + FAILS.length);
  if (FAILS.length) { console.log(FAILS.join('\n')); process.exitCode = 1; }
  H.done({ pass: PASS, fail: FAILS.length });
})();
