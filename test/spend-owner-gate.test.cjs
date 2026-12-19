'use strict';
// test/spend-owner-gate.test.cjs — بند ٤٥٢ («مفيش إنفاق بدون المالك»).
// بيشتغل على قاعدة فاضية جوّه الشجرة (.testdata-spend)، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert');

const DIR = process.env.SPENDTEST_DIR || path.join(__dirname, '..', '.testdata-spend');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// نفس بديل الحارس اللي في money-gates.test.cjs: مفيش أي لمس لقاعدة test أو prod.
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const extras = require('../extras');
const claims = require('../claims');
require('../actionlog').ensure();

// المستخدمين لازم يكونوا صفوف حقيقية: finpermit بيفحص الحساب + 2FA + صف منحة في fin_permits.
function mkUser(username, role, totp) {
  const cols = D.db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  const vals = { username: username, name: username, role: role, active: 1 };
  if (cols.includes('totp_enabled')) vals.totp_enabled = totp ? 1 : 0;
  if (cols.includes('created_at')) vals.created_at = '2026-12-18T00:00:00Z';
  if (cols.includes('salt')) vals.salt = 'x';
  if (cols.includes('hash')) vals.hash = 'x';
  const use = Object.keys(vals).filter((k) => cols.includes(k));
  const id = Number(D.db.prepare('INSERT INTO users(' + use.join(',') + ') VALUES(' + use.map(() => '?').join(',') + ')').run(...use.map((k) => vals[k])).lastInsertRowid);
  return { id: id, username: username, role: role, name: username };
}
require('../finpermit').ensure();
function grant(username, cap) {
  D.db.prepare('INSERT INTO fin_permits(username,capability,granted_by,granted_at,active) VALUES(?,?,?,?,1)').run(username, cap, 'owner', '2026-12-18T00:00:00Z');
}
const U = { admin: mkUser('admin1', 'admin', true) };
grant('admin1', 'all');

function ins(table, vals) {
  const cols = D.db.prepare('PRAGMA table_info(' + table + ')').all().map((c) => c.name).filter((n) => vals[n] !== undefined);
  D.db.prepare('INSERT INTO ' + table + '(' + cols.join(',') + ') VALUES(' + cols.map(() => '?').join(',') + ')').run(...cols.map((k) => vals[k]));
  if (typeof D.bump === 'function') D.bump();   // كاش القراءة بتتبني مرة — لازم يتصفّر بعد أي إدخال في الاختبار
}
async function callRoute(mod, p, method, u, body) {
  const res = { status: null, payload: null };
  const send = (r, code, payload) => { res.status = code; res.payload = payload; };
  const mk = (code, dflt) => (m) => { const e = new Error(m || dflt); e.status = code; throw e; };
  const req = { url: '/api/' + p.join('/'), method, headers: {} };
  try {
    await mod.route({ req, res, p, method, u, send, readBody: async () => body || {}, bad: mk(400, 'bad'), nf: mk(404, 'nf'), forbid: mk(403, 'forbid') });
    return { status: res.status, payload: res.payload, error: null };
  } catch (e) { return { status: e.status || 500, payload: null, error: e.message }; }
}
const ownerBlocked = (r) => /تأكيد المالك|تأكيد تانٍ|توقيع ثانٍ/.test(String((r && (r.error || (r.payload && r.payload.error))) || ''));

let pass = 0, fail = 0;
function ok(name, cond, extra) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name + '  ' + (extra || '')); } }

