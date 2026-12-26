'use strict';
// ============================================================================
// REAL-FLEET-CANNOT-PASS-DOC-GATE — قرار محمد 250870913: «اعتمد الورق الحقيقي».
//   البند **مش عيب كود**: الحد يفضل ٧٠٪ للعربيات و٦٠٪ للسواقين، واللي ناقص ورق حقيقي يتجمّع.
//   التيست ده بيقيس إن البوابة شغالة بالحدين دول بالظبط — أي تغيير في الأرقام يوقّعه.
//   node test/real-fleet-cannot-pass-doc-gate.named.test.cjs
// ============================================================================
const H = require('./_evharness').boot('real-fleet-docgate');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } };

(async () => {
  const ds = require('../docscore');
  const now = H.D.now();
  const { DatabaseSync } = require('node:sqlite');

  // عربية بلا مستندات: ٠٪ ⇒ البوابة مقفولة والحد ٧٠
  H.ins('parties', { code: 'RF-OWN', name: 'مالك حقيقي', type: 'مالك', phone: '01000000011', national_id: '29001011234567', status: 'نشط', created_at: now });
  H.ins('trucks', { code: 'RF-T1', head_plate: 'RF-1', type: 'تريلا', status: 'متاحة', owner1: 'RF-OWN', license_owner_name: 'مالك حقيقي', created_at: now });
  const t0 = ds.compute('trucks', 'RF-T1');
  ok(t0 && t0.gate && Number(t0.gate.min) === 70, 'حد توثيق العربية ٧٠٪', t0 && JSON.stringify(t0.gate));
  ok(t0 && t0.gate.ok === false && t0.score < 70, 'عربية بلا ورق مابتعديش البوابة', t0 && (t0.score + ' / ' + JSON.stringify(t0.gate)));

  // عربية بالورق الحقيقي كامل ⇒ ١٠٠ والبوابة مفتوحة (يعني المشكلة ورق مش كود)
  H.D.db.prepare("UPDATE trucks SET insurance_exp='2027-12-31', head_exp='2027-12-31', gps_no='GPS-1' WHERE code='RF-T1'").run();
  for (const k of ['إثبات ملكية', 'صورة العربية — أمامي', 'رخصة مقطورة']) {
    H.ins('attachments', { entity: 'trucks', ref_code: 'RF-T1', kind: k, name: 'd.jpg', mime: 'image/jpeg', size: 900, stored: 'rf.jpg', review: 'معتمد', created_at: now });
    const a = H.D.db.prepare("SELECT id FROM attachments WHERE entity='trucks' AND ref_code='RF-T1' AND kind=?").get(k);
    if (a) H.ins('docscore_approvals', { entity: 'trucks', ref_code: 'RF-T1', attachment_id: a.id, kind: k, by: 'admin', state: 'معتمد', at: now });
  }
  const t1 = ds.compute('trucks', 'RF-T1');
  ok(t1 && t1.gate.ok === true && t1.score >= 70, 'عربية كاملة الورق بتعدّي البوابة', t1 && (t1.score + ' / ' + JSON.stringify(t1.gate)));

  // سواق بلا ورق: الحد ٦٠
  H.ins('drivers', { code: 'RF-D1', name: 'سواق حقيقي', phone: '01000000012', status: 'نشط', created_at: now });
  const d0 = ds.compute('drivers', 'RF-D1');
  ok(d0 && d0.gate && Number(d0.gate.min) === 60, 'حد توثيق السواق ٦٠٪', d0 && JSON.stringify(d0.gate));
  ok(d0 && d0.gate.ok === false, 'سواق بلا ورق مابيعديش البوابة', d0 && (d0.score + ' / ' + JSON.stringify(d0.gate)));

  // الحدود مقروءة من الإعدادات مش مكتوبة في الكود
  const st = H.D.getSettings() || {};
  ok(!!(st.docscore && st.docscore.gates && Number(st.docscore.gates.trucks.min) === 70), 'الحد جاي من إعدادات docscore.gates', JSON.stringify(st.docscore && st.docscore.gates));

  console.log('COUNTER ok=' + pass + ' bad=' + fail);
  process.exit(fail ? 1 : 0);
})();
