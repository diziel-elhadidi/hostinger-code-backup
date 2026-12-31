'use strict';
// ============================================================================
// EX-092 · مدير التشغيل يحوّل عرض معتمد لـ«تم الاتفاق» (أمر شغل)
//
// العيب: PUT /api/offers/:code بدور operations كان بيرجع ٤٠٣ «غير مسموح لك بالكتابة على
//   هذا الكيان» من الحارس العام للكيان (server.js:4879) قبل ما يوصل للمسار الضيق اللي
//   بيسموح بخطوة واحدة (server.js:5083 — EX-092). يعني أمر الشغل ما بيفتحش من التشغيل.
//
// التيست بيشغّل السيرفر الحقيقي ويضرب الـAPI بجلسة دور operations حقيقية:
//   ١) تحويل عرض معتمد لـ«تم الاتفاق» ⇒ ٢٠٠ والحالة اتغيّرت فعلًا في القاعدة.
//   ٢) أي حقل تاني مع التحويل ⇒ ٤٠٣ (المسار الضيق مايتوسّعش).
//   ٣) عرض غير معتمد ⇒ ٤٠٠ (تلزم موافقة الإدارة قبل التحويل).
//
// التشغيل: node test/ex-092-ops-offer-convert.test.cjs
// ============================================================================
const H = require('./_evharness').boot('ex092');
const D = H.D;
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };

(async () => {
  const t = D.now();
  // الزرع قبل أي نداء، وبكود صريح (مفيش اعتماد على مولّد الأكواد)
  D.db.prepare('INSERT INTO parties(code,name,type,status,client_class,approval,created_at) VALUES(?,?,?,?,?,?,?)').run('CL-EX092', 'عميل أمر شغل', 'عميل مباشر', 'نشط', 'شركة', 'معتمد', t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,approval,price,currency,unit,calc,deliver_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('OF-EX092', t.slice(0, 10), 'CL-EX092', 'القاهرة', 'أسيوط', 'جديد', 'معتمد', 61500, 'جنيه', 'عربية', 'بالنقلة (مبلغ مقطوع)', '2027-12-30', t);
  D.db.prepare('INSERT INTO offers(code,date,client,from_place,to_place,status,approval,price,currency,unit,calc,deliver_by,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run('OF-EX092-W', t.slice(0, 10), 'CL-EX092', 'القاهرة', 'أسيوط', 'جديد', 'بانتظار الاعتماد', 61500, 'جنيه', 'عربية', 'بالنقلة (مبلغ مقطوع)', '2027-12-30', t);
  // سعر العميل موافَق عليه من مدير الحساب (offer_price_approvals) — شرط التحويل عند البوابة
  D.db.exec("CREATE TABLE IF NOT EXISTS offer_price_approvals (id INTEGER PRIMARY KEY AUTOINCREMENT, offer TEXT, price REAL, unit_price REAL, by TEXT, at TEXT, note TEXT, revoked_at TEXT)");
  D.db.prepare('INSERT INTO offer_price_approvals(offer,price,unit_price,by,at) VALUES(?,?,?,?,?)').run('OF-EX092', 61500, null, 'acc_mgr', t);
  D.bump();
  const seeded = D.db.prepare('SELECT code, status, approval FROM offers WHERE code IN (?,?) ORDER BY code').all('OF-EX092', 'OF-EX092-W');
  ok('الزرع نزل الجدول فعلًا (SELECT مباشر)', seeded.length === 2 && seeded[0].code === 'OF-EX092', seeded);

  const ck = H.sess(H.user('ex092_ops', 'operations'));

  // ١) التحويل المسموح
  const r1 = await H.call('PUT', '/api/offers/OF-EX092', { cookie: ck, body: { status: 'تم الاتفاق' } });
  ok('operations: تحويل عرض معتمد لـ«تم الاتفاق» = ٢٠٠', r1.status === 200, r1.status + ' ' + String(r1.body).slice(0, 180));
  const after = D.db.prepare('SELECT status FROM offers WHERE code=?').get('OF-EX092');
  ok('الحالة اتغيّرت في القاعدة فعلًا', after && after.status === 'تم الاتفاق', after);

  // ٢) المسار الضيق مايتوسّعش: أي حقل تاني = ٤٠٣
  const r2 = await H.call('PUT', '/api/offers/OF-EX092', { cookie: ck, body: { status: 'تم الاتفاق', notes: 'ملاحظة من التشغيل' } });
  ok('operations: تحويل + أي حقل تاني = ٤٠٣', r2.status === 403, r2.status + ' ' + String(r2.body).slice(0, 180));
  const r3 = await H.call('PUT', '/api/offers/OF-EX092', { cookie: ck, body: { notes: 'بس' } });
  ok('operations: تعديل حقل غير status = ٤٠٣', r3.status === 403, r3.status + ' ' + String(r3.body).slice(0, 180));

  // ٣) عرض غير معتمد: التحويل مرفوض
  const r4 = await H.call('PUT', '/api/offers/OF-EX092-W', { cookie: ck, body: { status: 'تم الاتفاق' } });
  ok('operations: تحويل عرض غير معتمد = ٤٠٠', r4.status === 400, r4.status + ' ' + String(r4.body).slice(0, 180));

  // ٤) الفتح مخصص لـoperations: دور تاني مش في offers.update لسه بياخد ٤٠٣
  const ckA = H.sess(H.user('ex092_acc', 'accountant'));
  const r5 = await H.call('PUT', '/api/offers/OF-EX092-W', { cookie: ckA, body: { status: 'تم الاتفاق' } });
  ok('accountant: مفيش فتح جديد (٤٠٣)', r5.status === 403, r5.status + ' ' + String(r5.body).slice(0, 180));

  console.log('\n' + (fail ? ('FAIL ' + fail + ' من ' + (pass + fail)) : ('كله نجح (' + pass + ')')));
  H.done(null, { pass });
})().catch((e) => { console.log('✗ الفحص وقع — ' + String((e && e.stack) || e)); H.done(null, { pass: 0, fail: 1 }); });
