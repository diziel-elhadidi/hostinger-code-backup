'use strict';
// ============================================================================
// إثبات سلوك — UJ-TR-03 (بند ٤٤) طلبات حذف الحساب · UJ-PRV-5 (بند ٤٩) موافقة/تنفيذ/إلغاء الحذف
//
// البند ٤٤ معناه: الموظف يطلب حذف حسابه من جوه التطبيق → طلب حقيقي في الطابور
//   بمهلة ٣٠ يوم، والحساب يفضل شغال، وجلساته تتقفل، والطلب يظهر للمدراء.
// البند ٤٩ معناه: موافقتين من شخصين مختلفين، والتنفيذ للمالك/مدير النظام بس،
//   والإلغاء بيمنع التنفيذ، والطلب المنفَّذ ما يتلغيش.
// ============================================================================
const H = require('./_evharness').boot('acctdel');
const { ok, ins, call, db } = H;

const staffId = H.user('ev-staff', 'operations');
const staff2Id = H.user('ev-staff2', 'sales');
const adminId = H.user('ev-admin', 'admin');
const execId = H.user('ev-exec', 'executive');
const CS = H.sess(staffId), CS2 = H.sess(staff2Id), CA = H.sess(adminId), CE = H.sess(execId);

const reqRow = (id) => db.prepare('SELECT * FROM account_delete_requests WHERE id=?').get(id);
const userRow = (id) => db.prepare('SELECT id,active FROM users WHERE id=?').get(id);

