'use strict';
// ============================================================================
// test/barrier-TARIFF-RANGE-NOT-PERSISTED.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند بيقول: «النطاق الاسترشادي (أدنى −١٥٪ وأعلى +١٥٪) مش بيتخزن على الخطة المحفوظة».
//   الفحص سلوكي على الوحدة الحقيقية: بنعمل خطة على مسار تعريفة مرادكو، وبعدين **بنقرا الصف
//   من قاعدة البيانات** (مش من رد الدالة) ونتأكد إن الاسترشادي اتخزن ومحسوب صح.
//   node test/barrier-TARIFF-RANGE-NOT-PERSISTED.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('tariff-range');
const T = H.harness('TARIFF-RANGE-NOT-PERSISTED');
const D = B.D;
const TP = require('../transportplans');
const RE = TP.get();
const RT = require('../reftariff');

RE.ensure();
B.ins('parties', { code: 'CD-TR', name: 'عميل تعريفة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' });

const DEST = RT.ROWS[0].name;   // مسطرد
const mkPlan = (from, to, tt, tons) => RE.create('CD-TR', { name: 'خطة', from_place: from, to_place: to, cargo: 'بضاعة', tons, truck_type: tt, trucks_count: 1 }, 'tester');
const rowOf = (id) => D.db.prepare('SELECT est_price, indicative_min, indicative_max FROM transport_plans WHERE id=?').get(id);

// (١) مسار تعريفة: النطاق بيتخزن على الصف نفسه
{
  const v = mkPlan('الصالحية الجديدة', DEST, 'فرش', 30);
  const row = rowOf(v.id);
  T.ok(row && row.est_price > 0, '١ · الخطة اتسعّرت من التعريفة', row);
  T.ok(row.indicative_min != null && row.indicative_max != null, '١ · النطاق الاسترشادي **متخزن** على الصف (مش بس في الرد)', row);
  T.ok(row.indicative_min < row.est_price && row.est_price < row.indicative_max, '١ · الأدنى < السعر < الأعلى', row);
  const spread = Math.round(row.est_price * 0.15);
  T.ok(Math.abs((row.est_price - row.indicative_min) - spread) <= 1, '١ · الأدنى = السعر − ١٥٪', { diff: row.est_price - row.indicative_min, spread });
  T.ok(Math.abs((row.indicative_max - row.est_price) - spread) <= 1, '١ · الأعلى = السعر + ١٥٪', { diff: row.indicative_max - row.est_price, spread });
  // والقراءة بترجعهم كمان
  const back = RE.get('CD-TR', v.id);
  T.ok(back && back.indicative_min === row.indicative_min && back.indicative_max === row.indicative_max, '١ · وقراءة الخطة بترجّع نفس النطاق', { v: back && back.indicative_min });
}

// (٢) التعديل: النطاق بيتحدّث مع السعر الجديد (مش بيفضل قديم)
{
  const v = mkPlan('الصالحية الجديدة', DEST, 'فرش', 30);
  const before = rowOf(v.id);
  RE.update('CD-TR', v.id, { tons: 30, from_place: 'الصالحية الجديدة', to_place: DEST, truck_type: 'فرش', cargo: 'بضاعة' }, 'tester');
  const after = rowOf(v.id);
  T.ok(after.indicative_min != null && after.indicative_max != null, '٢ · بعد التعديل النطاق لسه متخزن', after);
  T.ok(after.indicative_min === before.indicative_min && after.indicative_max === before.indicative_max, '٢ · ونفس القيم لنفس المدخلات (ثابت)', { before, after });
}

// (٣) مسار مش تعريفة: الحفظ مايقعش، والنطاق بيبقى فاضي (مش صفر كدب)
{
  let v = null, err = null;
  try { v = mkPlan('القاهرة', 'أسيوط', 'تريلا', 20); } catch (e) { err = e; }
  T.ok(!err, '٣ · خطة على مسار عادي بتتحفظ من غير ما تقع', err && err.message);
  if (v) {
    const row = rowOf(v.id);
    T.ok(row && (row.indicative_min == null && row.indicative_max == null), '٣ · ومسار مش تعريفة: النطاق فاضي (null) مش صفر', row);
  }
}
T.done();
