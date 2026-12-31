'use strict';
// ============================================================================
// test/DEF-005-national-id-mask.test.cjs — DEF-005 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة خطير): الرقم القومي ظاهر كامل في قايمة السائقين لكل من
//   عنده قراءة — مش masked.
//   قرار محمد (٣١/١٢ عبر main): (أ) السيرفر يرجّع الرقم مقنّع في كل القوايم إلا لمن عنده
//   صلاحية الأرقام الكاملة، ومسار تفصيل واحد بيرجّع الكامل لنفس الصلاحية؛ (ب) إخفاء في
//   العرض كطبقة تانية؛ + قاعدة إلزامية: أي قيمة مقنّعة راجعة في أي update تتجاهل تمامًا
//   وممنوع تتكتب في القاعدة.
//   الفحص على السيرفر الحقيقي (الكود الحقيقي + قاعدة حقيقية) مش قراءة كود.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-005-national-id-mask.test.cjs
// ============================================================================
const H = require('./_evharness').boot('def005');
const NID = '29501011234567';

(async () => {
  const ops = H.user('qa.ops005', 'operations');
  const admin = H.user('qa.admin005', 'admin');
  const ckOps = H.sess(ops), ckAdmin = H.sess(admin);
  const code = 'DRV005';
  H.ins('drivers', { code, name: 'سواق فحص الإخفاء', driver_code: 'DRV005', national_id: NID, phone: '01000000501', status: 'نشط', license_no: '555001' });

  // ١) القايمة للمستخدم العادي: الرقم مقنّع
  const l1 = await H.call('GET', '/api/drivers', { cookie: ckOps });
  const rows = Array.isArray(l1.json) ? l1.json : ((l1.json && (l1.json.rows || l1.json.drivers || l1.json.items)) || []);
  const row = rows.find((r) => String(r.code) === String(code)) || rows[0] || {};
  const got = String(row.national_id == null ? '' : row.national_id);
  H.ok(l1.status === 200, '١) القايمة بترد ٢٠٠ للمستخدم العادي', l1.status);
  H.ok(rows.length > 0, '٢) القايمة فيها صفوف', rows.length);
  H.ok(got !== NID, '٣) الرقم القومي في القايمة مش كامل', got);
  H.ok(/•/.test(got) || got.endsWith(NID.slice(-4)), '٤) الرقم في القايمة مقنّع (آخر ٤ أرقام بس)', got);

  // ٢) التفصيل للمستخدم العادي: مقنّع كمان
  const d1 = await H.call('GET', '/api/drivers/' + encodeURIComponent(code), { cookie: ckOps });
  const dRow = (d1.json && (d1.json.row || d1.json.driver || d1.json)) || {};
  const dGot = String(dRow.national_id == null ? '' : dRow.national_id);
  H.ok(d1.status === 200, '٥) تفصيل السواق بيفتح للمستخدم العادي', d1.status);
  H.ok(dGot !== NID, '٦) التفصيل العادي مش بيرجّع الرقم كامل', dGot);

  // ٣) الأدمن: الرقم كامل (الصلاحية شغالة ومش مكسورة)
  const d2 = await H.call('GET', '/api/drivers/' + encodeURIComponent(code), { cookie: ckAdmin });
  const aRow = (d2.json && (d2.json.row || d2.json.driver || d2.json)) || {};
  H.ok(String(aRow.national_id || '') === NID, '٧) الأدمن بياخد الرقم كامل', String(aRow.national_id || '').slice(0, 6));

  // ٤) مسار التفصيل الكامل: ممنوع لغير المصرّح (٤٠٣)
  const f1 = await H.call('GET', '/api/drivers/' + encodeURIComponent(code) + '/full-id', { cookie: ckOps });
  H.ok(f1.status === 403, '٨) مسار الرقم الكامل بيرفض المستخدم العادي بـ٤٠٣', f1.status);
  const f2 = await H.call('GET', '/api/drivers/' + encodeURIComponent(code) + '/full-id', { cookie: ckAdmin });
  H.ok(f2.status === 200 && String((f2.json || {}).national_id || '') === NID, '٩) نفس المسار بيرجّع الكامل للأدمن', f2.status + ' ' + JSON.stringify(f2.json || {}).slice(0, 80));

  // ٥) القاعدة الإلزامية: قيمة مقنّعة راجعة في update تتجاهل — الصف مايتغيّرش
  const masked = '••••••••••4567';
  const u1 = await H.call('PUT', '/api/drivers/' + encodeURIComponent(code), { cookie: ckOps, body: { national_id: masked, name: 'سواق فحص الإخفاء' } });
  const after = H.db.prepare('SELECT national_id,name FROM drivers WHERE code=?').get(code) || {};
  H.ok(String(after.national_id || '') === NID, '١٠) الرقم المقنّع في التعديل ماتكتبش في القاعدة', String(after.national_id || ''));
  H.ok(!/•/.test(String(after.national_id || '')), '١١) مفيش أي أثر للتقنيع في الصف', String(after.national_id || ''));
  H.ok(u1.status < 500, '١٢) التعديل ما ضربش خطأ سيرفر', u1.status);

  // ٦) طبقة العرض (ب): دالة التقنيع المشتركة اللي الواجهة بتستخدمها
  let M = null;
  try { M = require('../public/nidmask'); } catch (e) { M = null; }
  H.ok(!!M && typeof M.maskNid === 'function', '١٣) موديول تقنيع العرض موجود للواجهة', M ? 'ok' : 'مفيش');
  if (M && typeof M.maskNid === 'function') {
    H.ok(M.maskNid(NID) !== NID, '١٤) maskNid بيمنع الرقم الكامل', M.maskNid(NID));
    H.ok(M.maskNid(NID).endsWith('4567'), '١٥) maskNid بيسيب آخر ٤ أرقام', M.maskNid(NID));
    H.ok(M.maskNid('') === '' && M.maskNid(null) === '', '١٦) maskNid بيتعامل مع الفاضي من غير كسر', JSON.stringify([M.maskNid(''), M.maskNid(null)]));
    H.ok(M.maskNid(masked) === masked, '١٧) القيمة المقنّعة أصلًا مابتتغيرش (idempotent)', M.maskNid(masked));
  }

  H.done();
})();
