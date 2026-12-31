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

// ---------- ٤) قرار محمد (١٧ ديسمبر): السبعة هما القايمة، والستة اتشالوا خلاص ----------
// ٣١ ديسمبر: الفحص القديم كان بيلزم ١٦ نوع والستة لسه موجودين للمالك. محمد قرر السبعة
// (جامبو · مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد) وشال الفرداني والديل من التسعير،
// والقلاب والحاويات من الصفحة. الحارس فضل زي ما هو: بيمنع الستة لو حد بعتهم من الـAPI مباشرة.
const SEVEN = ['جامبو', 'مبردة', 'ستائر', 'جوانب', 'مسطح', 'كونتر صب', 'لوبيد'];
const MT = M.DEFAULT_LISTS.truck_types;
ok(MT.length === 7 && SEVEN.every((t) => MT.includes(t)), 'meta.js truck_types = السبعة المعتمدة (قرار محمد ١٧ ديسمبر)', MT);
ok(!MT.some((t) => G.HIDDEN.some((w) => String(t).includes(w))), 'الستة الممنوعة مش في القايمة', MT);

// ---------- ٥) التوصيل في المسارات ----------
const P = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
const Q = fs.readFileSync(path.join(ROOT, 'reqquote.js'), 'utf8');
const CALL = "require('./clienttrucktypes').assertClientTruckType";
const cnt = (s) => (s.split(CALL).length - 1);
ok(cnt(P) >= 2, 'portal.js بينادي الحارس على الإنشاء والتعديل (وأي مسار عميل تاني)', cnt(P));
ok(cnt(Q) === 1, 'reqquote.js بينادي الحارس مرة (طلب عرض جديد)', cnt(Q));

const iReq = P.indexOf("if (!String(b.truck_type || '').trim()) throw bad('اختار نوع النقل");
const iCreateCall = P.indexOf(CALL, iReq);   // ٣١ ديسمبر: بقى فيه نداء أسبق (مسار تاني) — المهم النداء اللي بعد التحقق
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
// ٣١ ديسمبر: server.js بقى بيستخدم clientTruckTypes لتنقية القايمة اللي بتوصل للعميل (مش للمنع).
// المهم: التشغيل الداخلي (المالك/الموظفين) مبيتمنعش — مفيش assertClientTruckType في السيرفر.
ok(!srv.includes('assertClientTruckType'), 'server.js مبيمنعش الأنواع في التشغيل الداخلي — الحارس على بوابة العميل بس');
ok(/u\.role === PT\.ROLE[\s\S]{0,400}clientTruckTypes/.test(srv), 'server.js بيستخدم clientTruckTypes لتنقية قايمة العميل بس');


// ---------- ٧) تنقية المصدر: القايمة اللي السيرفر بيبعتها للعميل ----------
ok(typeof G.clientTruckTypes === 'function', 'clientTruckTypes() موجودة (تنقية المصدر)');
const L = M.DEFAULT_LISTS.truck_types;
const CLI = typeof G.clientTruckTypes === 'function' ? G.clientTruckTypes(L) : L;
ok(CLI.length === 7 && SEVEN.every((t) => CLI.includes(t)), 'قايمة العميل = السبعة المعتمدة', CLI);
ok(!CLI.some((t) => G.HIDDEN.some((w) => String(t).includes(w))), 'مفيش ولا نوع ممنوع في قايمة العميل', CLI);
ok(typeof G.clientTruckSpecs === 'function', 'clientTruckSpecs() موجودة');
const SP = typeof G.clientTruckSpecs === 'function' ? G.clientTruckSpecs({ 'تريلا صهريج': { axles: 3 }, 'جامبو': { axles: 2 }, 'فرداني': {} }) : {};
ok(Object.keys(SP).length === 1 && !!SP['جامبو'], 'جدول المواصفات للعميل مفيهوش أسماء ممنوعة', Object.keys(SP));

const iCTT = P.indexOf("const _clientTT = _CTT.clientTruckTypes(");
ok(iCTT > -1, 'portal.js بيحسب _clientTT من clientTruckTypes');
const iClientLists = P.indexOf("if (kind === 'client') out.lists = { truck_types_i18n: truckTypesI18n(_clientTT)");
ok(iClientLists > -1 && iClientLists > iCTT, 'سطر lists بتاع العميل بيستخدم القايمة المنقّاة');
ok(/truck_type_specs: _CTT\.clientTruckSpecs\(M\.truckSpecs\(S\.lists\)\)/.test(P), 'جدول المواصفات اللي للعميل منقّى برضه');
const iSupplier = P.indexOf("if ((kind === 'supplier' || kind === 'owner') && perms.fleet) out.lists = { truck_types_i18n: truckTypesI18n(S.lists.truck_types)");
ok(iSupplier > -1 && P.slice(iSupplier, iSupplier + 400).indexOf('_clientTT') === -1, 'المالك/المورد لسه بياخدوا القايمة الكاملة (١٦)');
// محاكاة الحمولة اللي بتوصل للعميل: مفيش اسم ممنوع في أي جزء من lists
{
  const payload = JSON.stringify({ truck_types: CLI, truck_types_i18n: CLI.map((t) => ({ ar: t, en: t })), truck_type_specs: SP });
  const leaks = G.HIDDEN.filter((w) => payload.includes(w));
  ok(leaks.length === 0, 'حمولة العميل (types + i18n + specs) مفيهاش ولا اسم ممنوع', leaks);
}

// ---------- ٨) reqchange.js — مسار طلب التعديل ----------
const RC = fs.readFileSync(path.join(ROOT, 'reqchange.js'), 'utf8');
ok(cnt(RC) === 1, 'reqchange.js بينادي الحارس مرة', cnt(RC));
const iRCCall = RC.indexOf(CALL);
const iRCInsert = RC.indexOf('INSERT INTO request_changes', iRCCall);
ok(iRCCall > -1 && iRCInsert > iRCCall, 'طلب التعديل: الحارس قبل الإدخال');
ok(/if \(changes\.truck_type != null\) require\('\.\/clienttrucktypes'\)/.test(RC), 'الحارس بيتفعّل بس لو truck_type جاي في التعديل');

// ---------- ٩) bulkorders.js — الاستيراد ----------
const BO = fs.readFileSync(path.join(ROOT, 'bulkorders.js'), 'utf8');
ok(/function validateRow\(row, ctx, i, allowHidden\)/.test(BO), 'validateRow بتاخد allowHidden');
ok(/function validateAll\(rows, allowHidden\)/.test(BO), 'validateAll بتاخد allowHidden');
ok(/hiddenIn\(out\.truck_type\)/.test(BO), 'الاستيراد بيفحص نوع الشاحنة');
ok(/allowHidden !== true/.test(BO), 'الفحص بيتخطى بس بـallowHidden: true صريح');
ok((BO.split('validateAll(parsed.rows, b && b.allowHidden === true)').length - 1) === 2, 'preview و commit بيمرّروا الفلاج (٢ مواضع)');
ok(/allowHidden: true/.test(BO), 'رسالة الخطأ بتقول للداخلي يبعت allowHidden: true');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
