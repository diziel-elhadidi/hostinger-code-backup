'use strict';
// ============================================================================
// UJ-VR-05 — رفع مستندات التسجيل
//   المتقدّم بيرفع المستند اللي الإدارة طلبته من صفحة التسجيل: الملف بيتخزن، الحالة بتبقى «مرفوع»،
//   وبيتسجل مين/إمتى. مستند مش بتاعه = ٤٠٤ · مستند معتمد خلاص = ٤٠٠ · بعد قرار الإدارة = ٤٠٠.
//   node test/UJ-VR-05.test.js
// ============================================================================
const H = require('./_evharness').boot('ujvr05');
const DOC_EXT = '.pdf';

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } };

(async () => {
  const PHONE = '01055500011';
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name: 'متقدم مستندات', phone: PHONE, password: 'StrongPass!23456', email: 'qa-ujvr05@example.com', national_id: '29001011234567' } });
  ok(r.status === 200 || r.status === 201, '١) التسجيل نجح', r.status + ' ' + String(r.body).slice(0, 100));
  const u = H.db.prepare('SELECT * FROM users WHERE phone=? OR username=?').get(PHONE, PHONE);
  const s = u && H.db.prepare('SELECT * FROM signups WHERE user_id=?').get(u.id);
  ok(!!u && !!s, '١) حساب وطلب تسجيل اتعملوا', JSON.stringify({ u: !!u, s: !!s }));
  const cookie = H.sess(u.id);

  // الإدارة طلبت مستند
  const docId = Number(H.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at) VALUES(?,?,?,?,?)')
    .run(s.id, 'بطاقة الرقم القومي', 'مطلوب', 'qa-admin', '2027-01-01').lastInsertRowid);
  ok(docId > 0, '٢) الإدارة طلبت مستند', docId);

  // المتقدّم بيرفع
  const pdf = Buffer.from('%PDF-1.4\n% test\n').toString('base64');
  let up = await H.call('POST', '/api/me/docs/' + docId, { cookie, body: { name: 'nid.pdf', data: 'data:application/pdf;base64,' + pdf } });
  ok(up.status === 200, '٣) الرفع نجح', up.status + ' ' + String(up.body).slice(0, 120));
  const d1 = H.db.prepare('SELECT * FROM signup_docs WHERE id=?').get(docId);
  ok(!!d1 && d1.status === 'مرفوع', '٣) حالة المستند بقت «مرفوع»', d1 && d1.status);
  ok(!!d1 && !!d1.stored && !!d1.uploaded_at, '٣) الملف اتخزن واتسجل وقت الرفع', d1 && { stored: !!d1.stored, at: d1.uploaded_at });
  ok(!!d1 && d1.name === 'nid.pdf', '٣) اسم الملف اتسجل', d1 && d1.name);

  // مستند مش بتاعه ⇒ ٤٠٤
  const otherSignup = Number(H.db.prepare('INSERT INTO signups(kind,name,phone,status,user_id,created_at) VALUES(?,?,?,?,?,?)').run('client', 'تاني', '01055500012', 'بانتظار الموافقة', 999999, '2027-01-01').lastInsertRowid);
  const foreign = Number(H.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at) VALUES(?,?,?,?,?)').run(otherSignup, 'سجل تجاري', 'مطلوب', 'qa-admin', '2027-01-01').lastInsertRowid);
  up = await H.call('POST', '/api/me/docs/' + foreign, { cookie, body: { name: 'cr.pdf', data: 'data:application/pdf;base64,' + pdf } });
  ok(up.status === 404, '٤) مستند مش بتاعه ⇒ ٤٠٤', up.status);

  // مستند معتمد خلاص ⇒ ٤٠٠
  H.db.prepare("UPDATE signup_docs SET status='معتمد' WHERE id=?").run(docId);
  up = await H.call('POST', '/api/me/docs/' + docId, { cookie, body: { name: 'nid2.pdf', data: 'data:application/pdf;base64,' + pdf } });
  ok(up.status === 400, '٥) مستند معتمد مبيترفعش تاني ⇒ ٤٠٠', up.status);

  // بعد قرار الإدارة ⇒ المسار بيتقفل (٤٠٣) — الدور portal مسموح بس والتسجيل معلّق
  const doc2 = Number(H.db.prepare('INSERT INTO signup_docs(signup_id,title,status,requested_by,requested_at) VALUES(?,?,?,?,?)').run(s.id, 'البطاقة الضريبية', 'مطلوب', 'qa-admin', '2027-01-01').lastInsertRowid);
  H.db.prepare("UPDATE signups SET status='مقبول' WHERE id=?").run(s.id);
  up = await H.call('POST', '/api/me/docs/' + doc2, { cookie, body: { name: 'tax.pdf', data: 'data:application/pdf;base64,' + pdf } });
  ok(up.status === 403, '٦) بعد قرار الإدارة (تسجيل مقبول) ⇒ المسار بيتقفل ٤٠٣', up.status);

  // ٧) نفس الحكاية لو التسجيل اترفض
  H.db.prepare("UPDATE signups SET status='مرفوض' WHERE id=?").run(s.id);
  up = await H.call('POST', '/api/me/docs/' + doc2, { cookie, body: { name: 'tax2.pdf', data: 'data:application/pdf;base64,' + pdf } });
  ok(up.status === 403, '٧) التسجيل مرفوض ⇒ المسار مقفول ٤٠٣', up.status);
  const onb = await H.call('GET', '/api/me/onboarding', { cookie });
  ok(onb.status === 403, '٧) صفحة التسجيل نفسها مقفولة بعد الرفض', onb.status);

  H.done();
})().catch((e) => { console.log('FAIL ' + (e && e.stack || e)); process.exit(1); });
