'use strict';
// ============================================================================
// ORGTEAM-ROLEKEYS — مفاتيح كل دور من دوره (٢٢ ديسمبر ٢٠٢٦)
//   node test/orgteam-rolekeys.test.js
// قاعدة واحدة: الدور بيحدد المفاتيح، والغياب معناه «مفيش». كل دور في الجدول له فحص،
// وكل مفتاح بيتسحب له فحص بيوري البوابة اللي كان بيحميها بترفض.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata-rk');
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

let pass = 0, fail = 0;
const t = (label, fn) => {
  try { fn(); pass++; console.log('✓ ' + label); }
  catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); }
};
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];
const keysOf = (u) => KEYS.filter((k) => OT.permsOf(u)[k] === true);
const ALL = KEYS.slice();

// نفس شكل برود: أغلب الحسابات perms = null
const mk = (username, role, party, perms) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?,'s','h',?,?,1,?)")
    .run(username, username, role, party || null, perms === undefined ? null : JSON.stringify(perms), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};
const mkParty = (code, type) => D.db.prepare('INSERT INTO parties(code,name,type) VALUES(?,?,?)').run(code, code, type);
mkParty('CD-RK', 'عميل مباشر');
mkParty('SP-RK', 'مورد');
mkParty('OW-RK', 'مالك فرد');

const U = {};
for (const r of ['driver', 'applicant', 'operations', 'ops_mgr', 'fleet_mgr', 'accountant', 'acc_mgr', 'reviewer', 'sales', 'sales_mgr', 'data', 'seed', 'admin', 'executive', 'agent', 'partner_owner']) U[r] = mk('rk-' + r, r);
U.client = mk('rk-client', 'client');
U.portalClient = mk('rk-pclient', 'portal', 'CD-RK');
U.portalSupplier = mk('rk-psupplier', 'portal', 'SP-RK');
U.portalOwner = mk('rk-powner', 'portal', 'OW-RK', { owner: true });
U.portalOrphan = mk('rk-orphan', 'portal', null);
U.unknownRole = mk('rk-unknown', 'auditor_x');
U.portalClientGranted = mk('rk-pclient2', 'portal', 'CD-RK', { accounts: true });

const CASES = [
  ['driver', [], 'السواق — ولا مفتاح'],
  ['applicant', ['request'], 'المتقدم — request بس'],
  ['operations', ['request', 'approve_shipment', 'finance_read'], 'مسؤول التشغيل'],
  ['ops_mgr', ['request', 'approve_shipment', 'finance_read'], 'مدير التشغيل'],
  ['fleet_mgr', ['request', 'approve_shipment', 'finance_read'], 'مدير الأسطول'],
  ['accountant', ['accountant', 'finance_read', 'accounts'], 'المحاسب'],
  ['acc_mgr', ['accountant', 'finance_read', 'accounts'], 'مدير الحسابات'],
  ['reviewer', ['finance_read', 'accounts'], 'المراجع'],
  ['sales', ['request', 'accounts'], 'المبيعات'],
  ['sales_mgr', ['request', 'accounts'], 'مدير المبيعات'],
  ['data', ['finance_read', 'accounts'], 'البيانات'],
  ['seed', [], 'الحساب البنيوي — ولا مفتاح'],
  ['admin', ALL, 'الأدمن — كل حاجة'],
  ['executive', ALL, 'التنفيذي — كل حاجة'],
  ['agent', ALL, 'الوكيل — كل حاجة'],
  ['partner_owner', ALL, 'الشريك — كل حاجة'],
  ['portalOwner', ALL, 'صاحب حساب البوابة (owner:true) — كل حاجة'],
  ['client', ['request', 'accounts'], 'دور client القديم'],
];
for (const [k, want, label] of CASES) {
  t('مفاتيح ' + label, () => {
    const got = keysOf(U[k]);
    ok(JSON.stringify(got) === JSON.stringify(want), 'متوقع ' + JSON.stringify(want) + ' · طلع ' + JSON.stringify(got));
  });
}

