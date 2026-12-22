'use strict';
// ============================================================================
// test/CLIENT-TRUCK-TYPES-SERVER-GUARD.test.js — CLIENT-TRUCK-TYPES-SERVER-GUARD
//   قرار محمد (رسالة 217223490): ٦ أنواع شاحنة ممنوعة على العميل في طلب جديد.
//   الواجهة بتخفيها، والسيرفر بيرفضها برسالة 400 واضحة (مش 500) — على الإنشاء والتعديل بس،
//   مش على قراءة أو تصدير رحلة موجودة.
//   السلوك هنا حقيقي (بنادي الموديول). التوصيل في المسارات بيتأكد منه بالكود + الترتيب.
//   node test/CLIENT-TRUCK-TYPES-SERVER-GUARD.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');
let G; try { G = require('../clienttrucktypes'); } catch (e) { G = { HIDDEN: [], hiddenIn: () => null, assertClientTruckType: () => true }; }   // على الأساس الموديول مش موجود — التست يفشل بفحوصاته مش بكراش
const M = require('../meta');

// نفس bad بتاعة البوابة (portal.js:951) — 400 مش 500
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const attempt = (v) => { try { G.assertClientTruckType(v, bad); return null; } catch (e) { return e; } };

// ---------- ١) الموديول ----------
ok(Array.isArray(G.HIDDEN) && G.HIDDEN.length === 6, 'الحارس بيعرف ٦ أنواع', G.HIDDEN);
ok(/const bad = \(m\) => Object\.assign\(new Error\(m\), \{ status: 400 \}\)/.test(fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8')), 'bad في البوابة بترمي 400 (فالرسالة تروح للعميل مش 500)');
for (const w of ['صهريج', 'قلاب', 'سيارات', 'حاويات', 'فرداني', 'رأس']) ok(G.HIDDEN.includes(w), 'الحارس بيغطي «' + w + '»');

// ---------- ٢) الستة بيترفضوا برسالة 400 ----------
const REAL = ['تريلا صهريج', 'تريلا قلاب', 'تريلا حاويات', 'تريلا سيارات (ناقلة)', 'فرداني', 'رأس'];
for (const v of REAL) {
  const e = attempt(v);
  ok(!!e, '«' + v + '» مرفوض');
  ok(!!e && e.status === 400, '«' + v + '» بيرجع 400 مش 500', e && e.status);
  ok(!!e && e.message.includes(v), 'رسالة الرفض فيها النوع نفسه اللي اتبعت', e && e.message.slice(0, 60));
}
const e1 = attempt('محلي › صهريج');
ok(!!e1 && e1.message.includes('مش متاح في طلب جديد'), 'الرسالة بتقول إن النوع مش متاح في طلب جديد');
ok(!!e1 && /ترلة|جامبو/.test(e1.message), 'الرسالة بتقول المتاح إيه');
ok(!!e1 && !/Error|undefined|null|\[object/.test(e1.message), 'الرسالة نضيفة — مفيهاش Error/undefined', e1 && e1.message);

// ---------- ٣) المسموح بيعدي ----------
const ALLOWED = ['محلي › ترلة', 'محلي › جامبو', 'محلي › أخرى', 'محلي › موانئ', 'محلي › نقل مبرد', 'محلي › نقل مجمد',
  'دولي › جامبو', 'دولي › شاحنات', 'دولي › أخرى',
  'تريلا ستارة', 'تريلا جوانب (صندوق)', 'تريلا فرش (سطحة)', 'تريلا مبردة', 'تريلا لوبد (معدات ثقيلة)',
  'نقل ربع', 'جامبو', 'ديل', 'ونش / رافعة', 'أخرى', '', null, undefined];
for (const v of ALLOWED) ok(attempt(v) === null, '«' + String(v) + '» بيعدي');

// ---------- ٤) meta.js متلمسش: المالك لسه بيسجّل الستة ----------
const MT = M.DEFAULT_LISTS.truck_types;
ok(MT.length === 16, 'meta.js truck_types لسه ١٦', MT.length);
ok(MT.includes('تريلا صهريج') && MT.includes('فرداني') && MT.includes('رأس'), 'الستة لسه في قايمة المالك في meta.js');

// ---------- ٥) التوصيل في المسارات ----------
const P = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const Q = fs.readFileSync(path.join(ROOT, 'reqquote.js'), 'utf8');
const CALL = "require('./clienttrucktypes').assertClientTruckType";
const cnt = (s) => (s.split(CALL).length - 1);
ok(cnt(P) === 2, 'portal.js بينادي الحارس مرتين (إنشاء + تعديل)', cnt(P));
ok(cnt(Q) === 1, 'reqquote.js بينادي الحارس مرة (طلب عرض جديد)', cnt(Q));

const iReq = P.indexOf("if (!String(b.truck_type || '').trim()) throw bad('اختار نوع النقل");
const iCreateCall = P.indexOf(CALL);
const iInsert = P.indexOf("ctx.prepare('offers'", iReq);
ok(iReq > -1 && iCreateCall > iReq, 'الإنشاء: الحارس بعد التحقق من وجود نوع النقل');
ok(iCreateCall > -1 && iInsert > iCreateCall, 'الإنشاء: الحارس قبل أي كتابة على الطلب');
const iEditCall = P.indexOf(CALL, iCreateCall + 1);
const iEditPrepare = P.indexOf("ctx.prepare('offers'", iEditCall);
ok(iEditCall > -1 && iEditPrepare > iEditCall, 'التعديل: الحارس قبل تحضير التعديل');
ok(/if \(patch\.truck_type != null\) require\('\.\/clienttrucktypes'\)/.test(P), 'التعديل بيفحص truck_type لو جاي في التعديل بس');
const iQuoteCall = Q.indexOf(CALL);
const iQuoteInsert = Q.indexOf('INSERT INTO client_contracts', iQuoteCall);
ok(iQuoteCall > -1 && iQuoteInsert > iQuoteCall, 'طلب العرض: الحارس قبل الإدخال في client_contracts');

// ---------- ٦) الحارس مش على القراءة/التصدير ----------
const readHits = P.split('\n').filter((l) => l.includes(CALL) && /method === 'GET'|export|csv|xlsx|listOf|view\(/.test(l));
ok(readHits.length === 0, 'مفيش نداء للحارس على مسار قراءة أو تصدير', readHits);
const srv = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
ok(!srv.includes('clienttrucktypes'), 'server.js (التشغيل الداخلي) متلمسش — الحارس على بوابة العميل بس');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
