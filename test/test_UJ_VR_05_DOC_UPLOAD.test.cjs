'use strict';
// test_UJ_VR_05_DOC_UPLOAD — UJ-VR-05 «رفع مستندات التسجيل»
// العميل بيسجّل ⇒ خانات المستندات بتتزرع ⇒ بيرفع الملف ⇒ الحالة بتبقى «مرفوع» والملف بيتخزن،
// وبيظهر له في صفحة «بياناتي». وملف بنوع ممنوع بيترفض، والرفع بعد قرار الإدارة بيترفض.
const H = require('./_evharness').boot('vr05');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 300) : '')); } else { pass++; console.log('ok ' + l); } };
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

(async () => {
  const r = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'شركة', name: 'شركة مستندات', phone: '01066600411', email: 'd5b@ex.com', password: 'pass123456', accept_terms: true } });
  ok(r.status === 200, '٠) تسجيل عميل شركة', { s: r.status });
  const u = H.db.prepare('SELECT * FROM users WHERE phone=?').get('01066600411');
  H.db.prepare('UPDATE users SET email_verified=1 WHERE id=?').run(u.id);   // نتيجة تأكيد البريد (مساره في UJ-VR-03)
  const ck = H.sess(u.id);

  // ١) صفحة «بياناتي» بتعرض خانات المستندات المطلوبة
  const onb = await H.call('GET', '/api/me/onboarding', { cookie: ck });
  ok(onb.status === 200, '١) /api/me/onboarding بتفتح', { s: onb.status });
  const docs = (onb.json && onb.json.docs) || [];
  const titles = docs.map((d) => String(d.title));
  ok(titles.includes('السجل التجاري') && titles.includes('البطاقة الضريبية'), '١) خانات الشركة ظاهرة', { titles });
  const cr = docs.find((d) => d.title === 'السجل التجاري');

  // ٢) رفع الملف
  const up = await H.call('POST', '/api/me/docs/' + cr.id, { cookie: ck, body: { name: 'cr.png', data: PNG } });
  ok(up.status === 200, '٢) رفع المستند بيرجع ٢٠٠', { s: up.status, j: up.json });
  const row = H.db.prepare('SELECT title,status,stored FROM signup_docs WHERE id=?').get(cr.id);
  ok(row && row.status === 'مرفوع' && row.stored, '٢) المستند بقى «مرفوع» والملف اتخزن', row);

  // ٣) الملف بيظهر في الصفحة بعد الرفع
  const onb2 = await H.call('GET', '/api/me/onboarding', { cookie: ck });
  const cr2 = ((onb2.json || {}).docs || []).find((d) => d.title === 'السجل التجاري');
  ok(cr2 && cr2.has_file === true, '٣) الصفحة بتقول إن الملف مرفوع', cr2);

  // ٤) نوع ملف ممنوع
  const bad = await H.call('POST', '/api/me/docs/' + docs[1].id, { cookie: ck, body: { name: 'x.exe', data: PNG } });
  ok(bad.status === 400, '٤) نوع ملف ممنوع بيترفض ٤٠٠', { s: bad.status, j: bad.json });

  // ٥) بعد قرار الإدارة ماينفعش يرفع
  const sid = H.db.prepare('SELECT id FROM signups WHERE user_id=?').get(u.id).id;
  H.db.prepare("UPDATE signups SET status='معتمد' WHERE id=?").run(sid);
  const late = await H.call('POST', '/api/me/docs/' + docs[2].id, { cookie: ck, body: { name: 'y.png', data: PNG } });
  ok(late.status === 400, '٥) الرفع بعد قرار الإدارة بيترفض', { s: late.status, j: late.json });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done({}, { pass, fail });
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