// ---------- حساب البوابة: السقف من مصفوفة الدور ----------
// OWN-SCOPE-MONEY (٢٩ ديسمبر ٢٠٢٦، أمر main) بيحل محل قاعدة ١٧ ديسمبر لحساب العميل نفسه:
//   صاحب حساب العميل بيشوف بياناته هو بالملكية ⇒ accounts معاه افتراضيًا،
//   والمفتاح ده بيحكم بيانات غيره/موظفيه المفوَّضين. الموظف (member) والمنع الصريح لسه ممنوعين.
t('عميل بوابة: request + accounts بالملكية (قرار ٢٩ ديسمبر)، والموظف/المنع الصريح ممنوعين', () => {
  const got = keysOf(U.portalClient);
  ok(JSON.stringify(got) === JSON.stringify(['request', 'accounts']), 'طلع ' + JSON.stringify(got));
  ok(JSON.stringify(keysOf(U.portalClientGranted)) === JSON.stringify(['request', 'accounts']), 'المَنح الصريح ماتحترمش');
  const mem = mk('rk-pclient-mem', 'portal', 'CD-RK', { member: true });
  ok(keysOf(mem).indexOf('accounts') < 0, 'الموظف أخد accounts: ' + JSON.stringify(keysOf(mem)));
  const denied = mk('rk-pclient-deny', 'portal', 'CD-RK', { accounts: false });
  ok(keysOf(denied).indexOf('accounts') < 0, 'المنع الصريح ماتحترمش: ' + JSON.stringify(keysOf(denied)));
});
t('مورد بوابة: approve_shipment وaccountant وfinance_read زي المصفوفة', () => {
  const p = OT.permsOf(U.portalSupplier);
  ok(p.request === true && p.approve_shipment === true && p.accountant === true && p.finance_read === true, JSON.stringify(p));
});
t('حساب بوابة بلا طرف → ولا مفتاح (المنع عند الشك)', () => {
  ok(keysOf(U.portalOrphan).length === 0, 'طلع ' + JSON.stringify(keysOf(U.portalOrphan)));
});
t('دور مش معروف → ولا مفتاح (المنع عند الشك)', () => {
  ok(keysOf(U.unknownRole).length === 0, 'طلع ' + JSON.stringify(keysOf(U.unknownRole)));
});
t('عضو فريق بمفاتيح مخزّنة على دور إداري: الدور بيسبق المخزّن', () => {
  const u = mk('rk-member', 'driver', null, { member: true, request: true, approve_shipment: true, finance_read: true });
  ok(keysOf(u).length === 0, 'السواق أخد مفاتيحه المخزّنة: ' + JSON.stringify(keysOf(u)));
});

// ---------- كل مفتاح بيتسحب: البوابة اللي كان بيحميها بترفض ----------
t('approve_shipment: السواق مرفوض من بوابة الاعتماد', () => ok(OA.shipmentApproval(U.driver).allowed === false, 'لسه معتمد'));
t('approve_shipment: المتقدم مرفوض', () => ok(OA.shipmentApproval(U.applicant).allowed === false, 'لسه معتمد'));
t('approve_shipment: المحاسب مرفوض (سلطة تشغيل مش حسابات)', () => ok(OA.shipmentApproval(U.accountant).allowed === false, 'لسه معتمد'));
t('approve_shipment: مسؤول التشغيل مقبول (البوابة لسه شغالة)', () => ok(OA.shipmentApproval(U.operations).allowed === true, 'اتقفل'));
t('accountant: قيد عربية مرفوض لمسؤول التشغيل', () => {
  let threw = false; try { OT.needAccount(U.operations, { p: { code: 'SP-RK', type: 'مورد' } }, 'accountant'); } catch (e) { threw = true; }
  ok(threw === true, 'التشغيل لسه بيسجل قيود');
});
t('accountant: قيد عربية مقبول للمحاسب', () => {
  let threw = false; try { OT.needAccount(U.accountant, { p: { code: 'SP-RK', type: 'مورد' } }, 'accountant'); } catch (e) { threw = true; }
  ok(threw === false, 'المحاسب اتقفل');
});
t('finance_read: سجل التدقيق مرفوض للسواق (نفس شرط portal.js:1176)', () => {
  const xa = { p: { code: 'CD-RK', type: 'عميل مباشر' }, perms: { owner: false } };
  const pa = OT.permsForAccount(U.driver, xa);
  ok(!(pa.finance_read === true || pa.accountant === true || xa.perms.owner === true), 'السواق لسه بيفتحه');
});
t('finance_read: سجل التدقيق مقبول لمسؤول التشغيل', () => {
  const xa = { p: { code: 'CD-RK', type: 'عميل مباشر' }, perms: { owner: false } };
  ok(OT.permsForAccount(U.operations, xa).finance_read === true, 'التشغيل اتقفل');
});
t('request: المتقدم بيطلب، السواق لأ (زي partyroles.MATRIX)', () => {
  ok(OT.permsOf(U.applicant).request === true, 'المتقدم اتقفل');
  ok(OT.permsOf(U.driver).request === false, 'السواق بقى بيطلب');
});
t('accounts: السواق لأ، المبيعات أيوه', () => {
  ok(OT.permsOf(U.driver).accounts === false, 'السواق لسه شايف الفلوس');
  ok(OT.permsOf(U.sales).accounts === true, 'المبيعات فقدت الأسعار');
});

// ---------- partyroles: الـfallback ----------
t('partyroles: roleHas(driver,accounts) بقى false', () => ok(PR.roleHas('driver', 'accounts') === false, 'لسه true'));
t('partyroles: roleHas(client,accounts) لسه true', () => ok(PR.roleHas('client', 'accounts') === true, 'العميل فقدها'));
t('partyroles: roleHas(driver,request) لسه false (مفيش انحدار)', () => ok(PR.roleHas('driver', 'request') === false, 'السواق بقى بيطلب'));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
