'use strict';
// ============================================================================
// ORGTEAM-TIGHTEN — مفاتيح كل دور بعد إغلاق الـfail-open (٢٢ ديسمبر ٢٠٢٦)
//   node test/orgteam-tighten.test.js
// كل مفتاح بيتسحب له فحص بيوري البوابة اللي كان بيحميها بترفض.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-otight');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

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
const OT = require('../orgteam');
const PR = require('../partyroles');
const OA = require('../opsaccept');
const MIG = require('../ops/tighten-orgteam-keys');

let pass = 0, fail = 0;
const t = (label, fn) => {
  try { fn(); pass++; console.log('✓ ' + label); }
  catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); }
};
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];
const keysOf = (u) => KEYS.filter((k) => OT.permsOf(u)[k] === true);

// نفس شكل البيانات بعد ترحيل الحفاظ على السلوك: عضو وكل الخمسة true
const AFTER_MIGRATION = { member: true, request: true, approve_shipment: true, accountant: true, finance_read: true, accounts: true };
const mk = (username, role, party, perms) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?,'s','h',?,?,1,?)")
    .run(username, username, role, party || null, JSON.stringify(perms || AFTER_MIGRATION), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const mkParty = (code, type) => D.db.prepare('INSERT INTO parties(code,name,type) VALUES(?,?,?)').run(code, code, type);

// ---------- الأدوار والطرف ----------
mkParty('CD-T1', 'عميل مباشر');
mkParty('SP-T1', 'مورد');
mkParty('OW-T1', 'مالك فرد');

const U = {
  driver: mk('tt-driver', 'driver'),
  applicant: mk('tt-applicant', 'applicant'),
  operations: mk('tt-ops', 'operations'),
  ops_mgr: mk('tt-opsmgr', 'ops_mgr'),
  fleet_mgr: mk('tt-fleet', 'fleet_mgr'),
  accountant: mk('tt-acc', 'accountant'),
  acc_mgr: mk('tt-accmgr', 'acc_mgr'),
  reviewer: mk('tt-rev', 'reviewer'),
  sales: mk('tt-sales', 'sales'),
  sales_mgr: mk('tt-salesmgr', 'sales_mgr'),
  data: mk('tt-data', 'data'),
  seed: mk('tt-seed', 'seed'),
  admin: mk('tt-admin', 'admin'),
  executive: mk('tt-exec', 'executive'),
  agent: mk('tt-agent', 'agent'),
  partner_owner: mk('tt-partner', 'partner_owner'),
  portalClient: mk('tt-client', 'portal', 'CD-T1'),
  portalSupplier: mk('tt-supplier', 'portal', 'SP-T1'),
  portalOwner: mk('tt-owner', 'portal', 'OW-T1', Object.assign({}, AFTER_MIGRATION, { owner: true })),
  portalOrphan: mk('tt-orphan', 'portal', null),
};

const ALL = KEYS.slice();
const CASES = [
  ['driver', [], 'السواق'],
  ['applicant', ['request'], 'المتقدم'],
  ['operations', ['request', 'approve_shipment', 'finance_read'], 'مسؤول التشغيل'],
  ['ops_mgr', ['request', 'approve_shipment', 'finance_read'], 'مدير التشغيل'],
  ['fleet_mgr', ['request', 'approve_shipment', 'finance_read'], 'مدير الأسطول'],
  ['accountant', ['accountant', 'finance_read', 'accounts'], 'المحاسب'],
  ['acc_mgr', ['accountant', 'finance_read', 'accounts'], 'مدير الحسابات'],
  ['reviewer', ['finance_read', 'accounts'], 'المراجع'],
  ['sales', ['request', 'accounts'], 'المبيعات'],
  ['sales_mgr', ['request', 'accounts'], 'مدير المبيعات'],
  ['data', ['finance_read', 'accounts'], 'البيانات'],
  ['seed', [], 'الحساب البنيوي'],
  ['admin', ALL, 'الأدمن'],
  ['executive', ALL, 'التنفيذي'],
  ['agent', ALL, 'الوكيل'],
  ['partner_owner', ALL, 'الشريك'],
  ['portalOwner', ALL, 'صاحب الحساب (owner:true)'],
  ['portalOrphan', [], 'حساب بوابة من غير طرف'],
];

for (const [k, want, label] of CASES) {
  t('مفاتيح ' + label + ' = ' + (want.length ? want.join(',') : 'مفيش'), () => {
    const got = keysOf(U[k]);
    ok(JSON.stringify(got) === JSON.stringify(want), 'متوقع ' + JSON.stringify(want) + ' · طلع ' + JSON.stringify(got));
  });
}

t('عميل البوابة: request وaccounts بس — مفيش approve_shipment ولا finance_read ولا accountant', () => {
  const got = keysOf(U.portalClient);
  ok(JSON.stringify(got) === JSON.stringify(['request', 'accounts']), 'طلع ' + JSON.stringify(got));
});
t('مورد البوابة: approve_shipment وaccountant وfinance_read زي المصفوفة', () => {
  const p = OT.permsOf(U.portalSupplier);
  ok(p.request === true && p.approve_shipment === true && p.accountant === true && p.finance_read === true, JSON.stringify(p));
});

// ---------- المفتاح اللي بيتسحب: البوابة اللي كان بيحميها بترفض ----------
t('approve_shipment: السواق مرفوض من بوابة الاعتماد', () => {
  ok(OA.shipmentApproval(U.driver).allowed === false, 'السواق لسه معتمد');
});
t('approve_shipment: المتقدم مرفوض', () => {
  ok(OA.shipmentApproval(U.applicant).allowed === false, 'المتقدم لسه معتمد');
});
t('approve_shipment: المحاسب مرفوض (سلطة تشغيل مش حسابات)', () => {
  ok(OA.shipmentApproval(U.accountant).allowed === false, 'المحاسب لسه معتمد');
});
t('approve_shipment: مسؤول التشغيل مقبول (البوابة لسه شغالة)', () => {
  ok(OA.shipmentApproval(U.operations).allowed === true, 'مسؤول التشغيل اتقفل');
});
t('accountant: قيد عربية مرفوض لمسؤول التشغيل', () => {
  let threw = false;
  try { OT.needAccount(U.operations, { p: { code: 'SP-T1', type: 'مورد' } }, 'accountant'); } catch (e) { threw = true; }
  ok(threw === true, 'التشغيل لسه بيسجل قيود');
});
t('accountant: قيد عربية مقبول للمحاسب', () => {
  let threw = false;
  try { OT.needAccount(U.accountant, { p: { code: 'SP-T1', type: 'مورد' } }, 'accountant'); } catch (e) { threw = true; }
  ok(threw === false, 'المحاسب اتقفل من القيود');
});
t('finance_read: سجل التدقيق مرفوض للسواق (شرط portal.js:1176 نفسه)', () => {
  const xa = { p: { code: 'CD-T1', type: 'عميل مباشر' }, perms: { owner: false } };
  const pa = OT.permsForAccount(U.driver, xa);
  const refuses = !(pa.finance_read === true || pa.accountant === true || xa.perms.owner === true);
  ok(refuses === true, 'السواق لسه بيفتح سجل التدقيق: ' + JSON.stringify(pa));
});
t('finance_read: سجل التدقيق مقبول لمسؤول التشغيل', () => {
  const xa = { p: { code: 'CD-T1', type: 'عميل مباشر' }, perms: { owner: false } };
  ok(OT.permsForAccount(U.operations, xa).finance_read === true, 'التشغيل اتقفل من سجل التدقيق');
});
t('accounts: العميل بيشوف أسعاره، السواق لأ', () => {
  ok(OT.permsOf(U.portalClient).accounts === true, 'العميل فقد accounts');
  ok(OT.permsOf(U.driver).accounts === false, 'السواق لسه شايف الفلوس');
});
t('request: المتقدم بيطلب، السواق لأ (زي partyroles.MATRIX)', () => {
  ok(OT.permsOf(U.applicant).request === true, 'المتقدم اتقفل من الطلب');
  ok(OT.permsOf(U.driver).request === false, 'السواق بقى بيطلب');
});

// ---------- إصلاح fallback في partyroles ----------
t('partyroles: roleHas(driver,accounts) بقى false', () => ok(PR.roleHas('driver', 'accounts') === false, 'لسه true'));
t('partyroles: roleHas(client,accounts) لسه true', () => ok(PR.roleHas('client', 'accounts') === true, 'العميل فقد accounts'));
t('partyroles: roleHas(driver,request) لسه false (مفيش انحدار)', () => ok(PR.roleHas('driver', 'request') === false, 'السواق بقى بيطلب'));

// ---------- سكربت التشديد ----------
t('سكربت التشديد بيرفض يشتغل قبل ترحيل الحفاظ على السلوك', () => ok(MIG.canRun(D, OT) === false, 'اشتغل قبل الترحيل'));
D.setSetting('orgteam_principal_migrated', { at: new Date().toISOString(), count: 1, backup: 'x' });
t('بعد الترحيل السكربت بيشتغل', () => ok(MIG.canRun(D, OT) === true, 'لسه مرفوض'));

t('معاينة التشديد: السواق والعميل بيتغيروا، وصاحب الحساب مستثنى', () => {
  const out = MIG.plan(D, OT);
  const byId = new Map(out.change.map((c) => [c.id, c]));
  const drv = byId.get(U.driver.id);
  ok(!!drv, 'السواق مش في قائمة التغيير');
  ok(drv.lose.length === 5 && drv.target.length === 0, 'السواق: ' + JSON.stringify(drv));
  const cli = byId.get(U.portalClient.id);
  ok(!!cli, 'عميل البوابة مش في القائمة');
  ok(cli.lose.includes('approve_shipment') && cli.lose.includes('finance_read') && cli.lose.includes('accountant'), 'العميل: ' + JSON.stringify(cli));
  ok(!byId.has(U.portalOwner.id), 'صاحب الحساب اتحط في القائمة');
  ok(!byId.has(U.admin.id), 'الأدمن اتحط في القائمة');
  ok(out.unclassified.some((x) => x.id === U.portalOrphan.id), 'حساب البوابة بلا طرف ماتسجلش كغامض');
});

t('تطبيق التشديد بيكتب المفاتيح ويحط العلامة', () => {
  const out = MIG.plan(D, OT);
  MIG.apply(D, OT, out);
  const drv = D.db.prepare('SELECT perms FROM users WHERE id=?').get(U.driver.id);
  const p = JSON.parse(drv.perms);
  ok(p.member === true, 'السواق فقد member');
  ok(KEYS.every((k) => p[k] === false), 'السواق لسه فيه مفاتيح: ' + JSON.stringify(p));
  const s = D.getSettings() || {};
  ok(!!(s.orgteam_keys_tightened && s.orgteam_keys_tightened.at), 'العلامة مش موجودة');
  ok(MIG.plan(D, OT).change.length === 0, 'بعد التطبيق لسه فيه تغييرات');
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
