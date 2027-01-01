'use strict';
// ============================================================================
// test/REVIEW-SHOWS-ALL-REQUIRED.test.js — ١ يناير ٢٠٢٧
//   عيب INTERNATIONAL-FIELDS-NOT-IN-REVIEW: طلب دولي اتحفظ (ORD-2027-000083 · السعودية ·
//   منفذ حالة عمار) والمراجعة (خطوة ٦) مكانتش بتعرض الدولة ولا المنفذ ولا مين يتحمل التخليص —
//   العميل بيوافق على طلب دولي من غير ما يشوفهم.
//   الحارس: عدد الحقول الإجبارية على السيرفر = عدد الحقول اللي المراجعة بتعرضها. لو حقل إجباري
//   اتضاف على السيرفر ومالقاش سطر في المراجعة، التيست يحمر.
//   الكود الحقيقي بيتنفّذ: reviewNodes بتتاخد من public/app.js وتشتغل في vm (test/_reviewharness).
//   التشغيل: node test/REVIEW-SHOWS-ALL-REQUIRED.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_reviewharness');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x) : ''))); };

// ---------------------------------------------------------------------------
// ١) الحقول الإجبارية على السيرفر — من مسار الإنشاء في portal.js
//    (كل سطر تحته throw bad في portal.js بيمنع الطلب من غيره)
// ---------------------------------------------------------------------------
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
const cStart = PORTAL.indexOf("if (p[1] === 'requests' && !p[2] && REQ_ACCT(x)) {");
const cEnd = PORTAL.indexOf("if (p[1] === 'requests' && p[2] && p[3] === 'agreement-code'", cStart);
const create = cStart > 0 && cEnd > cStart ? PORTAL.slice(cStart, cEnd) : '';
t('١) مسار إنشاء الطلب في portal.js اتقرأ', create.length > 2000, create.length);

const REQUIRED = [
  { field: 'from_place', label: 'من', why: 'مكان التحميل' },
  { field: 'to_place', label: 'إلى', why: 'مكان التسليم' },
  { field: 'tons', label: 'الوزن', why: 'الحمولة بالطن' },
  { field: 'truck_type', label: 'نوع الطلب', why: 'نوع النقل' },
  { field: 'country', label: 'الدولة', why: 'النقل الدولي' },
  { field: 'customs_port', label: 'المنفذ الجمركي', why: 'النقل الدولي' },
  { field: 'from_lat', label: 'نقطة التحميل على الخريطة', why: 'نقطة التحميل' },
  { field: 'to_lat', label: 'نقطة التسليم على الخريطة', why: 'نقطة التسليم' },
  { field: 'cargo', label: 'البضاعة', why: 'نوع البضاعة' },
  { field: 'pickup_at', label: 'الميعاد', why: 'ميعاد التحميل' },
  { field: 'calc', label: 'وحدة الحساب', why: 'طريقة الحساب' },
  { field: 'ins_type', label: 'التأمين', why: 'التأمين إجباري' },
  { field: 'cargo_value', label: 'قيمة الشحنة', why: 'القيمة المعلنة' }
];

const stillValidated = REQUIRED.filter((r) => create.indexOf('b.' + r.field) < 0);
t('٢) كل حقل في القايمة لسه بيتحقق على السيرفر (portal.js)', stillValidated.length === 0, stillValidated.map((r) => r.field));

// ---------------------------------------------------------------------------
// ٢) المراجعة الحقيقية: طلب دولي كامل
// ---------------------------------------------------------------------------
const R = H.run({
  truck_type: 'تريلا', from_place: 'القاهرة', to_place: 'الرياض', truck_desc2: 'فرش',
  cargo: 'حديد', mode: 'حجز مسبق', pdate: '2027-01-05', ptime: '10:30',
  country: 'السعودية', customs_port: 'منفذ حالة عمار', customs_bearer: 'العميل',
  temp_req: '-18', unit: 'بالوزن (طن)', tons: '30', ins_type: 'مؤمن', cargo_value: '250000'
});
const labels = R.rows.map((r) => r[0]);
t('٣) المراجعة اترسمت (صفوف)', R.rows.length >= 12, R.rows.length);

const shown = REQUIRED.filter((r) => labels.some((l) => l === r.label || l.indexOf(r.label + ' (') === 0));
const missing = REQUIRED.filter((r) => shown.indexOf(r) < 0);
t('٤) كل حقل إجباري على السيرفر ظاهر في المراجعة', missing.length === 0, missing.map((r) => r.field + ' ⇒ ' + r.label));

// العدّ: الحقول الإجبارية اللي المراجعة بتغطيها = عدد الحقول الإجبارية (مفيش ناقص ولا زيادة في التغطية)
const covered = REQUIRED.filter((r) => shown.indexOf(r) >= 0).length;
t('٥) عدد الحقول الإجبارية = عدد اللي ظاهر في المراجعة', covered === REQUIRED.length, [covered, REQUIRED.length]);

// الحقل التالت اللي محمد سأل عنه (بيتحفظ ومش إجباري على السيرفر — بس المراجعة لازم تقوله)
t('٦) «يتحمل التخليص» ظاهر في المراجعة بقيمته', R.rows.some((r) => r[0] === 'يتحمل التخليص' && r[1] === 'العميل'), R.rows.filter((r) => r[0] === 'يتحمل التخليص'));

// ---------------------------------------------------------------------------
// ٣) الحقول الدولية بتتقري من الموديل مش من DOM خطوة مش مركّبة
//    (نفس سبب التأمين: الحقول في خطوة ٣ والمعالج بيركّب خطوة ٦ بس)
// ---------------------------------------------------------------------------
const SRC = H.src();
const i = SRC.indexOf('const reviewNodes = () => {'), j = SRC.indexOf('const syncDates = ', i);
const body = SRC.slice(i, j);
t('٧) الدولة والمنفذ والحامل بيتقروا بـmv (الموديل أولًا)', ['country', 'customs_port', 'customs_bearer'].every((k) => body.indexOf("mv('" + k + "'") > 0));
t('٨) مفيش قراءة domV للحقول الدولية في المراجعة', ['country', 'customs_port', 'customs_bearer'].every((k) => body.indexOf("domV('" + k + "'") < 0));

// ---------------------------------------------------------------------------
// ٤) الطلب المحلي: الحقول الدولية مش بتظهر فاضية (بتتخطى بقيمتها)
// ---------------------------------------------------------------------------
const L = H.run({ country: '', customs_port: '', customs_bearer: '', temp_req: '' });
const lLabels = L.rows.map((r) => r[0]);
t('٩) طلب محلي: مفيش سطر «الدولة» فاضي', lLabels.indexOf('الدولة') < 0 && lLabels.indexOf('المنفذ الجمركي') < 0, lLabels);
t('١٠) طلب محلي: باقي الإجباري ظاهر', ['من', 'إلى', 'البضاعة', 'وحدة الحساب', 'التأمين'].every((l) => lLabels.indexOf(l) >= 0), lLabels);

console.log('\nREVIEW-SHOWS-ALL-REQUIRED: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
