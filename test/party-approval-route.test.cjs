'use strict';
// ============================================================================
// PARTY-APPROVAL-ROUTE — اعتماد الطرف بمسار صريح (٣١ ديسمبر ٢٠٢٦)
//
// العيب: POST /api/parties بيتجاهل approval في الجسم ويفرض «بانتظار الموافقة» (قرار ٢٢/٢٥ ديسمبر)،
//   وبوابة النقلة بتقارن approval === 'معتمد' حرفيًا ⇒ عميل جديد مايفتحش نقلة أبدًا، والرحلة كلها واقفة.
// الإصلاح: POST /api/parties/:code/approve — admin/executive بس، بيكتب approval='معتمد' + approval_by/at
//   وأثر في التدقيق وaction_log. ومسار الإنشاء لسه ما بيزوّرش اعتماد.
//
// التشغيل: node test/party-approval-route.test.cjs
// ============================================================================
const H = require('./_evharness').boot('partyapprove');
const D = H.D;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 220) : '')); } };

(async () => {
  const t = D.now();
  D.db.prepare('INSERT INTO employees(code,name,role,status,created_at) VALUES(?,?,?,?,?)').run('EM-002', 'مسؤول العميل', 'سيلز', 'نشط', t);
  D.bump();
  const ckAdm = H.sess(H.user('pa_admin', 'admin'));
  const ckSales = H.sess(H.user('pa_sales', 'sales'));

  // ١) الإنشاء: approval في الجسم بيتجاهل ⇒ «بانتظار الموافقة»
  const r1 = await H.call('POST', '/api/parties', { cookie: ckSales, body: { name: 'عميل اعتماد', type: 'عميل مباشر', client_class: 'شركة', phone: '2990101000011', national_id: '29901011234568', status: 'نشط', owner_id: 'EM-002', sales_emp: 'EM-002', tax_no: '299010107', address: 'القاهرة', contact: 'مسؤول العميل', approval: 'معتمد' } });
  ok('إنشاء الطرف = ٢٠٠', r1.status === 200, r1.status + ' ' + String(r1.body).slice(0, 160));
  let _b = {}; try { _b = JSON.parse(r1.body); } catch (e) { _b = {}; }
  const PCODE = _b.code || (_b.row && _b.row.code) || 'CL-PA1';
  const row1 = D.db.prepare('SELECT code, approval FROM parties WHERE code=?').get(PCODE);
  ok('الإنشاء ما زوّرش الاعتماد (بانتظار الموافقة)', !!(row1 && String(row1.approval || '').includes('بانتظار')), row1);

  // ٢) بوابة النقلة قبل الاعتماد: مرفوض «غير معتمد بعد»
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,approval,price,currency,unit,calc,trucks_needed,deliver_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)')
    .run('OF-PA1', t.slice(0, 10), PCODE, 'القاهرة', 'أسيوط', 'تم الاتفاق', 'معتمد', 61500, 'جنيه', 'عربية', 'بالنقلة (مبلغ مقطوع)', 1, '2027-12-30', t);
  D.bump();
  // بوابة النقلة (server.js:956) بتستخدم نفس الدالة دي على صف الطرف المحسوب
  const AP = require('../approve');
  ok('قبل الاعتماد: بوابة النقلة بتقول «غير معتمد» (AP.isApproved=false)', AP.isApproved(D.db.prepare('SELECT * FROM parties WHERE code=?').get(PCODE)) === false, null);

  // ٣) مسار الاعتماد: sales ممنوع
  const r2 = await H.call('POST', '/api/parties/' + PCODE + '/approve', { cookie: ckSales, body: {} });
  ok('sales: اعتماد الطرف = ٤٠٣', r2.status === 403, r2.status + ' ' + String(r2.body).slice(0, 160));

  // ٤) admin بيعتمد
  const r3 = await H.call('POST', '/api/parties/' + PCODE + '/approve', { cookie: ckAdm, body: {} });
  ok('admin: الاعتماد = ٢٠٠', r3.status === 200, r3.status + ' ' + String(r3.body).slice(0, 160));
  const row3 = D.db.prepare('SELECT approval, approval_by, approval_at FROM parties WHERE code=?').get(PCODE);
  ok('approval = معتمد ومكتوب مين وامتى', !!(row3 && row3.approval === 'معتمد' && row3.approval_by === 'pa_admin' && row3.approval_at), row3);
  const al = (() => { try { return D.db.prepare("SELECT action, entity_id FROM action_log WHERE action='party_approved' AND entity_id=? ORDER BY id DESC LIMIT 1").get(PCODE); } catch (e) { return null; } })();
  ok('الأثر اتسجل في action_log', !!al, al);

  // ٥) بعد الاعتماد: نفس بوابة النقلة بقت بتعدّي
  ok('بعد الاعتماد: بوابة النقلة بتعدّي (AP.isApproved=true)', AP.isApproved(D.db.prepare('SELECT * FROM parties WHERE code=?').get(PCODE)) === true, null);

  // ٦) اعتماد تاني: idempotent
  const r4 = await H.call('POST', '/api/parties/' + PCODE + '/approve', { cookie: ckAdm, body: {} });
  ok('اعتماد تاني = ٢٠٠ وalready=true', r4.status === 200 && /"already":true/.test(String(r4.body)), r4.status + ' ' + String(r4.body).slice(0, 160));

  console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
  H.done(null, { pass });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
