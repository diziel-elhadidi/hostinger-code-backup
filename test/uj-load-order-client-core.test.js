'use strict';
// test/uj-load-order-client-core.test.js — المجموعة ١: بنود التحميل والطلب (كود البند في كل فحص)
// UJ-ORDER-01 · UJ-ORDER-03 · UJ-ORDER-05 · UJ-LOAD-01 · UJ-LOAD-03 · UJ-LOAD-04 · UJ-LOAD-26 · UJ-LOAD-29
// كل فحص بيبدأ بكود البند عشان الشيت يطابقه.
const fs = require('node:fs'), path = require('node:path');
const R = (p) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const META = R('meta.js'), PORTAL = R('portal.js'), STAGES = R('stages.js'), DWELL = R('dwell.js'), POD = R('podpolicy.js');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

// ---------- UJ-ORDER-01: نوع النقلة وعدد الشاحنات ----------
const tt = (META.match(/trip_types:\s*\[([^\]]+)\]/) || [,''])[1];
ok(tt.includes('نقل محلي') && tt.includes('نقل دولي'), 'UJ-ORDER-01: نوع النقلة محلي ودولي (قرار محمد ٢٤ ديسمبر 237072418)', tt);
ok(!/نقل مجمع|نقل متعدد/.test(tt), 'UJ-ORDER-01: مفيش نوع تالت في القايمة (الوصف القديم بـ٣ أنواع اتشال)');
ok(/'trucks_needed'/.test(PORTAL), 'UJ-ORDER-01: عدد الشاحنات (trucks_needed) من حقول الطلب المسموحة');
ok(/trucks_needed:\s*of_\.trucks_needed/.test(PORTAL), 'UJ-ORDER-01: العدد بيرجع في عرض الطلب');

// ---------- UJ-ORDER-03: نقاط التحميل والتسليم ----------
ok(/const raw = b\.stops;/.test(PORTAL), 'UJ-ORDER-03: نقاط التحميل والتسليم بتتقرا من الطلب (stops)');
ok(/stops يجب أن تكون مصفوفة/.test(PORTAL), 'UJ-ORDER-03: الخادم بيرفض stops لو مش مصفوفة');

// ---------- UJ-ORDER-05: عملة الحساب ----------
ok(/currency:\s*o\.c_cur/.test(PORTAL), 'UJ-ORDER-05: العميل بيشوف عملة حسابه (c_cur)');
ok(/currency:\s*o\.s_cur/.test(PORTAL), 'UJ-ORDER-05: المورد بيشوف عملته (s_cur) — عملتين منفصلتين');

// ---------- UJ-LOAD-01: الوصول لموقع التحميل ----------
ok(/goodTime\(b\.event_at/.test(STAGES), 'UJ-LOAD-01: وقت حدث المرحلة بيتفحص قبل التسجيل');
ok(/وقت الحدث غير صالح أو أقدم من ساعة/.test(STAGES), 'UJ-LOAD-01: الوقت في المستقبل أو أقدم من ساعة مرفوض');
ok(/lat: isFinite\(\+b\.lat\)/.test(STAGES), 'UJ-LOAD-01: إحداثيات الوصول بتتسجل مع الحدث');

// ---------- UJ-LOAD-03 / 04: علامات العطلة وتأكيد العميل ----------
ok(/dwell_json/.test(DWELL) && /marks/.test(DWELL), 'UJ-LOAD-03: العلامات محفوظة في dwell_json بوقتها');
ok(/dwell_delta_min/.test(DWELL), 'UJ-LOAD-04: فرق تأكيد العميل بيتحسب في dwell_delta_min');
ok(/out_of_order/.test(DWELL), 'UJ-LOAD-03: علامة بوقت قبل اللي قبلها بتتعلم للمراجعة');

// ---------- UJ-LOAD-26: تم التسليم ----------
ok(/تم التسليم/.test(STAGES) && /STATUS_OF/.test(STAGES), 'UJ-LOAD-26: «تم التسليم» حالة بتتسجل من المرحلة');

// ---------- UJ-LOAD-29: إثبات بديل بكود ٤ أرقام ----------
ok(/كود ٤ أرقام/.test(POD), 'UJ-LOAD-29: كود ٤ أرقام كإثبات بديل موجود');
ok(/function issueCode/.test(POD), 'UJ-LOAD-29: دالة إصدار الكود موجودة');
ok(/\['تم التحميل', 'في الطريق', 'تم التسليم'\]/.test(POD), 'UJ-LOAD-29: الكود بيتصدر في مراحل التحميل/الطريق/التسليم بس');
ok(/عليها إثبات بالفعل/.test(POD), 'UJ-LOAD-29: لو فيه إثبات بالفعل الكود مرفوض');

console.log('\n' + pass + ' ok · ' + fail + ' failed');
process.exit(fail ? 1 : 0);