(async () => {
  console.log('== الشريحة هي التي تحدد: ٦٠ ألف بمدير النظام = بلا تأكيد مالك ==');
  ins('expenses', { code: 'EX-T1', date: '2026-12-18', category: 'صيانة', amount: 60000, method: 'تحويل', ref_no: 'R-1', details: 'اختبار', status: 'بانتظار الاعتماد', created_by: 'acc1', is_test: 0 });
  let r = await callRoute(extras, ['expenses', 'EX-T1', 'approve'], 'POST', U.admin, {});
  ok('٦٠ ألف بمدير النظام = لا تأكيد مالك', !ownerBlocked(r), JSON.stringify(r.payload || r.error));
  let nConf = 0; try { nConf = D.db.prepare("SELECT COUNT(*) c FROM money_confirms WHERE entity='expenses' AND entity_id='EX-T1'").get().c; } catch (e) { nConf = 0; }
  ok('ولا اتسجل طلب تأكيد', nConf === 0);

  console.log('== فوق سقف الشريحة العليا (>١٠٠ ألف) = المالك + توقيع ثانٍ ==');
  D.setSetting('money_owner_confirm', 'on');
  const UO = { admin: mkUser('elhadidi', 'admin', true) };
  grant('elhadidi', 'all');
  try { D.db.prepare("INSERT INTO owner_accounts(username) VALUES('elhadidi')").run(); } catch (e) { try { D.db.exec('CREATE TABLE IF NOT EXISTS owner_accounts(username TEXT PRIMARY KEY)'); D.db.prepare("INSERT INTO owner_accounts(username) VALUES('elhadidi')").run(); } catch (e2) {} }
  ins('expenses', { code: 'EX-T4', date: '2026-12-18', category: 'صيانة', amount: 150000, method: 'تحويل', ref_no: 'R-4', details: 'اختبار', status: 'بانتظار الاعتماد', created_by: 'acc1', is_test: 0 });
  r = await callRoute(extras, ['expenses', 'EX-T4', 'approve'], 'POST', U.admin, {});
  ok('١٥٠ ألف بمدير النظام = مرفوض بسقف الشريحة', !ownerBlocked(r) && /سقف اعتمادك/.test(String(r.error || '')), JSON.stringify(r.error || r.payload));
  r = await callRoute(extras, ['expenses', 'EX-T4', 'approve'], 'POST', UO.admin, {});
  ok('١٥٠ ألف بالمالك = محجوز لتوقيع ثانٍ', ownerBlocked(r), JSON.stringify(r.payload || r.error));
  let nConf4 = 0; try { nConf4 = D.db.prepare("SELECT COUNT(*) c FROM money_confirms WHERE entity='expenses' AND entity_id='EX-T4'").get().c; } catch (e) { nConf4 = 0; }
  ok('اتسجل طلب تأكيد في money_confirms', nConf4 === 1);

  console.log('== ٣ آلاف = اعتماد عادي بلا تأكيد ==');
  ins('expenses', { code: 'EX-T3', date: '2026-12-18', category: 'صيانة', amount: 3000, method: 'تحويل', ref_no: 'R-3', details: 'اختبار', status: 'بانتظار الاعتماد', created_by: 'acc1', is_test: 0 });
  r = await callRoute(extras, ['expenses', 'EX-T3', 'approve'], 'POST', U.admin, {});
  ok('مصروف ٣ آلاف = بلا تأكيد مالك', !ownerBlocked(r), JSON.stringify(r.payload || r.error));

  console.log('== نفس القاعدة على العهد والعجز ==');
  ins('custody', { code: 'CU-T1', date: '2026-12-18', side: 'المورد فقط', amount: 60000, created_by: 'acc1', review: 'بانتظار الاعتماد', is_test: 0 });
  r = await callRoute(claims, ['custody', 'CU-T1', 'approve'], 'POST', U.admin, {});
  ok('عهدة ٦٠ ألف = لا تأكيد مالك', !ownerBlocked(r), JSON.stringify(r.payload || r.error));

  ins('shortages', { code: 'SH-T1', date: '2026-12-18', operation: 'OP-X', qty: 1, details: 'اختبار', status: 'بانتظار القرار', created_by: 'acc1', is_test: 0 });
  r = await callRoute(claims, ['shortages', 'SH-T1', 'approve'], 'POST', U.admin, { c_amount: 40000, s_amount: 30000, note: 'سبب كافٍ' });
  ok('عجز ٧٠ ألف (٤٠+٣٠) = لا تأكيد مالك', !ownerBlocked(r), JSON.stringify(r.payload || r.error));

  r = await callRoute(claims, ['shortages', 'SH-T1', 'reject'], 'POST', U.admin, { note: 'مرفوض لسبب واضح' });
  ok('الرفض بلا تأكيد مالك', !ownerBlocked(r), JSON.stringify(r.payload || r.error));

  console.log('== المحاسب يعتمد ومديره يراجع ==');
  const MR = require('../moneyreview');
  MR.ensure();
  MR.addIfNeeded({ entity: 'expenses', code: 'EX-T5', amount: 15000, cur: 'EGP', user: { username: 'acc2', role: 'accountant', lead: false } });
  const q = MR.pending().find((x) => x.entity === 'expenses' && x.entity_id === 'EX-T5');
  ok('اعتماد محاسب دخل قائمة مراجعة المدير', !!q && q.status === MR.STATUS.WAIT && q.approved_by === 'acc2');
  ok('اعتماد مدير الحسابات ما يدخلش القائمة', !MR.needsReview({ role: 'accountant', lead: true }));
  MR.markReviewed(q.id, { username: 'acc_mgr1' }, 'راجعته');
  ok('المدير يقدر يعلّمها مراجَعة', MR.pending().every((x) => x.id !== q.id));
  ins('expenses', { code: 'EX-T6', date: '2026-12-18', category: 'صيانة', amount: 9000, method: 'تحويل', ref_no: 'R-6', details: 'اختبار', status: 'معتمد', created_by: 'acc1', is_test: 0 });
  MR.addIfNeeded({ entity: 'expenses', code: 'EX-T6', amount: 9000, cur: 'EGP', user: { username: 'acc2', role: 'accountant', lead: false } });
  const q6 = MR.pending().find((x) => x.entity_id === 'EX-T6');
  MR.reverse(q6.id, { username: 'acc_mgr1' }, 'مبلغ غير مبرر');
  const ex6 = D.db.prepare("SELECT status FROM expenses WHERE code='EX-T6'").get();
  ok('عكس اعتماد المحاسب يلغي المصروف', ex6 && ex6.status === 'ملغى', JSON.stringify(ex6));

  console.log('== حارس حق صاحب العربية (ownerlock) جوّه spendgate.check ==');
  const SG = require('../spendgate');
  let hasLock = true; try { require.resolve('../ownerlock'); } catch (e) { hasLock = false; }
  if (!hasLock) {
    console.log('skip — ownerlock مش على الفرع لسه');
  } else {
    const OL = require('../ownerlock'); OL.ensure();
    D.db.prepare("INSERT INTO owner_payables(operation,version,currency,supplier_price,deductions,amount,basis,status,locked_at,locked_by) VALUES('OP-LOCK',1,'جنيه',8000,500,7500,'{}','مقفول','2026-12-18T00:00:00Z','boss')").run();
    const badFn = (m) => { const e = new Error(m); e.status = 400; return e; };
    D.setSetting('money_owner_confirm', '');
    let threw = null; try { SG.check({ entity: 'custody', code: 'CU-L1', amount: 10000, operation: 'OP-LOCK', user: U.admin, bad: badFn, payout: true }); } catch (e) { threw = e; }
    ok('١٠ آلاف على نقلة مقفولة بـ٧٥٠٠ = مرفوض حتى والمفتاح مطفي', !!threw && /أكبر من حق/.test(String(threw.message)), threw ? threw.message : 'عدّى');
    threw = null; try { SG.check({ entity: 'custody', code: 'CU-L2', amount: 5000, operation: 'OP-LOCK', user: U.admin, bad: badFn, payout: true }); } catch (e) { threw = e; }
    ok('٥ آلاف جوه المقفول = بيعدي', !threw, threw ? threw.message : '');
    threw = null; try { SG.check({ entity: 'custody', code: 'CU-L3', amount: 5000, operation: 'OP-NOLOCK', user: U.admin, bad: badFn, payout: true }); } catch (e) { threw = e; }
    ok('نقلة من غير قفل = الصرف مرفوض', !!threw && /لا يوجد قفل/.test(String(threw.message)), threw ? threw.message : 'عدّى');
    threw = null; try { SG.check({ entity: 'custody', code: 'CU-L4', amount: 10000, operation: 'OP-LOCK', user: U.admin, bad: badFn }); } catch (e) { threw = e; }
    ok('من غير payout: true المسار الحالي زي ما هو', !threw, threw ? threw.message : '');
  }

  console.log('\n' + pass + ' pass · ' + fail + ' fail');
  fs.rmSync(DIR, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();
