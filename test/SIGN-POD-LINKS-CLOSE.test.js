'use strict';
// ============================================================================
// test/SIGN-POD-LINKS-CLOSE.test.js — ٢ يناير ٢٠٢٧
//   SIGN-POD-NOT-LINKED-TO-CLOSE: إثبات التسليم من **السواق** كان بيكتب مرفق على جنب
//   من غير ما يلمس `proof_doc_id` ولا `closed_at`، فالنقلة تفضل مفتوحة للأبد رغم إن الإثبات مرفوع.
//   الإصلاح: `driver/pod` بقى يمرّ على **نفس** `pflow.pod` بتاعة البورتال (مسار كتابة واحد).
//   التيست بيقيس الأربعة: مرفق واحد · `closed_at` اتحدد · العدّاد = عدد المرفقات · العميل شايف الـPOD.
//   التشغيل: node test/SIGN-POD-LINKS-CLOSE.test.js
// ============================================================================
const H = require('./_evharness').boot('podclose');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 260) : ''))); };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

H.ins('parties', { code: 'CL-POD', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', active: 1 });
H.ins('users', { id: 891, username: 'qa.pod', name: 'سواق', role: 'driver', salt: 's', hash: 'h', active: 1, must_change: 0, phone_verified: 1, email_verified: 1, party: 'DRV-POD' });
H.ins('drivers', { code: 'DRV-POD', name: 'سواق', user_id: 891, status: 'نشط', approval: 'معتمد' });
H.ins('operations', { code: 'OP-POD-1', driver: 'DRV-POD', client: 'CL-POD', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', driver_ok: 'نعم', owner_ok: 'نعم', client_ok: 'موافق', stage_events_on: 1, approval: 'معتمد' });
const CK = H.sess(891);
const K = require('../compute');

(async () => {
  const before = H.db.prepare('SELECT closed_at, proof_doc_id FROM operations WHERE code=?').get('OP-POD-1');
  t('٠) قبل الرفع: النقلة مفتوحة (closed_at فاضي) — دي الحالة اللي العيب بيسيبها للأبد', !before.closed_at, before);

  const r = await H.call('POST', '/api/driver/pod', { cookie: CK, body: { code: 'OP-POD-1', name: 'pod.png', data: PNG } });
  t('١) رفع إثبات التسليم من السواق رد ٢٠٠', r.status === 200, { status: r.status, json: r.json });

  const atts = H.db.prepare("SELECT id, kind FROM attachments WHERE entity='operations' AND ref_code='OP-POD-1' AND kind IN ('إثبات تسليم (POD)','pod_partner')").all();
  t('٢) مرفق واحد بس (مش اتنين لنفس الصورة)', atts.length === 1, atts);

  const row = H.db.prepare('SELECT closed_at, closed_by, proof_doc_id, proof_by_role, proof_at FROM operations WHERE code=?').get('OP-POD-1');
  t('٣) والنقلة اتقفلت: closed_at اتحدد', !!row.closed_at, row);
  t('٤) وproof_doc_id بيشاور على المرفق نفسه', String(row.proof_doc_id) === String((atts[0] || {}).id), { proof_doc_id: row.proof_doc_id, att: atts[0] });
  t('٥) وproof_by_role = «سواق»', String(row.proof_by_role || '') === 'سواق', row.proof_by_role);

  const op = (K.computeAll().maps.ops.get('OP-POD-1')) || {};
  t('٦) والعدّاد في الشاشة = عدد المرفقات (١)', Number(op._pod || 0) === atts.length, { counter: op._pod, atts: atts.length });
  t('٧) والعميل شايف الـPOD (العدّاد في بيانات الرحلة > 0)', Number(op._pod || 0) > 0, op._pod);

  // نداء تاني بعد القفل: pflow.pod بترفض تكتب إثبات تاني على نقلة مقفولة (سياسة قائمة — مش غيّرناها).
  // المهم إنها ترد ٢٠٠ برسالة مفهومة، وماتعملش مرفق مكرر، والعدّاد يفضل مطابق.
  const r2 = await H.call('POST', '/api/driver/pod', { cookie: CK, body: { code: 'OP-POD-1', name: 'pod2.png', data: PNG } });
  const atts2 = H.db.prepare("SELECT id FROM attachments WHERE entity='operations' AND ref_code='OP-POD-1' AND kind IN ('إثبات تسليم (POD)','pod_partner')").all();
  t('٨) صورة تانية بعد القفل: ٢٠٠ ورسالة إن الرحلة مقفولة، ومفيش مرفق مكرر', r2.status === 200 && (r2.json || {}).locked === true && atts2.length === atts.length, { n: atts2.length, r: r2.json });
  const op2 = (K.computeAll().maps.ops.get('OP-POD-1')) || {};
  t('٩) والعدّاد لسه = عدد المرفقات (مفيش إثبات وهمي)', Number(op2._pod || 0) === atts2.length, { counter: op2._pod, atts: atts2.length });

  console.log('\nSIGN-POD-LINKS-CLOSE: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
