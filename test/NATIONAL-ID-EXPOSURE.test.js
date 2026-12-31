'use strict';
// ============================================================================
// test/NATIONAL-ID-EXPOSURE.test.js — NATIONAL-ID-EXPOSURE (٣١ ديسمبر ٢٠٢٦)
//   العيب: الرقم القومي كان بيطلع كامل في مسارات مش من حقها (موظفي العميل في البوابة،
//   وشاشة اعتماد صور الوجه) — والتصدير والسجلات والإشعارات لازم يفضلوا مقنّعين.
//   القاعدة (nidguard): الكامل للأدمن/التنفيذي/HR بس؛ أي حد تاني آخر ٤ أرقام.
//   الفحص سلوكي على السيرفر الحقيقي: بنضرب الراوتات اللي الشاشات بتنادي عليها فعلاً.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/NATIONAL-ID-EXPOSURE.test.js
// ============================================================================
const H = require('./_evharness').boot('nidex');
const NID = '29811231234567';
const NID_D = '29001019876543';

(async () => {
  const CLIENT = 'CD-NIDX';
  H.ins('parties', { code: CLIENT, name: 'عميل فحص الإخفاء', type: 'عميل مباشر', status: 'نشط', phone: '01000009999', client_class: 'شركة' });
  const cli = H.user('qa.nidcli', 'portal', { party: CLIENT });
  const admin = H.user('qa.nidadm', 'admin');
  const ops = H.user('qa.nidops', 'operations');
  const ckCli = H.sess(cli), ckAdmin = H.sess(admin), ckOps = H.sess(ops);

  const empId = H.ins('client_employees', { client: CLIENT, name: 'موظف العميل', phone: '01000001111', national_id: NID, status: 'نشط', perms: '{}', created_at: '2026-12-31', created_by: 'qa.nidcli' });
  H.ins('drivers', { code: 'DRVNIDX', name: 'سواق فحص الظهور', driver_code: 'DRVNIDX', national_id: NID_D, phone: '01000002222', status: 'نشط', license_no: '777001', license_exp: '2028-12-31' });

  const maskedOk = (v, full) => {
    const s = String(v == null ? '' : v);
    return s !== '' && s !== full && (/•/.test(s) || s.endsWith(full.slice(-4))) && !s.includes(full);
  };

  // ١) موظفي العميل — البوابة: العميل بيشوف آخر ٤ بس
  const l1 = await H.call('GET', '/api/client-employees', { cookie: ckCli });
  const emp = ((l1.json || {}).employees || []).find((x) => Number(x.id) === Number(empId)) || {};
  H.ok(l1.status === 200, '١) قايمة موظفي العميل بترد ٢٠٠ للعميل', l1.status + ' ' + String(l1.body).slice(0, 120));
  H.ok(maskedOk(emp.national_id, NID), '٢) الرقم القومي مقنّع في البوابة', emp.national_id);

  // ٢) إضافة موظف من شاشة العميل: الرقم بيتخزن كامل واللي بيرجع للشاشة مقنّع
  const NEWNID = '29501017777777';
  const a1 = await H.call('POST', '/api/client-employees', { cookie: ckCli, body: { name: 'موظف جديد', phone: '01000003333', national_id: NEWNID } });
  const addedRow = H.db.prepare("SELECT national_id FROM client_employees WHERE name='موظف جديد' AND client=?").get(CLIENT) || {};
  H.ok(a1.status === 200 && String(addedRow.national_id || '') === NEWNID, '٣) الإضافة بتخزّن الرقم كامل في القاعدة', a1.status + ' ' + String(addedRow.national_id || '').slice(0, 6));
  H.ok(maskedOk((a1.json || {}).national_id, NEWNID), '٣ب) الرد على الإضافة بيرجّع الرقم مقنّع', String((a1.json || {}).national_id || ''));

  // ٢ب) الراوت ده محصور في حساب العميل — مفيش باب خلفي للستاف يرجّع الكامل
  const l2 = await H.call('GET', '/api/client-employees', { cookie: ckAdmin });
  H.ok(l2.status === 403, '٣ج) حساب مش مربوط بعميل مايقراش موظفي العميل (٤٠٣)', l2.status + ' ' + String(l2.body).slice(0, 100));

  // ٣) الرقم المقنّع الراجع من الشاشة مايتكتبش في القاعدة (نفس قاعدة DEF-005)
  const u1 = await H.call('PUT', '/api/client-employees/' + empId, { cookie: ckCli, body: { name: 'موظف العميل', national_id: '••••••••••4567' } });
  const after = H.db.prepare('SELECT national_id,name FROM client_employees WHERE id=?').get(empId) || {};
  H.ok(u1.status === 200, '٤) التعديل بالقيمة المقنّعة ما ضربش خطأ', u1.status + ' ' + String(u1.body).slice(0, 120));
  H.ok(String(after.national_id || '') === NID, '٥) الرقم في القاعدة ما اتغيّرش', String(after.national_id || '').slice(0, 6));
  H.ok(!/•/.test(String(after.national_id || '')), '٦) مفيش أثر للتقنيع في الصف', after.national_id);

  // ٤) شاشة اعتماد صور الوجه — مفتوحة للتشغيل، فالرقم لازم يكون مقنّع
  const f1 = await H.call('GET', '/api/face-approvals', { cookie: ckOps });
  const fRow = ((f1.json || {}).rows || []).find((r) => String(r.code) === 'DRVNIDX') || {};
  H.ok(f1.status === 200, '٧) شاشة اعتماد الوجه بتفتح للتشغيل', f1.status + ' ' + String(f1.body).slice(0, 120));
  H.ok(maskedOk(fRow.national_id, NID_D), '٨) رقم السواق مقنّع على شاشة اعتماد الوجه', fRow.national_id);
  const f2 = await H.call('GET', '/api/face-approvals', { cookie: ckAdmin });
  const fRowA = ((f2.json || {}).rows || []).find((r) => String(r.code) === 'DRVNIDX') || {};
  H.ok(String(fRowA.national_id || '') === NID_D, '٩) الأدمن بياخد رقم السواق كامل على نفس الشاشة', String(fRowA.national_id || '').slice(0, 6));

  // ٥) التصدير: ملف السواقين مش بيطلع الرقم كامل
  const x1 = await H.call('GET', '/api/export/drivers?format=csv', { cookie: ckOps });
  const csv = String(x1.body || '');
  H.ok(x1.status === 200 && csv.length > 0, '١٠) تصدير السواقين بيرد ملف', x1.status);
  H.ok(!csv.includes(NID_D), '١١) الرقم الكامل مش في ملف التصدير', csv.includes(NID_D) ? 'لقيته' : '');

  // ٦) السجلات والإشعارات: مفيش رقم كامل اتكتب في أي سجل
  const hits = [];
  for (const t of ['audit', 'notifications', 'nlog', 'fin_audit', 'api_audit']) {
    try { const n = H.db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c; if (!n) continue; const s = H.db.prepare('SELECT COUNT(*) c FROM "' + t + '" WHERE CAST(COALESCE(' + (t === 'notifications' ? 'body' : 'detail') + ",'') AS TEXT) LIKE ?").get('%' + NID + '%').c; if (s) hits.push(t + ':' + s); } catch (e) { /* جدول مش موجود في المخطط ده */ }
  }
  H.ok(hits.length === 0, '١٢) مفيش رقم قومي كامل في سجلات التدقيق أو الإشعارات', hits.join(','));

  // ٧) مسار الرقم الكامل: ممنوع لغير صاحب الصلاحية، وكله متسجل في التدقيق
  const g1 = await H.call('GET', '/api/drivers/DRVNIDX/full-id', { cookie: ckOps });
  H.ok(g1.status === 403, '١٣) مسار الرقم الكامل بيرفض التشغيل بـ٤٠٣', g1.status);
  H.ok(!String(g1.body || '').includes(NID_D), '١٤) الرد المرفوض مش بيسرّب الرقم', String(g1.body || '').slice(0, 80));
  const g2 = await H.call('GET', '/api/drivers/DRVNIDX/full-id', { cookie: ckAdmin });
  H.ok(g2.status === 200 && String((g2.json || {}).national_id || '') === NID_D, '١٥) الأدمن بياخد الكامل من نفس المسار', g2.status);
  const dLog = H.db.prepare("SELECT COUNT(*) c FROM audit WHERE action IN ('nid_full_denied','nid_full_read')").get().c;
  H.ok(dLog >= 2, '١٦) كل قراءة وكل رفض للرقم الكامل متسجلين في التدقيق', dLog);

  H.done();
})().catch((e) => { console.error('FAIL ' + (e && e.stack || e)); process.exit(1); });
