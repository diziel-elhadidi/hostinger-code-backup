// UJ-FRESH-DB-DWELL-COLS — قاعدة طازجة: ترحيل الأعمدة لازم يشتغل بعد إنشاء الجداول (عيب ٢٨ ديسمبر)
// قبل الإصلاح: migrate() بيفحص hasTbl('operations') قبل ما الجدول يتولد ⇒ الأعمدة ما بتتضافش أبدًا
// وأول كتابة dwell_system على نقلة جديدة بترمي «no column named dwell_system».
const H = require('./_evharness').boot('fresh-dwell-cols');
const D = H.D;
const assert = require('assert');
const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name);
for (const c of ['dwell_system', 'dwell_fee_review', 'dwell_fee_approved_egp']) {
  assert.ok(cols.includes(c), 'العمود «' + c + '» موجود على قاعدة طازجة — الأعمدة: ' + cols.filter((x) => /dwell/.test(x)).join(','));
}
// الكتابة الفعلية بقت بتنجح من غير أي ALTER يدوي
H.ins('parties', { code: 'CL-FD', name: 'عميل', type: 'عميل مباشر', status: 'نشط' });
H.ins('offers', { code: 'OF-FD', client: 'CL-FD', client_name: 'عميل', status: 'تم الاتفاق', date: '2026-12-28', from_place: 'أ', to_place: 'ب', tons: 10, price: 1000, trucks_needed: 1, pay_terms: 'كاش', currency: 'جنيه' });
let err = null;
try { H.ins('operations', { code: 'OP-FD', offer: 'OF-FD', client: 'CL-FD', status: 'جاري التنفيذ', c_rate: 1000, qty: 1, c_cur: 'جنيه', dwell_system: 'dwell_fee' }); } catch (e) { err = e; }
assert.strictEqual(err, null, 'كتابة dwell_system على نقلة جديدة بتنجح — ' + (err && err.message));
const row = D.db.prepare('SELECT dwell_system FROM operations WHERE code=?').get('OP-FD');
assert.strictEqual(row.dwell_system, 'dwell_fee', 'القيمة اتكتبت فعلًا');
console.log('UJ-FRESH-DB-DWELL-COLS PASS ' + JSON.stringify({ cols: cols.filter((x) => /dwell/.test(x)) }));
H.done(null, { pass: 4 });   // 2026-12-31: الهارنس بيرفض صفر فحوص — ٣ أعمدة + كتابة dwell_system
