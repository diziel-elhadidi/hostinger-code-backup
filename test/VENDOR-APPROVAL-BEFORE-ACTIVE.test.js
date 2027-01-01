'use strict';
// ============================================================================
// P40 · VENDOR-APPROVAL-BEFORE-ACTIVE — API + PERM + NOTIF + REPORT + TEST
// التيست بينادي الكود الحقيقي (vendorapproval.js + scope.canApprove) — مفيش نسخة من المنطق هنا.
//   node test/VENDOR-APPROVAL-BEFORE-ACTIVE.test.js
// ============================================================================
const path = require('node:path');
const drill = require('./_drill');
const DIR = drill.mk('vappr');
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');

let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

const D = require('../db');
const VA = require('../vendorapproval');

const ins = (code, name, type, extra) => D.db.prepare("INSERT INTO parties(code,name,type,status,approval,created_at) VALUES(?,?,?,?,?,?)")
  .run(code, name, type, (extra && extra.status) || 'غير نشط', (extra && extra.approval) || VA.PENDING, (extra && extra.created_at) || D.now());

ins('SP-A1', 'مزود تحت المراجعة', 'مورد', { created_at: '2026-12-21 10:00:00' });
ins('SP-A2', 'مزود تاني تحت المراجعة', 'مورد');
ins('SP-A3', 'مزود معتمد قبل كده', 'مورد', { approval: VA.OK, status: 'نشط' });
ins('CL-A1', 'عميل تحت المراجعة', 'عميل مباشر');
// حساب مزود حقيقي (عشان الإشعار يتحقق فعلاً)
try { D.db.prepare("INSERT INTO users(username,role,party,active,name) VALUES(?,?,?,?,?)").run('spa1', 'portal', 'SP-A1', 1, 'مزود أ'); } catch (e) { console.log('NOTE users insert: ' + e.message); }

const admin = { id: 1, username: 'admin', name: 'مدير النظام', role: 'admin' };
const dataLead = { id: 3, username: 'data1', name: 'مسؤول بيانات', role: 'data', lead: 1 };
const salesLead = { id: 4, username: 'sales1', name: 'سيلز', role: 'sales', lead: 1 };
const supplier = { id: 5, username: 'spa1', name: 'مزود أ', role: 'portal', party: 'SP-A1' };

function ctx(o) {
  const c = Object.assign({ p: [], method: 'GET', u: admin, res: {}, body: null }, o);
  c.readBody = async () => c.body || {};
  c.send = (res, code, payload) => { c.sent = { code, payload }; };
  return c;
}
async function call(o) { const c = ctx(o); const handled = await VA.route(c); return { handled, c }; }
async function expectThrow(label, fn, status) {
  try { await fn(); ok(label, false, 'مفيش خطأ'); }
  catch (e) { ok(label, e.status === status, 'status=' + e.status + ' msg=' + e.message); }
}

(async () => {
  // VENDOR-APPROVAL-BEFORE-ACTIVE-REPORT
  let r = await call({ p: ['admin', 'vendors', 'pending'], method: 'GET' });
  const rows = r.c.sent.payload.rows;
  ok('تقرير تحت المراجعة بيرجّع المزودين المعلّقين بس (مفيش عميل ولا معتمد)', r.c.sent.code === 200 && rows.length === 2 && rows.every((x) => x.code !== 'CL-A1' && x.code !== 'SP-A3'), JSON.stringify(rows.map((x) => x.code)));
  const a1 = rows.find((x) => x.code === 'SP-A1');
  ok('التقرير فيه مدة الانتظار بالأيام', !!a1 && Number.isFinite(a1.waiting_days) && a1.waiting_days >= 9, a1 && String(a1.waiting_days));

  // VENDOR-APPROVAL-BEFORE-ACTIVE-PERM
  await expectThrow('حساب المزود نفسه مايعتمدش ⇒ 403', () => call({ p: ['admin', 'vendors', 'SP-A1', 'approve'], method: 'POST', u: supplier }), 403);
  await expectThrow('سيلز مايعتمدش مورد ⇒ 403', () => call({ p: ['admin', 'vendors', 'SP-A1', 'approve'], method: 'POST', u: salesLead }), 403);
  ok('محاولاتهم ما غيّرتش الحالة', VA.vendorRow('SP-A1').approval === VA.PENDING);

  // VENDOR-APPROVAL-BEFORE-ACTIVE-API — اعتماد
  r = await call({ p: ['admin', 'vendors', 'SP-A1', 'approve'], method: 'POST' });
  ok('اعتماد الإدارة بيرد 200 والحالة «معتمد»', r.c.sent.code === 200 && r.c.sent.payload.approval === VA.OK, JSON.stringify(r.c.sent.payload && r.c.sent.payload.approval));
  ok('الاعتماد بيخلي المزود «نشط»', VA.vendorRow('SP-A1').status === 'نشط');
  ok('مين اعتمد وامتى متسجلين', !!VA.vendorRow('SP-A1').approval_by && !!VA.vendorRow('SP-A1').approval_at);
  await expectThrow('اعتماد مزود مش تحت المراجعة ⇒ 400', () => call({ p: ['admin', 'vendors', 'SP-A1', 'approve'], method: 'POST' }), 400);

  // VENDOR-APPROVAL-BEFORE-ACTIVE-NOTIF
  const n = D.db.prepare("SELECT title,body FROM notifications WHERE user_id=(SELECT id FROM users WHERE username='spa1') ORDER BY id DESC LIMIT 1").get();
  ok('إشعار للمزود بالاعتماد اتسجل', !!n && /اعتماد/.test(n.title || ''), JSON.stringify(n));

  // مسؤول بيانات مخوّل يقدر يعتمد (نفس canApprove الحقيقي)
  r = await call({ p: ['admin', 'vendors', 'SP-A2', 'reject'], method: 'POST', u: dataLead, body: { reason: 'السجل التجاري مش مقروء' } });
  ok('مسؤول البيانات المخوّل يرفض بسبب ⇒ 200', r.c.sent.code === 200 && r.c.sent.payload.approval === VA.REJECTED, JSON.stringify(r.c.sent.payload && r.c.sent.payload.approval));
  ok('سبب الرفض متسجل على السجل', /السجل التجاري مش مقروء/.test(String(VA.vendorRow('SP-A2').approval_note || '')));
  ok('المرفوض فضل «غير نشط»', VA.vendorRow('SP-A2').status === 'غير نشط');

  ins('SP-A4', 'مزود للرفض بلا سبب', 'مورد');
  await expectThrow('رفض بلا سبب ⇒ 400', () => call({ p: ['admin', 'vendors', 'SP-A4', 'reject'], method: 'POST', body: { reason: 'خ' } }), 400);
  await expectThrow('اعتماد مزود مش موجود ⇒ 404', () => call({ p: ['admin', 'vendors', 'SP-NOPE', 'approve'], method: 'POST' }), 404);

  // منع اعتماد السجل اللي أنت أنشأته (canApprove الحقيقي)
  D.db.prepare("UPDATE parties SET created_by=? WHERE code=?").run('admin', 'SP-A4');
  await expectThrow('اللي أنشأ السجل مايعتمدوش بنفسه ⇒ 403', () => call({ p: ['admin', 'vendors', 'SP-A4', 'approve'], method: 'POST' }), 403);

  // مسار تاني مش بتاعنا
  const other = await call({ p: ['workshop-quotes'], method: 'GET' });
  ok('route() بترجّع false لمسار مش بتاعها', other.handled === false);

  console.log('RESULT VENDOR-APPROVAL pass=' + pass + ' fail=' + fail);
  process.exit(fail ? 1 : 0);
})();
