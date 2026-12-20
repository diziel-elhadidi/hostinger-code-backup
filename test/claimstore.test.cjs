'use strict';
// test/claimstore.test.cjs — ربط ملف المطالبة (claimfile.js) بالتخزين — UJ-CLOSE-03
//   المطالبة مستند مش فلوس: صفر كتابة في ledger / client_credits.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-clm-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } } }; } catch (e) { }
const D = require('../db');
const CS = require('../claimstore');
const CF = require('../claimfile');

const cnt = (t) => { try { return D.db.prepare('SELECT COUNT(*) n FROM ' + t).get().n; } catch (e) { return 'na'; } };
const moneyTables = () => ['ledger', 'client_credits', 'journal', 'invoices'].map((t) => t + ':' + cnt(t)).join('|');
const beforeMoney = moneyTables();

CS.ensure();
const cols = D.db.prepare('PRAGMA table_info(claims)').all().map((c) => c.name);
for (const c of ['code', 'incident', 'policy_no', 'insurer', 'amount', 'status', 'notify_by', 'docs', 'history', 'decision_note']) ok(cols.includes(c), 'جدول claims فيه ' + c);
const ic = D.db.prepare('PRAGMA table_info(incidents)').all().map((c) => c.name);
for (const c of ['policy_no', 'insurer', 'claim_amount']) ok(ic.includes(c), 'incidents.' + c + ' موجود');

const inc = D.insert('incidents', { date: '2026-12-20', type: 'حادث', severity: 'جسيم', status: 'مفتوح', title: 'حادث مطالبة', details: 'تفاصيل', party: null }, 'tester');
const op = CS.open(inc, { username: 'ops1', role: 'operations' }, { amount: 12000, policy: 'POL-77', insurer: 'الوطنية' });
ok(op.ok && !op.existing, 'فتح مطالبة من حادث');
const c = op.claim;
ok(/^CLM-\d{8}-\d{4}$/.test(c.number), 'رقم المطالبة بالتسلسل', c.number);
ok(c.status === CF.STATUS.OPEN, 'تبدأ «مفتوحة» لما الوثيقة موجودة', c.status);
ok(c.policy === 'POL-77' && c.insurer === 'الوطنية', 'الوثيقة والشركة اتسجلوا');
ok(c.missing.length === CF.REQUIRED_DOCS.length, 'كل المستندات الإلزامية ناقصة في البداية', String(c.missing.length));
ok(c.notifyBy && new Date(c.notifyBy) > new Date(c.date), 'مهلة الإخطار محسوبة من تاريخ الحادث', c.notifyBy);
ok(!!CS.open(inc, { username: 'ops1' }).existing, 'فتح تاني لنفس الحادث بيرجع الموجود مش صف مكرر');

// مستندات
CS.addDoc(c.number, 'incident_report', { username: 'ops1' });
let cur = CS.addDoc(c.number, 'policy', { username: 'ops1' }).claim;
ok(cur.documents.length === 2, 'المستندات بتتسجل', String(cur.documents.length));
ok(cur.missing.length === CF.REQUIRED_DOCS.length - 2, 'قايمة الناقص بتتحدث', String(cur.missing.length));

// حالات
let st = CS.setStatus(c.number, CF.STATUS.MISSING, { username: 'ops1', role: 'operations' });
ok(st.claim.status === CF.STATUS.MISSING, 'تغيير الحالة لـ«مستندات ناقصة»');
let bad = false; try { CS.setStatus(c.number, CF.STATUS.REJECTED, { username: 'ops1', role: 'operations' }, { reason: 'x' }); } catch (e) { bad = e.status === 403; }
ok(bad, 'الرفض من غير صلاحية إدارة مرفوض');
let noReason = false; try { CS.setStatus(c.number, CF.STATUS.REJECTED, { username: 'acc', role: 'accountant' }, {}); } catch (e) { noReason = /سبب/.test(e.message); }
ok(noReason, 'الرفض من غير سبب مرفوض');

// إخطار
const nt = CS.markNotified(c.number, { username: 'ops1' });
ok(!!nt.claim.notifiedAt, 'الإخطار اتسجل');
ok(CS.dueList().length === 0, 'بعد الإخطار مش في قايمة المستحق');

// ممنوع حقل مسؤولية
ok(CF.assertNoLiability({ fault: 'driver' }).ok === false, 'حقل المسؤولية لسه مرفوض (assertNoLiability)');

// القراءة فقط للفلوس
const afterMoney = moneyTables();
ok(beforeMoney === afterMoney, 'دورة مطالبة كاملة مش بتكتب أي صف في جدول فلوس', beforeMoney + ' ≠ ' + afterMoney);

// راوت
const call = async (p, method, body, user) => {
  let out = null, code2 = 0;
  const send = (res, c2, o) => { code2 = c2; out = o; };
  const bad2 = (m) => { const e = new Error(m); e.status = 400; throw e; };
  const forbid = (m) => { const e = new Error(m); e.status = 403; throw e; };
  const nf = (m) => { const e = new Error(m); e.status = 404; throw e; };
  const handled = await CS.route({ req: { url: '/api/claims' }, res: {}, p, method, u: user, send, readBody: async () => body || {}, bad: bad2, forbid, nf });
  return { handled, code: code2, out };
};
(async () => {
  let r = await call(['claims'], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.handled && r.out.claims.length >= 1, 'GET /api/claims بيرجع القايمة');
  r = await call(['claims', c.number], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.out.claim.number === c.number, 'GET /api/claims/:code');
  r = await call(['claims', 'due'], 'GET', null, { username: 'a', role: 'operations' });
  ok(r.out.due.length === 0, 'GET /api/claims/due');
  let f = false; try { await call(['claims'], 'GET', null, { username: 'p', role: 'client' }); } catch (e) { f = e.status === 403; }
  ok(f, 'حساب طرف مش موظف = 403');
  console.log('\n' + (fail ? 'FAILED' : 'ALL PASS') + ' — ' + pass + ' ok / ' + fail + ' failed');
  try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
