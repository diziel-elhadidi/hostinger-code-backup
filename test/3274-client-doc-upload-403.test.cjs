'use strict';
// test/3274-client-doc-upload-403.test.cjs — العميل مش قادر يرفع مستنداته (٤٠٣)
// البند 3274. القرار (main، ٣١ ديسمبر): مستندات العميل تفضل في attachments/party-docs،
//   ومستودع المستندات الداخلي يفضل مقفول على العميل — واللي بيتصلّح إن حساب portal اللي تسجيله
//   لسه pending يكمّل رفع مستندات التسجيل بدل ما ياخد ٤٠٣.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-3274-client-docs');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true,
    exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
      testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test',
      check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };
} catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}

const D = require('../db');
const OB = require('../onboard');
const PD = require('../partydocs');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('✓ ' + l); } };

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6360000002000100ffff03000006000557bfabd40000000049454e44ae426082', 'hex');

function mkCtx(p, { method = 'GET', u = null, body = null } = {}) {
  const req = { headers: {}, socket: {}, connection: {} };
  const url = new URL('http://x/api/' + p.join('/'));
  let out = null;
  const send = (res, code, payload) => { out = { code, body: payload }; return true; };
  const ctx = { req, res: {}, url, p, method, u, send, readBody: async () => body || {},
    bad: (m) => Object.assign(new Error(m), { status: 400 }),
    forbid: (m) => Object.assign(new Error(m || 'forbidden'), { status: 403 }),
    nf: (m) => Object.assign(new Error(m || 'not found'), { status: 404 }), ip: '10.2.2.2' };
  return { ctx, get: () => out };
}
async function run(p, opt) {
  const c = mkCtx(p, opt);
  try { await OB.route(c.ctx); } catch (e) { return { code: e.status || 500, body: { error: e.message } }; }
  return c.get() || { code: 0, body: null };
}

function mkUser(role, extra) {
  const now = D.now();
  const id = Number(D.db.prepare('INSERT INTO users(username,name,role,perms,phone,active,created_at) VALUES(?,?,?,?,?,1,?)')
    .run((extra && extra.username) || (role + '-' + Math.random().toString(36).slice(2, 8)), 'حساب اختبار', role, '{}', (extra && extra.phone) || null, now).lastInsertRowid);
  return { id, username: (extra && extra.username) || 'u' + id, name: 'حساب اختبار', role, party: (extra && extra.party) || null };
}
function mkSignup(userId, status, kind) {
  const id = Number(D.db.prepare('INSERT INTO signups(user_id,kind,name,phone,status,created_at) VALUES(?,?,?,?,?,?)')
    .run(userId, kind || 'client', 'عميل اختبار', '01000000' + String(Math.floor(Math.random() * 900) + 100), status, D.now()).lastInsertRowid);
  const docId = Number(D.db.prepare('INSERT INTO signup_docs(signup_id,title,status) VALUES(?,?,?)').run(id, 'السجل التجاري', 'مطلوب').lastInsertRowid);
  return { id, docId };
}

(async () => {
  const b64 = PNG.toString('base64');

  // ١) خط الأساس: المتقدّم (applicant) بيرفع مستند التسجيل
  const ap = mkUser('applicant');
  const s1 = mkSignup(ap.id, 'بانتظار المراجعة');
  const r1 = await run(['me', 'docs', String(s1.docId)], { method: 'POST', u: ap, body: { name: 'سجل.png', data: b64 } });
  ok(r1.code === 200, 'المتقدّم (applicant) بيرفع مستند التسجيل — ٢٠٠', r1.code + ' ' + JSON.stringify(r1.body).slice(0, 120));

  // ٢) العيب: نفس التسجيل، لكن الحساب اتحوّل portal ولسه pending ⇒ كان ٤٠٣
  const po = mkUser('portal');
  const s2 = mkSignup(po.id, 'بانتظار المراجعة');
  const r2 = await run(['me', 'docs', String(s2.docId)], { method: 'POST', u: po, body: { name: 'سجل.png', data: b64 } });
  ok(r2.code === 200, 'حساب portal وتسجيله pending بيرفع مستند التسجيل — ٢٠٠ (كان ٤٠٣)', r2.code + ' ' + JSON.stringify(r2.body).slice(0, 120));

  // ٣) ومستنداته بتظهر له في قايمة التسجيل
  const r3 = await run(['me', 'onboarding'], { method: 'GET', u: po });
  ok(r3.code === 200 && (r3.body.docs || []).length === 1, 'شاشة التسجيل بتفتح وقايمة المستندات فيها صف', r3.code + ' ' + JSON.stringify((r3.body || {}).docs || []).length);

  // ٤) حساب portal من غير تسجيل خالص لسه ممنوع (مفيش توسيع للصلاحية)
  const po2 = mkUser('portal');
  const r4 = await run(['me', 'onboarding'], { method: 'GET', u: po2 });
  ok(r4.code === 403 || r4.code === 404, 'portal من غير طلب تسجيل = مرفوض', r4.code);

  // ٥) تسجيل اتقرر (معتمد/مرفوض) ⇒ الرفع يقف برسالة واضحة مش ٤٠٣ صلاحيات
  const po3 = mkUser('portal');
  const s5 = mkSignup(po3.id, 'معتمد');
  const r5 = await run(['me', 'docs', String(s5.docId)], { method: 'POST', u: po3, body: { name: 'سجل.png', data: b64 } });
  ok(r5.code === 400 || r5.code === 403, 'بعد قرار الإدارة الرفع مرفوض (٤٠٠ رسالة واضحة أو ٤٠٣ إغلاق شاشة التسجيل)', r5.code + ' ' + JSON.stringify(r5.body).slice(0, 120));
  ok(r5.code !== 200, 'ومفيش رفع ناجح بعد القرار');

  // ٦) مستندات العميل نفسها (المصدر الصح) لسه شغالة على party-docs
  D.db.prepare('INSERT INTO parties(code,name,type,phone) VALUES(?,?,?,?)').run('CD-3274', 'عميل 3274', 'عميل', '01000009999');
  const cl = mkUser('portal', { username: 'client-3274', party: 'CD-3274' });
  const up = await PD.upload({ u: cl, body: { name: 'بطاقة.png', data: b64, kind: '' } });
  ok(up && up.ok === true, 'رفع العميل على party-docs (attachments) شغال — نفس المصدر', JSON.stringify(up).slice(0, 140));
  const mine = PD.mine({ u: cl });
  ok(JSON.stringify(mine).includes('بطاقة.png'), 'المستند ظاهر في «مستنداتي» بتاعة العميل');

  console.log((fail ? 'FAIL ' : 'ALL PASS — ') + pass + '/' + (pass + fail));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.log('✗ انفجار: ' + (e && e.stack || e)); process.exit(1); });
