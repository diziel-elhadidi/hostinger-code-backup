'use strict';
// DUPLICATE-TRIP-PER-TRUCK-SECOND — بند: «إمكانية إنشاء نقلة تانية على نفس العربية (تكرار) — الحارس بيمنع
// من المحاولة التانية». المطلوب: نقلة تانية على عربية مشغولة بتترفض برسالة واضحة (مش بتتعمل تكرار).
// الفيكستشر كامل: سواق بمستنداته المعتمدة (صورة وجه + نقلة سابقة) وعربية برخصتها وتأمينها ساريين.
const N = require('./_named')('DUPLICATE-TRIP-PER-TRUCK-SECOND');
const H = require('./_evharness').boot('duptruck');
(async () => {
  const ck = H.sess(H.user('qa-admin-dup', 'admin'));
  H.D.setSetting('docs_gate_min_trucks', 0); H.D.setSetting('docs_gate_min_drivers', 0);
  const sqlRun = (q) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(q).run(); } finally { d.close(); } };
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-DUP-A','القاهرة','city',0)");
  sqlRun("INSERT INTO places(code,name,kind,is_test) VALUES('PL-DUP-B','أسيوط','city',0)");
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'DUP-TRK', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const truckOld = N.codeOf(H.D.insert('trucks', { head_plate: 'DUP-OLD', type: 'تريلا', status: 'متاحة', approval: 'معتمد', is_test: 0 }, 'test'));
  const driver = N.codeOf(H.D.insert('drivers', { name: 'سواق دوب', phone: '01000003340', status: 'معتمد', approval: 'معتمد', license_exp: '2028-12-31', national_id: '30001161882707', is_test: 0 }, 'test'));
  // مستندات السواق: صورة وجه معتمدة + نقلة قديمة مكتملة (بيتخطى شرط مستندات أول نقلة)
  sqlRun("INSERT INTO attachments(entity,ref_code,kind,name,review,stored) VALUES('drivers','" + driver + "','صورة وجه','face.jpg','معتمد','fixture')");
  const oldTrip = N.codeOf(H.D.insert('operations', { truck: truckOld, driver, status: 'تم التسليم', start_date: '2026-11-01', delivery_date: '2026-11-05' }, 'test'));
  // رخصة العربية وتأمينها: البوابة بتقرا trucks.head_exp و trucks.insurance_exp
  for (const t of [truck, truckOld]) {
    sqlRun("UPDATE trucks SET is_test=0, head_exp='2028-12-31', insurance_exp='2028-12-31' WHERE code='" + t + "'");
  }
  sqlRun("UPDATE drivers SET is_test=0 WHERE code='" + driver + "'");
  sqlRun("UPDATE operations SET is_test=0 WHERE code='" + oldTrip + "'");
  const active = N.codeOf(H.D.insert('operations', { truck, driver, status: 'جاري التنفيذ', start_date: '2026-12-20' }, 'test'));
  sqlRun("UPDATE operations SET is_test=0 WHERE code='" + active + "'");
  const driver2 = N.codeOf(H.D.insert('drivers', { name: 'سواق دوب ٢', phone: '01000003341', status: 'معتمد', approval: 'معتمد', license_exp: '2028-12-31', national_id: '30001161882708', is_test: 0 }, 'test'));
  sqlRun("INSERT INTO attachments(entity,ref_code,kind,name,review,stored) VALUES('drivers','" + driver2 + "','صورة وجه','face2.jpg','معتمد','fixture')");
  const old2 = N.codeOf(H.D.insert('operations', { truck: truckOld, driver: driver2, status: 'تم التسليم', start_date: '2026-10-01', delivery_date: '2026-10-05' }, 'test'));
  sqlRun("UPDATE operations SET is_test=0 WHERE code='" + old2 + "'"); sqlRun("UPDATE drivers SET is_test=0 WHERE code='" + driver2 + "'");
  const r = await H.call('POST', '/api/operations', { cookie: ck, body: { truck, driver: driver2, client: 'CL-DUP-1', from_place_id: 'PL-DUP-A', to_place_id: 'PL-DUP-B', cargo: 'حديد', tons: 25, start_date: '2026-12-31', status: 'جاري التنفيذ' } });
  const body = String(r.body || '');
  N.ok(r.status === 400 && /عملية جارية أخرى/.test(body), 'نقلة تانية على عربية مشغولة بتترفض برسالة واضحة', r.status + ' ' + body.slice(0, 200));
  N.done();
})();
