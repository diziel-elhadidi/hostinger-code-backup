'use strict';
// test_UJ_CLIENT_01_SCENARIOS — سيناريوهات «إنشاء الحساب» على كود الشجرة (قراءة/كتابة في قاعدة دريل فقط).
// كل سيناريو بيطبع شغال/بيفشل + مكان الكود. الغرض: نعرف الفرق بين «التيست أخضر» و«السيناريو شغال».
const H = require('./_evharness').boot('ujc01');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } else { pass++; console.log('ok ' + l); } };
const P = (n) => '010' + String(10000000 + n);
(async () => {
  // ١) عميل فرد بالرقم القومي
  const r1 = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name: 'عميل فرد تجربة', phone: P(1), email: 'c1@ex.com', password: 'pass123456', national_id: '29001011234567', accept_terms: true } });
  ok(r1.status === 200, '١) تسجيل عميل فرد بالرقم القومي', { s: r1.status, j: JSON.stringify(r1.json) });
  const u1 = H.db.prepare("SELECT * FROM users WHERE phone=?").get(P(1));
  ok(u1 && u1.party, '١) الحساب اتربط بطرف', u1 && { party: u1.party, role: u1.role });
  const p1 = u1 && u1.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u1.party) : null;
  ok(p1 && p1.status === 'نشط' && p1.approval === 'بانتظار الموافقة', '١) الطرف نشط وبانتظار الموافقة (قرار ٢٩/١٢)', p1 && { s: p1.status, a: p1.approval });

  // ٢) عميل شركة (سجل تجاري + بطاقة ضريبية)
  const r2 = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'شركة', name: 'شركة تجربة للنقل', phone: P(2), email: 'c2@ex.com', password: 'pass123456', company: 'شركة تجربة', reg_no: '12345', tax_no: '762692901', accept_terms: true } });
  ok(r2.status === 200, '٢) تسجيل عميل شركة (سجل + ضريبي)', { s: r2.status, j: JSON.stringify(r2.json) });
  const u2 = H.db.prepare("SELECT * FROM users WHERE phone=?").get(P(2));
  const p2 = u2 && u2.party ? H.db.prepare('SELECT * FROM parties WHERE code=?').get(u2.party) : null;
  ok(p2 && /شرك/.test(String(p2.type || '')), '٢) الطرف اتسجل كشركة', p2 && p2.type);

  // ٧) رقم مستخدم قبل كده
  const r7 = await H.call('POST', '/api/signup', { body: { kind: 'client', client_class: 'فرد', name: 'مكرر', phone: P(1), email: 'c1b@ex.com', password: 'pass123456', national_id: '29001011234568', accept_terms: true } });
  ok(r7.status === 400 && /حساب بالفعل/.test(String((r7.json || {}).error || '')), '٧) رقم مستخدم قبل كده بيترفض', { s: r7.status, j: JSON.stringify(r7.json) });

  // ٨) الشركة بتظهر في شاشة اعتماد الأدمن
  const admin = H.user('admin') || H.admin;
  let r8 = null;
  try { r8 = await H.call('GET', '/api/signups', { cookie: H.login(admin) }); } catch (e) { r8 = { status: 0, json: { error: e.message } }; }
  const list = (r8 && r8.json && (r8.json.signups || r8.json.rows || r8.json.items)) || [];
  ok(r8 && r8.status === 200 && Array.isArray(list) && list.some((x) => String(x.phone || '') === P(2)), '٨) تسجيل الشركة ظاهر في قايمة الاعتماد', { s: r8 && r8.status, n: list.length });

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  H.done();
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