(async () => {
  // ===================== UJ-TR-03 (٤٤) =====================
  H.T.item = 'UJ-TR-03 (٤٤)';

  const wrong = await call('POST', '/api/account-deletion-self', { cookie: CS, body: { confirm: 'احذف' } });
  ok('كلمة تأكيد غلط مرفوضة (٤٠٠) ومفيش طلب', wrong.status === 400 && db.prepare('SELECT COUNT(*) c FROM account_delete_requests WHERE user_id=?').get(staffId).c === 0, wrong.status + ' ' + wrong.body.slice(0, 120));

  const r = await call('POST', '/api/account-deletion-self', { cookie: CS, body: { confirm: 'حذف', note: 'مش محتاج الحساب' } });
  ok('طلب الحذف بيرد ٢٠٠ بمعرّف ومهلة', r.status === 200 && r.json && r.json.ok && r.json.id && r.json.due_at, r.status + ' ' + r.body.slice(0, 200));
  const id = r.json && r.json.id;
  const row = id && reqRow(id);
  ok('الطلب اتسجل في الطابور', !!row, row);
  ok('حالة الطلب «بانتظار التنفيذ»', row && row.status === 'بانتظار التنفيذ', row && row.status);
  ok('المصدر «self» (طلب من داخل التطبيق)', row && row.source === 'self', row && row.source);
  const dueDays = row ? Math.round((Date.parse(row.due_at) - Date.parse(row.at)) / 86400000) : null;
  ok('المهلة ٣٠ يوم', dueDays === 30, dueDays);
  ok('الحساب لسه شغال بعد الطلب (مش بيتقفل قبل التنفيذ)', (userRow(staffId) || {}).active === 1, userRow(staffId));
  ok('جهة الاتصال متقنّعة (مفيش إيميل/موبايل خام)', row && String(row.contact || '').includes('***'), row && row.contact);

  // جلسات المستخدم اتقفلت بعد الطلب
  const afterSess = await call('GET', '/api/notify/count', { cookie: CS });
  ok('جلسة المستخدم اتقفلت بعد الطلب (٤٠١)', afterSess.status === 401 || afterSess.status === 403, afterSess.status);

  // الطلب بيظهر للمدراء في الشاشة
  const q = await call('GET', '/api/account-deletion/queue', { cookie: CA });
  ok('الطلب ظاهر في طابور الإدارة', q.status === 200 && ((q.json && q.json.rows) || []).some((x) => x.id === id), q.status + ' ' + String(q.body || '').slice(0, 160));
  const qExec = await call('GET', '/api/account-deletion/queue', { cookie: CE });
  ok('التنفيذي بيشوف الطابور', qExec.status === 200, qExec.status);
  const qDenied = await call('GET', '/api/account-deletion/queue', { cookie: H.sess(staff2Id) });
  ok('موظف عادي ممنوع من الطابور (٤٠٣)', qDenied.status === 403, qDenied.status);

  // ===================== UJ-PRV-5 (٤٩) =====================
  H.T.item = 'UJ-PRV-5 (٤٩)';

  const a1 = await call('POST', '/api/account-deletion/approve', { cookie: CA, body: { id } });
  ok('الموافقة الأولى (مدير النظام)', a1.status === 200 && a1.json && a1.json.slot === 'appr1', a1.status + ' ' + a1.body.slice(0, 160));
  ok('الموافقة اتسجلت على الطلب', reqRow(id).appr1 === 'ev-admin', reqRow(id).appr1);
  const a1b = await call('POST', '/api/account-deletion/approve', { cookie: CA, body: { id } });
  ok('نفس الشخص ما يقدرش يوافق مرتين (٤٠٠)', a1b.status === 400 && /موافقتين|بالفعل|آخر/.test(a1b.body), a1b.status + ' ' + a1b.body.slice(0, 140));
  const ex = await call('POST', '/api/account-deletion/execute', { cookie: CE, body: { id } });
  ok('التنفيذ ممنوع على التنفيذي قبل الموافقة التانية (٤٠٣)', ex.status === 403, ex.status + ' ' + ex.body.slice(0, 140));
  const a2 = await call('POST', '/api/account-deletion/approve', { cookie: CE, body: { id } });
  ok('الموافقة التانية من موظف مختلف (تنفيذي)', a2.status === 200 && a2.json && a2.json.slot === 'appr2', a2.status + ' ' + a2.body.slice(0, 160));
  ok('الطلب بقى عليه موافقتين', reqRow(id).appr1 && reqRow(id).appr2, JSON.stringify({ a1: reqRow(id).appr1, a2: reqRow(id).appr2 }));

  const ex2 = await call('POST', '/api/account-deletion/execute', { cookie: CE, body: { id } });
  ok('التنفيذ لسه ممنوع على التنفيذي بعد الموافقتين (٤٠٣)', ex2.status === 403, ex2.status + ' ' + ex2.body.slice(0, 140));
  // المهلة ٣٠ يوم قبل التنفيذ — بنحرّك تاريخ الاستحقاق (زي ما بيحصل بعد ٣٠ يوم) وبننفّذ
  db.prepare('UPDATE account_delete_requests SET due_at=? WHERE id=?').run(new Date(Date.now() - 86400000).toISOString(), id);
  const done = await call('POST', '/api/account-deletion/execute', { cookie: CA, body: { id } });
  ok('مدير النظام نفّذ الطلب', done.status === 200 && done.json && done.json.ok === true, done.status + ' ' + done.body.slice(0, 240));
  const uAfter = userRow(staffId);
  ok('الحساب اتحذف فعلاً (مش موجود أو موقوف)', !uAfter || uAfter.active === 0, JSON.stringify(uAfter));
  ok('الطلب اتعلّم «منفَّذ»', !!reqRow(id).executed_at, reqRow(id).executed_at);
  const again = await call('POST', '/api/account-deletion/approve', { cookie: CA, body: { id } });
  ok('طلب منفَّذ ما ينفعش يتوافق عليه تاني (٤٠٠)', again.status === 400, again.status);

  // الإلغاء: طلب تاني بيتلغي قبل التنفيذ
  const CS2b = H.sess(staff2Id);
  const r2 = await call('POST', '/api/account-deletion-self', { cookie: CS2b, body: { confirm: 'حذف' } });
  ok('طلب حذف تاني اتسجل', r2.status === 200 && r2.json && r2.json.id, r2.status);
  const id2 = r2.json && r2.json.id;
  const cx = await call('POST', '/api/account-deletion/cancel', { cookie: CA, body: { id: id2 } });
  ok('إلغاء الطلب', cx.status === 200 && cx.json && cx.json.status === 'ملغي', cx.status + ' ' + cx.body.slice(0, 140));
  ok('حالة الطلب بقت «ملغي»', reqRow(id2).status === 'ملغي', reqRow(id2).status);
  ok('الحساب لسه شغال بعد الإلغاء', (userRow(staff2Id) || {}).active === 1, userRow(staff2Id));
  const cx2 = await call('POST', '/api/account-deletion/cancel', { cookie: CA, body: { id: id2 } });
  ok('إلغاء طلب ملغي تاني مرفوض (٤٠٠)', cx2.status === 400, cx2.status);
  const cxDone = await call('POST', '/api/account-deletion/cancel', { cookie: CA, body: { id } });
  ok('إلغاء طلب منفَّذ مرفوض (٤٠٠)', cxDone.status === 400, cxDone.status + ' ' + cxDone.body.slice(0, 140));

  H.done('account deletion');
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(2); });
