'use strict';
// ============================================================================
// test/agent-signup-approve-e2e.test.js — AGENT-SIGNUP-APPROVE
//   البند: «موافقة على تسجيل وكيل جديد».
//   السلسلة المقيسة (كود حقيقي، مفيش إعادة تنفيذ منطق):
//     ١) POST /api/signup بنوع agent عبر onboard.publicRoute (نفس المسار اللي الموقع بيناديه)
//     ٢) اعتماد المستندات (تهيئة: رفع الملفات خارج نطاق القياس، فبنعلّم المستندات معتمدة في القاعدة)
//     ٣) POST /api/signups/:id/approve عبر onboard.route بحساب إدارة
//     ٤) النتيجة: سجل في جدول agents بكود = signups.ref، والحالة «معتمد»، والعمولة من الطلب
//   التشغيل: node test/agent-signup-approve-e2e.test.js
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else { pass++; console.log('ok ' + l); } };

const DIR = path.join(os.homedir(), '.dz-agent-signup-e2e');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test'; process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assert: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

const D = require('../db');
const OB = require('../onboard');

const mkSend = () => { const res = { status: null, payload: null }; return { res, send: (r, code, payload) => { res.status = code; res.payload = payload; } }; };
const bad = (m) => { const e = new Error(m); e.status = 400; return e; };
const forbid = (m) => { const e = new Error(m || 'غير مسموح'); e.status = 403; return e; };
const nf = (m) => { const e = new Error(m || 'غير موجود'); e.status = 404; return e; };

async function signup(body) {
  const { res, send } = mkSend();
  const req = { url: '/api/signup', method: 'POST', headers: {}, socket: {}, ip: '10.9.9.9' };
  try {
    await OB.publicRoute({ req, res, p: ['signup'], method: 'POST', send, readBody: async () => body, bad, ip: '10.9.9.9', newSession: () => null, staffGoogle: () => null });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
async function approve(id, u, body) {
  const { res, send } = mkSend();
  const req = { url: '/api/signups/' + id + '/approve', method: 'POST', headers: {}, socket: {}, ip: '10.9.9.9' };
  try {
    await OB.route({ req, res, url: req.url, p: ['signups', String(id), 'approve'], method: 'POST', u, send, readBody: async () => (body || {}), bad, forbid, nf });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}

(async () => {
  // ١) تسجيل وكيل جديد من الموقع (المسار العام الحقيقي)
  const r1 = await signup({ kind: 'agent', name: 'وكيل اختبار الاعتماد', phone: '01099990001', password: 'AgentPass123!', email: 'agent.test@example.com', contact: 'استقطاب ومتابعة تشغيل', address: 'مدينة نصر', trucks_count: 4, note: 'طلب انضمام وكيل' });
  ok('تسجيل وكيل ⇒ ٢٠٠', r1.status === 200, JSON.stringify({ s: r1.status, e: r1.error, p: r1.payload }));
  const s = D.db.prepare("SELECT * FROM signups WHERE phone='01099990001'").get();
  ok('طلب التسجيل اتسجل بحالة «بانتظار المراجعة»', !!s && s.status === OB.ST.pending, s && s.status);
  ok('نوع الطلب agent', !!s && s.kind === 'agent', s && s.kind);
  const docs = D.db.prepare('SELECT * FROM signup_docs WHERE signup_id=?').all(s.id);
  ok('مستندات الوكيل الإلزامية اتعملت على الطلب', docs.length > 0 && docs.some((d) => !d.optional), JSON.stringify(docs.map((d) => d.title)));

  // ٢) تهيئة: المستندات معتمدة (رفع الملف نفسه مش جزء من السلوك المقيس هنا)
  D.db.prepare("UPDATE signup_docs SET status=?, stored=?, name=?, mime=?, size=?, uploaded_at=? WHERE signup_id=?").run(OB.DOC.ok, 'x/test.pdf', 'test.pdf', 'application/pdf', 10, D.now(), s.id);

  // ٣) غير الإدارة ما يعتمدش
  const outsider = { id: 999, username: 'random_sales', role: 'sales' };
  const rNo = await approve(s.id, outsider, {});
  ok('اعتماد من غير الإدارة ⇒ مرفوض (٤٠٣/٤٠٠)', rNo.status === 403 || rNo.status === 400, JSON.stringify({ s: rNo.status, e: rNo.error }));
  const stillPending = D.db.prepare('SELECT status FROM signups WHERE id=?').get(s.id).status;
  ok('الطلب فضل «بانتظار المراجعة» بعد المحاولة المرفوضة', stillPending === OB.ST.pending, stillPending);

  // ٤) الإدارة تعتمد
  const admin = { id: (Number(s.user_id) || 0) + 1000, username: 'owner1', role: 'admin', is_owner: true };   // مش صاحب الطلب: مسار الاعتماد بيرفض اعتماد صاحب الطلب لنفسه
  const r2 = await approve(s.id, admin, { reg_fee: 350, trip_pct: 1.5 });
  ok('اعتماد الإدارة ⇒ ٢٠٠', r2.status === 200 && !!(r2.payload && r2.payload.ok), JSON.stringify({ s: r2.status, e: r2.error, p: r2.payload }));
  const ref = r2.payload && r2.payload.ref;
  ok('الاعتماد رجّع كود وكيل', !!ref && /^AG/i.test(String(ref)), ref);

  // ٥) الأثر الحقيقي: سجل وكيل + حالة الطلب + حساب المستخدم
  const ag = ref ? D.db.prepare('SELECT * FROM agents WHERE code=?').get(String(ref)) : null;
  ok('سجل الوكيل اتعمل في جدول agents', !!ag, ref);
  ok('اسم الوكيل من الطلب', !!ag && String(ag.name) === 'وكيل اختبار الاعتماد', ag && ag.name);
  ok('عمولة التسجيل من الطلب (350)', !!ag && Number(ag.reg_fee) === 350, ag && ag.reg_fee);
  ok('نسبة النقلة من الطلب (1.5)', !!ag && Number(ag.trip_pct) === 1.5, ag && ag.trip_pct);
  const sAfter = D.db.prepare('SELECT status, ref, decided_by FROM signups WHERE id=?').get(s.id);
  ok('الطلب بقى «معتمد» ومربوط بكود الوكيل', sAfter.status === OB.ST.ok && String(sAfter.ref) === String(ref), JSON.stringify(sAfter));
  ok('مين اعتمد متسجل', String(sAfter.decided_by) === 'owner1', sAfter.decided_by);
  const usr = D.db.prepare('SELECT role, party FROM users WHERE id=?').get(s.user_id);
  ok('حساب المستخدم بقى وكيل ومربوط بالكود', String(usr.role) === 'agent' && String(usr.party) === String(ref), JSON.stringify(usr));
  const audit = D.db.prepare("SELECT COUNT(*) c FROM audit WHERE action='signup_approve' AND entity='signups' AND code=?").get(String(s.id)).c;
  ok('الاعتماد متسجل في سجل التدقيق', audit >= 1, audit);

  // ٦) اعتماد تاني لنفس الطلب مايتنفذش
  const r3 = await approve(s.id, admin, {});
  ok('إعادة الاعتماد ⇒ مرفوض', r3.status === 400, JSON.stringify({ s: r3.status, e: r3.error }));

  console.log('\nAGENT-SIGNUP-APPROVE e2e: ' + pass + ' ok / ' + fail + ' bad');
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('CRASH :: ' + (e && e.stack || e)); process.exit(1); });
