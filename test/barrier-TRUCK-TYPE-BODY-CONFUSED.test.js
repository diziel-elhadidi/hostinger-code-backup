'use strict';
// ============================================================================
// test/barrier-TRUCK-TYPE-BODY-CONFUSED.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب (برود بعد التصفير): ١٢ من ١٢ عربية مسجلين **نوع الجسم** في خانة «نوع العربية»
//   (ستائر · جوانب · مسطح · مبردة · جامبو)، وصفر مقطورات مسجلة.
//   قرار محمد: النوع = جامبو · تريلا · جرار، والجسم في حقل الجسم.
//   الفحص على راوت العربيات الحقيقي: جسم في خانة النوع ⇒ ٤٠٠ برسالة بتقول مكانه الصح،
//   ونوع معتمد + جسم في body_type ⇒ ٢٠٠ والاتنين متخزنين منفصلين.
//   node test/barrier-TRUCK-TYPE-BODY-CONFUSED.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('truck-type-body');
const T = H.harness('TRUCK-TYPE-BODY-CONFUSED');
// اسم جسم حقيقي من قايمة النظام (الاسم ممكن يختلف بين القواعد) — مش نص مثبّت
const BODY = (B.D.db.prepare('SELECT name_ar FROM trailer_types ORDER BY id LIMIT 1').get() || {}).name_ar || 'ستارة';
const TU = require('../truckunit');
const CK = 'sid=' + B.sess(B.user('tt_admin', 'admin'));

// قايمة الأجسام القياسية بتيجي من جدول trailer_types — في قاعدة التيست بنزرع نوعين عشان الفحص يبقى حقيقي
for (const t of [{ code: 'CURTAIN', name_ar: 'ستارة', name_en: 'Curtain', active: 1 }, { code: 'FLAT', name_ar: 'فرش (سطحة)', name_en: 'Flat', active: 1 }]) {
  const have = B.D.db.prepare('SELECT 1 FROM trailer_types WHERE code=?').get(t.code);
  if (!have) B.ins('trailer_types', t);
}

const post = (body) => B.call('POST', '/api/trucks', { cookie: CK, body });

(async () => {
  let row = {};
  // (١) جسم في خانة النوع ⇒ مرفوض برسالة مفيدة
  for (const body of ['ستائر', 'جوانب', 'مسطح', 'مبردة']) {
    const r = await post({ head_plate: 'ط ب ' + body, type: body });
    T.ok(r.status === 400, '١ · نوع «' + body + '» (جسم) ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 120));
    T.ok(/body_type|خانة الجسم|الجسم|ليست من القائمة/.test(String(r.body)), '١ · والرسالة بتقول إن القيمة مرفوضة (والقايمة بترشد لـbody_type)', String(r.body).slice(0, 160));
  }

  // (٢) النوع المعتمد + الجسم في حقله ⇒ مقبول ومتخزنين منفصلين
  {
    const r = await post({ head_plate: 'ط ب ٥٠٠١', type: 'تريلا', body_type: BODY, head_exp: '2028-12-31', insurance_exp: '2028-12-31' });
    T.ok(r.status === 200 || r.status === 201, '٢ · تريلا + جسم ستائر ⇒ مقبول', r.status + ' ' + String(r.body).slice(0, 140));
    const newCode = (r.json && (r.json.code || r.json.id)) || null;
    row = (newCode ? B.D.db.prepare('SELECT id, code, type, body_type FROM trucks WHERE code=?').get(String(newCode)) : null)
      || B.D.db.prepare("SELECT id, code, type, body_type FROM trucks ORDER BY id DESC LIMIT 1").get() || {};
    T.ok(String(row.type) === 'تريلا', '٢ · النوع اتخزن «تريلا»', row.type);
    T.ok(String(row.body_type || '') === BODY, '٢ · والجسم اتخزن في body_type زي ما هو', { got: row.body_type, want: BODY });
  }

  // (٣) الأنواع المعتمدة التلاتة بتعدي
  for (const ty of ['جامبو', 'جرار']) {
    const r = await post({ head_plate: 'ط ب ٦٠٠' + (ty === 'جامبو' ? '١' : '٢'), type: ty, body_type: 'فرش (سطحة)', head_exp: '2028-12-31', insurance_exp: '2028-12-31' });
    T.ok(r.status === 200 || r.status === 201, '٣ · نوع «' + ty + '» ⇒ مقبول', r.status + ' ' + String(r.body).slice(0, 120));
  }

  // (٤) تعديل نوع عربية موجودة لجسم ⇒ مرفوض
  {
    const id = row.id;
    const r = await B.call('PUT', '/api/trucks/' + encodeURIComponent(row.code), { cookie: CK, body: { type: 'جوانب' } });
    T.ok(r.status === 400, '٤ · تعديل النوع لجسم ⇒ ٤٠٠', r.status + ' ' + String(r.body).slice(0, 120));
    const row2 = B.D.db.prepare('SELECT type FROM trucks WHERE id=?').get(id);
    T.ok(String(row2.type) === 'تريلا', '٤ · والنوع القديم ما اتغيّرش', row2.type);
  }

  // (٥) القيم المركبة القديمة («تريلا فرش (سطحة)») لسه مقبولة — مش هنكسر بيانات قايمة
  {
    const g = TU.typeGuard('تريلا فرش (سطحة)');
    T.ok(g.ok === true && g.type === 'تريلا', '٥ · قيمة مركبة بتبدأ بنوع معتمد ⇒ مقبولة ونوعها تريلا', g);
    const g2 = TU.typeGuard('حاجة غريبة');
    T.ok(g2.ok === false && g2.code === 'TYPE_UNKNOWN', '٥ · وقيمة مجهولة ⇒ مرفوضة', g2.code);
  }
  T.done();
})();
