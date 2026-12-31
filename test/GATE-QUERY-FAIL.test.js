'use strict';
// GATE-QUERY-FAIL — بند: «فشل الاستعلام مش إجابة — [] معناها مش إعارف، ومش عارف = مقفول».
// الفحص: بنغلّف D.db.prepare بحيث يرمي SQLITE_ERROR بعد ما الجداول تكون اتعملت، وبنشوف
// بوابة خطة السداد (payplan.planFor) بترمي gatefail (مقفولة) ولا بترجّع [] وتعدّي.
const N = require('./_named')('GATE-QUERY-FAIL');
const H = require('./_evharness').boot('gateqfail');
const PP = require('../payplan');
(() => {
  // نداء أول عشان ensure() تعمل جداولها قبل الحقن
  try { PP.planFor('OP-GQ-WARM'); } catch (e) { /* مش مهم */ }
  const real = H.D.db;
  const orig = real.prepare.bind(real);
  let err = null, out = null;
  real.prepare = () => { const e = new Error('SQLITE_ERROR: database disk image is malformed (stub)'); throw e; };
  try { out = PP.planFor('OP-GQ-1'); } catch (e) { err = e; } finally { real.prepare = orig; }
  N.ok(!!err, 'فشل قراءة خطة السداد بيرمي — مش بيرجّع [] ويتعامل كأن مفيش مستحقات', err ? String(err.message).slice(0, 150) : JSON.stringify(out));
  N.ok(!!err && Number(err.status) >= 400, 'الخطأ مقفول بكود حالة واضح (٤xx/٥xx)', err ? String(err.status) + ' ' + String(err.code || '') : '-');
  N.done();
})();
