'use strict';
// ============================================================================
// test/BOL-PRINT-FIELDS.test.js — البند: BOL-PRINT-FIELDS
//   فحص برود على DZL-2026-000163: ولا سطر للحاويات ولا الجمارك ولا بلد المنشأ ولا الوقفات
//   في المستند، مع إن الحقول موجودة في الداتا.
//   السبب: البوالص اللي خزّنت الحقول على جذر cargo (container_no / customs_port / country /
//   stops كنص JSON) مكانتش بتتقري — الكود كان بيقرا container و intl و Array بس.
//   المطلوب: تظهر لما يكون فيها قيمة، ومتطبعش خانة فاضية.
//   node test/BOL-PRINT-FIELDS.test.js
// ============================================================================
const N = require('./_named')('BOL-PRINT-FIELDS');
const D = N.boot();
const B = N.req('bol');

const issue = (op, cargo) => {
  const bol = B.issue({ opCode: op, snapshot: { route: { from_place: 'القاهرة', to_place: 'الإسكندرية' }, cargo, money: { client_total: 1000 } }, isTest: true }, 'm');
  return B.printHtml(B.get(bol.id), 'client', { gate: false }) || '';
};

// ── الشكل الجديد (nested) ────────────────────────────────────────────────
const nested = issue('OP-PF-1', {
  desc: 'حديد', container: { no: 'MSKU1234567', type: '40 قدم', weight: 28000 },
  intl: { country: 'تركيا', customs_port: 'الإسكندرية', bearer: 'العميل' },
  stops: [{ type: 'load', place: 'مصنع العاشر', date: '2026-12-30' }, { type: 'unload', place: 'مخزن الإسكندرية', date: '2026-12-31' }],
});
N.ok(nested.includes('MSKU1234567'), '١) الشكل الجديد: رقم الحاوية ظاهر');
N.ok(nested.includes('40 قدم'), '٢) الشكل الجديد: نوع الحاوية ظاهر');
N.ok(/28[,.]?000/.test(nested), '٣) الشكل الجديد: وزن الحاوية ظاهر');
N.ok(nested.includes('تركيا'), '٤) الشكل الجديد: بلد المنشأ ظاهر');
N.ok(nested.includes('الإسكندرية'), '٥) الشكل الجديد: المنفذ الجمركي ظاهر');
N.ok(nested.includes('مصنع العاشر') && nested.includes('مخزن الإسكندرية'), '٦) الشكل الجديد: الوقفات ظاهرة');
N.ok(nested.includes('نقاط الرحلة'), '٧) الشكل الجديد: قسم نقاط الرحلة موجود');

// ── الشكل القديم (على جذر cargo + stops نص JSON) — ده اللي كان بيطلع فاضي ──
const flat = issue('OP-PF-2', {
  desc: 'حديد', container_no: 'TGHU7654321', container_type: '20 قدم', container_weight: 18000,
  country: 'السعودية', customs_port: 'ضباء', customs_bearer: 'المورد',
  stops: JSON.stringify([{ type: 'load', place: 'ميناء ضباء', date: '2026-12-30' }]),
});
N.ok(flat.includes('TGHU7654321'), '٨) الشكل القديم: رقم الحاوية ظاهر (كان فاضل)');
N.ok(flat.includes('20 قدم'), '٩) الشكل القديم: نوع الحاوية ظاهر');
N.ok(/18[,.]?000/.test(flat), '١٠) الشكل القديم: وزن الحاوية ظاهر');
N.ok(flat.includes('السعودية'), '١١) الشكل القديم: بلد المنشأ ظاهر');
N.ok(flat.includes('ضباء'), '١٢) الشكل القديم: المنفذ الجمركي ظاهر');
N.ok(flat.includes('ميناء ضباء'), '١٣) الشكل القديم: الوقفات (نص JSON) ظاهرة');
N.ok(flat.includes('نقاط الرحلة'), '١٤) الشكل القديم: قسم نقاط الرحلة اتعمل');

// ── مفيش خانة فاضية: من غير داتا مفيش سطور ولا أقسام ────────────────────
const empty = issue('OP-PF-3', { desc: 'رمل', tons: 10 });
N.ok(!empty.includes('رقم الحاوية') && !empty.includes('نوع الحاوية') && !empty.includes('وزن الحاوية'), '١٥) من غير حاوية: مفيش سطور حاوية خالصة');
N.ok(!empty.includes('بلد المنشأ') && !empty.includes('المنفذ الجمركي') && !empty.includes('التخليص'), '١٦) من غير جمارك: مفيش سطور جمارك');
N.ok(!empty.includes('نقاط الرحلة'), '١٧) من غير وقفات: مفيش قسم نقاط رحلة فاضي');

// ── قراءة آمنة: stops مش JSON صحيح مايكسرش الطباعة ─────────────────────
const broken = issue('OP-PF-4', { desc: 'رمل', stops: 'نص مش JSON' });
N.ok(broken.length > 5000 && !broken.includes('نقاط الرحلة'), '١٨) stops تالف مايكسرش الطباعة');
// ── أمر محمد (٢٩ ديسمبر ٢٠٢٦): كمان التصاريح وهاتف السائق وبيانات الوسيط الضريبية ──
// التصاريح وهاتف السائق والوسيط كانوا في الداتا ومش بيوصلوا للمستند.
const full = B.issue({ opCode: 'OP-PF-5', snapshot: {
  route: { from_place: 'القاهرة', to_place: 'أسيوط' },
  cargo: { desc: 'حديد', tons: 20, permits: { company: 'PRM-778', contractor: 'PRM-C-99' } },
  truck: { plate: 'ABC-1', driver: { name: 'سيد', license_no: 'LIC-9', phone: '0100111222' } },
  parties: { receiver: { name: 'مخزن', phone: '0100' }, broker: { name: 'ديزل', tax_no: 'TAX-555', commercial_reg: 'CR-777' } },
  money: { client_total: 1000 },
}, isTest: true }, 'm');
const h5 = B.printHtml(B.get(full.id), 'client', { gate: false }) || '';
N.ok(h5.includes('تصريح الشركة') && h5.includes('PRM-778'), '١٩) تصريح الشركة بيتطبع');
N.ok(h5.includes('تصريح المقاول') && h5.includes('PRM-C-99'), '٢٠) تصريح المقاول بيتطبع');
// ١ يناير ٢٠٢٧: قرار محمد ٢٨ ديسمبر (bol.js:1129) — «هاتف السائق ما بين أطراف مقدّمي الخدمة بس،
// مش بتتطبع على البوليصة». فالمطلوب الصح: الهاتف يظهر على نسخة الجهة المشغّلة، وميظهرش على نسخة العميل.
const h5c = B.printHtml(B.get(full.id), 'carrier', { gate: false }) || '';
N.ok(h5c.includes('0100111222'), '٢١) هاتف السائق بيتطبع على نسخة الجهة المشغّلة');
N.ok(!h5.includes('0100111222'), '٢١ب) ومش بيتطبع على نسخة العميل (قرار محمد ٢٨ ديسمبر — bol.js:1129)');
N.ok(h5.includes('TAX-555'), '٢٢) الرقم الضريبي للوسيط بيتطبع');
N.ok(h5.includes('CR-777'), '٢٣) السجل التجاري للوسيط بيتطبع');
N.ok(!empty.includes('تصريح الشركة') && !empty.includes('تصريح المقاول'), '٢٤) من غير تصاريح: مفيش سطور تصاريح');

N.done();
