'use strict';
// ============================================================================
// test/barrier-CLIENT-CREATE-SALES-EMP.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب على برود: إنشاء عميل بـ`sales_emp` بيرفض كل الأدوار — «وظيفته (مبيعات)
//   ولا تناسب هذا الحقل» — فصفر عميل جديد بيتعمل. السبب: الحقل كان `refRoles:['سيلز']`
//   و`approve.js`/`onboard.js` بيقبلوا «سيلز» بس، بينما وظيفة موظفي المبيعات على برود
//   مسجّلة «مبيعات».
//   الفحص على راوت إنشاء الأطراف الحقيقي: عميل بـsales_emp لموظف وظيفته «مبيعات» ⇒ ٢٠٠.
//   node test/barrier-CLIENT-CREATE-SALES-EMP.test.js
// ============================================================================
const B = require('./_barrier').boot('client-sales-emp');
const T = require('./_barrier').harness('CLIENT-CREATE-SALES-EMP');

B.ins('employees', { code: 'EM-201', name: 'موظف مبيعات', role: 'مبيعات', active: 1 });
B.ins('employees', { code: 'EM-202', name: 'موظف سيلز', role: 'سيلز', active: 1 });
// بوابة «عميل من غير مسؤول» (بند ٣٨٥) على وضعها الحقيقي (block) — مش بنخففها في التيست
B.D.setSetting('customerowner_gate_mode', 'block');
const uid = B.user('AD-900', 'admin', { employee: 'EM-201' });
const ck = 'sid=' + B.sess(uid);

(async () => {
  // (١) عميل جديد بموظف وظيفته «مبيعات» (الحالة اللي على برود)
  const r = await B.call('POST', '/api/parties', {
    cookie: ck,
    body: { name: 'شركة عميل جديد', type: 'عميل مباشر', phone: '01000010011', status: 'نشط', client_class: 'فرد', account_manager: 'EM-201', owner: 'EM-201', sales_emp: 'EM-201', national_id: '29001011234567' },
  });
  T.ok(r.status === 200 || r.status === 201, '١ · إنشاء عميل بـsales_emp «مبيعات» ⇒ مقبول مش مرفوض', r.status + ' ' + String(r.body).slice(0, 160));
  const p = B.D.db.prepare("SELECT * FROM parties WHERE phone='01000010011' ORDER BY id DESC LIMIT 1").get() || {};
  T.ok(String(p.sales_emp || '') === 'EM-201', '١ · والموظف اتخزن على العميل', p.sales_emp);

  // (٢) «سيلز» لسه مقبول
  const r2 = await B.call('POST', '/api/parties', {
    cookie: ck,
    body: { name: 'شركة عميل تاني', type: 'عميل مباشر', phone: '01000010022', status: 'نشط', client_class: 'فرد', account_manager: 'EM-202', owner: 'EM-202', sales_emp: 'EM-202', national_id: '29001011234568' },
  });
  T.ok(r2.status === 200 || r2.status === 201, '٢ · «سيلز» لسه مقبول', r2.status + ' ' + String(r2.body).slice(0, 140));

  // (٣) موظف مش مبيعات ⇒ لسه مرفوض
  B.ins('employees', { code: 'EM-203', name: 'موظف أوبريشن', role: 'أوبريشن', active: 1 });
  const r3 = await B.call('POST', '/api/parties', {
    cookie: ck,
    body: { name: 'شركة عميل تالت', type: 'عميل مباشر', phone: '01000010033', status: 'نشط', client_class: 'فرد', account_manager: 'EM-201', owner: 'EM-201', sales_emp: 'EM-203' },
  });
  T.ok(r3.status === 400 || r3.status === 422, '٣ · موظف أوبريشن ⇒ مرفوض زي الأول', r3.status + ' ' + String(r3.body).slice(0, 140));
  // (٤) نفس الفاليديتور على «العملاء المحتملون ← جديد»
  const r4 = await B.call('POST', '/api/leads', { cookie: ck, body: { name: 'ليد بموظف مبيعات', phone: '01000010044', stage: 'جديدة', source: 'الموقع', sales_emp: 'EM-201' } });
  T.ok(r4.status === 200 || r4.status === 201, '٤ · ليد جديد بـsales_emp «مبيعات» ⇒ مقبول', r4.status + ' ' + String(r4.body).slice(0, 160));
  const l4 = B.D.db.prepare("SELECT * FROM leads WHERE phone='01000010044' ORDER BY id DESC LIMIT 1").get() || {};
  T.ok(String(l4.sales_emp || '') === 'EM-201', '٤ · والمسؤول اتخزن على الليد', l4.sales_emp);
  // (٥) بوابة «عميل من غير مسؤول» على وضع block: بمسؤول ⇒ ٢٠٠ · من غير مسؤول ⇒ مرفوض بالرسالة
  const r5 = await B.call('POST', '/api/parties', { cookie: ck, body: { name: 'عميل بمسؤول', type: 'عميل مباشر', phone: '01000010055', status: 'نشط', client_class: 'فرد', national_id: '29001011234569', account_manager: 'EM-201', owner: 'EM-201', sales_emp: 'EM-201' } });
  T.ok(r5.status === 200 || r5.status === 201, '٥ · عميل جديد بمسؤول ⇒ ٢٠٠', r5.status + ' ' + String(r5.body).slice(0, 140));
  const p5 = B.D.db.prepare("SELECT * FROM parties WHERE phone='01000010055' ORDER BY id DESC LIMIT 1").get() || {};
  T.ok(String(p5.owner || '') === 'EM-201', '٥ · والمسؤول متخزن على العميل', p5.owner);
  const r6 = await B.call('POST', '/api/parties', { cookie: ck, body: { name: 'عميل من غير مسؤول', type: 'عميل مباشر', phone: '01000010066', status: 'نشط', client_class: 'فرد', national_id: '29001011234570', account_manager: 'EM-201', sales_emp: 'EM-201' } });
  T.ok(r6.status === 400, '٥ · من غير مسؤول ⇒ مرفوض', r6.status + ' ' + String(r6.body).slice(0, 140));
  T.ok(/مسؤول/.test(String(r6.body)), '٥ · والرسالة بتقول «حدد المسؤول»', String(r6.body).slice(0, 100));
  T.done();
})();
