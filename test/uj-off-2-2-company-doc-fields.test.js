'use strict';
// test/uj-off-2-2-company-doc-fields.test.js — UJ-OFF-2.2 (قرار محمد ١٩ ديسمبر)
//   البند: «بيانات كل ورقة: رقم · تاريخ · انتهاء · مرفق · مسؤول» — كارت الورقة الرسمية.
//   الإصلاح: الحفظ بقى بيرفض أي ورقة ناقصة واحدة من الخمسة، برسالة بتسمّي الناقص.
//   الصفوف القديمة ما بتتمسحش ولا بتتغير — الفرض على الحفظ بس.
//   node test/uj-off-2-2-company-doc-fields.test.js
const H = require('./_evharness').boot('off22');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

(async () => {
  const boss = H.user('u-boss-off22', 'admin', {});
  const ck = H.sess(boss);

  const r1 = await H.call('POST', '/api/company-docs', { cookie: ck, body: { title: 'موافقة الوزارة' } });
  ok(r1.status === 400, 'UJ-OFF-2.2: ورقة من غير بيانات → مرفوضة', r1.status + ' ' + String(r1.body).slice(0, 160));
  ok(/ناقصة/.test(String(r1.body)), 'UJ-OFF-2.2: الرفض بيقول إن الورقة ناقصة', String(r1.body).slice(0, 160));
  ok(/رقم الورقة/.test(String(r1.body)) && /تاريخ الإصدار/.test(String(r1.body)) && /تاريخ الانتهاء/.test(String(r1.body)) && /المسؤول/.test(String(r1.body)), 'UJ-OFF-2.2: الرسالة بتسمّي كل الناقص (رقم · إصدار · انتهاء · مسؤول)', String(r1.body).slice(0, 220));

  const r2 = await H.call('POST', '/api/company-docs', { cookie: ck, body: { title: 'موافقة الوزارة', number: 'OFF-12/2026', issue: '2026-01-10', expiry: '2027-01-09', owner_name: 'الشؤون القانونية' } });
  ok(r2.status === 400, 'UJ-OFF-2.2: من غير مرفق → مرفوضة', r2.status + ' ' + String(r2.body).slice(0, 160));
  ok(/مرفق الورقة/.test(String(r2.body)), 'UJ-OFF-2.2: الرسالة بتقول المرفق ناقص', String(r2.body).slice(0, 160));

  // ورقة كاملة موجودة أصلًا (بيانات + مرفق) — التعديل عليها لازم يعدي من غير ما يعيد كل الحقول
  const now = D.now();
  const id = Number(D.db.prepare("INSERT INTO company_docs(title,number,issue,expiry,owner_name,attachment_id,state,created_at,created_by) VALUES(?,?,?,?,?,?,?,?,?)")
    .run('سجل تجاري', 'CR-77', '2025-05-01', '2030-05-01', 'الشؤون القانونية', 1, null, now, 'test').lastInsertRowid);
  const r3 = await H.call('PUT', '/api/company-docs/' + id, { cookie: ck, body: { title: 'سجل تجاري محدّث' } });
  ok(r3.status === 200, 'UJ-OFF-2.2: ورقة كاملة بتتعدل عادي (البيانات القديمة مكمّلة)', r3.status + ' ' + String(r3.body).slice(0, 160));

  const r4 = await H.call('GET', '/api/company-docs', { cookie: ck });
  ok(r4.status === 200 && /سجل تجاري محدّث/.test(String(r4.body)), 'UJ-OFF-2.2: الورقة بتظهر في الكارت بعد التعديل', r4.status);

  console.log('\nuj-off-2-2: ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
