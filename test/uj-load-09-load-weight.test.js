'use strict';
// ============================================================================
// UJ-LOAD-09 (وزن التحميل) + UJ-LOAD-30 (تنبيه عجز الوزن) — دليل سلوك على الـAPI
//   الشرط القديم في الشيت كان «دليل: شحنة #1 — خطوة التحميل — تطبيق السواق»، والسلوك ده
//   بيتقاس على الـAPI اللي الشاشة بتنادي عليه: تسجيل وزن التحميل على النقلة، ووزن التفريغ،
//   وتنبيه العجز لما التفريغ يقل عن التحميل (server.js:5364-5369).
//   node test/uj-load-09-load-weight.test.js
// ============================================================================
const DIR = require('./_drill').mk('load09');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('load09');
const D = H.D;

H.ins('parties', { code: 'CD-L09', name: 'عميل وزن', type: 'عميل مباشر', is_test: 0 });
H.ins('trucks', { code: 'TR-L09', head_plate: 'و ز ن 909', status: 'متاحة', is_test: 0, insurance_exp: '2027-12-31', head_exp: '2027-12-31', gps_no: 'GPS-L09' });
H.ins('drivers', { code: 'DR-L09', name: 'سواق وزن', status: 'نشط', is_test: 0, national_id: '29001011234567', license_no: 'LIC-L09', license_exp: '2028-01-01', face_ref_approved: '2026-12-01' });
// بوابة التوثيق (docscore) بتمنع أي تعديل على نقلة عربيتها تحت ٧٠٪ — بنفتح الحد من الإعدادات
// عشان التيست يقيس **سلوك الوزن** مش نسبة التوثيق (نسبة التوثيق لها تيستها لوحدها).
D.db.prepare("INSERT OR REPLACE INTO settings (k,v) VALUES ('docs_gate_min_trucks','0'),('docs_gate_min_drivers','0')").run();
H.ins('operations', {
  code: 'OP-L09', client: 'CD-L09', truck: 'TR-L09', driver: 'DR-L09', status: 'تم التحميل',
  start_date: '2026-12-31', cargo: 'حديد', tons: 25, c_rate: 1000, s_rate: 900, c_cur: 'EGP', s_cur: 'EGP', is_test: 0,
});

const opsUid = H.user('opsl09', 'operations', {});

(async () => {
  // (١) تسجيل وزن التحميل
  const r1 = await H.call('PUT', '/api/operations/OP-L09', { cookie: H.sess(opsUid), body: { load_weight: 25.4 } });
  H.ok(r1.status === 200, 'UJ-LOAD-09: تسجيل وزن التحميل على النقلة بيرجع ٢٠٠', r1.status + ' ' + String(r1.body).slice(0, 160));
  const w1 = D.db.prepare("SELECT load_weight FROM operations WHERE code='OP-L09'").get().load_weight;
  H.ok(Number(w1) === 25.4, 'UJ-LOAD-09: الوزن المسجل = ٢٥٫٤ (متخزّن على النقلة)', String(w1));

  // (٢) الوزن ظاهر في سجل النقلة اللي الشاشة بتقراه
  const r2 = await H.call('GET', '/api/operations/OP-L09', { cookie: H.sess(opsUid) });
  const body = String(r2.body || '');
  H.ok(r2.status === 200 && /25\.4/.test(body), 'UJ-LOAD-09: الوزن بيظهر في قراءة النقلة', r2.status + ' ' + body.slice(0, 160));

  // (٣) وزن التفريغ أقل ⇒ تنبيه عجز وزن مسجّل في التدقيق (UJ-LOAD-30)
  const r3 = await H.call('PUT', '/api/operations/OP-L09', { cookie: H.sess(opsUid), body: { unload_weight: 24.4 } });
  H.ok(r3.status === 200, 'UJ-LOAD-30: تسجيل وزن التفريغ بيرجع ٢٠٠', r3.status + ' ' + String(r3.body).slice(0, 160));
  const audit = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE entity='operations' AND code='OP-L09' AND action='weight_shortage'").get().c;
  H.ok(audit >= 1, 'UJ-LOAD-30: عجز الوزن (١ طن) اتسجل في التدقيق كـweight_shortage', String(audit));

  // (٤) مفيش عجز لما التفريغ يساوي التحميل
  const before = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='weight_shortage'").get().c;
  const r4 = await H.call('PUT', '/api/operations/OP-L09', { cookie: H.sess(opsUid), body: { unload_weight: 25.4 } });
  const after = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='weight_shortage'").get().c;
  H.ok(r4.status === 200 && after === before, 'UJ-LOAD-30: مفيش تنبيه عجز لما التفريغ = التحميل', r4.status + ' ' + before + '→' + after);

  H.done();
})();
