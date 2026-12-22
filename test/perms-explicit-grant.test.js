'use strict';
// ============================================================================
// PERMS-3 — الثلاثة اللي بتتقفل افتراضيًا على الكل: accounts · offers · fleet (٢٢ ديسمبر ٢٠٢٦)
//   node test/perms-explicit-grant.test.js
// قرار محمد: صاحب الحساب كمان محتاج منح صريح. الغياب = ممنوع، مش «افتراضي المصفوفة».
// المرجع: القرار الأصلي 221010687 بند ٥ «الصلاحيات حسب الدور». التصميم التفصيلي (إن
// accounts/offers/fleet هي المنح الصريحة، وإن fleet بيغطي كشف المورد): 5bf4b5db.
// وكمان: حساب بدور مجهول مايعديش على سجل التدقيق (كان بياخد owner:true بالغلط).
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-xg');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const PR = require('../partyroles');
const OT = require('../orgteam');
const PT = require('../portal');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('✓ ' + label); } catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const THREE = ['accounts', 'offers', 'fleet'];

// ---------- ١) بلا منح = ممنوع، لكل دور طرف ----------
for (const role of ['client', 'supplier', 'owner', 'agent', 'broker']) {
  t('بلا منح: ' + role + ' ممنوع من الثلاثة', () => {
    const p = PR.permsFor(role, {});
    for (const k of THREE) ok(p[k] === false, role + '.' + k + ' = ' + p[k]);
  });
}
// ---------- ٢) بمنح = مسموح، في حدود المصفوفة ----------
const GRANT = {
  client: { accounts: true, offers: true, fleet: false },   // المصفوفة: العميل مايضيفش عربيات
  supplier: { accounts: true, offers: false, fleet: true }, // المورد مايختارش عرض سعر
  owner: { accounts: true, offers: false, fleet: true },
  agent: { accounts: true, offers: true, fleet: true },
  broker: { accounts: true, offers: true, fleet: false },
};
for (const role of Object.keys(GRANT)) {
  t('بمنح: ' + role + ' = ' + JSON.stringify(GRANT[role]), () => {
    const p = PR.permsFor(role, { accounts: true, offers: true, fleet: true });
    for (const k of THREE) ok(p[k] === GRANT[role][k], role + '.' + k + ' = ' + p[k] + ' متوقع ' + GRANT[role][k]);
  });
}
// ---------- ٣) الموظف زي ما هو: منح صريح برضه ----------
t('الموظف (member): بلا منح ممنوع، وبمنح مسموح', () => {
  const off = PR.permsFor('client', { member: true, request: true });
  ok(off.offers === false && off.accounts === false && off.request === true, JSON.stringify(off));
  const on = PR.permsFor('client', { member: true, request: true, offers: true });
  ok(on.offers === true, 'المنح الصريح للموظف ماتحترمش');
});
// ---------- ٤) الدور المجهول وسجل التدقيق ----------
t('دور مجهول: owner=false (وده اللي كان بيفتح سجل التدقيق)', () => {
  const p = PR.permsFor('auditor_x', {});
  ok(p.owner === false, 'owner لسه true');
  ok(p.accounts === false && p.offers === false && p.fleet === false, JSON.stringify(p));
});
t('حساب بدور مجهول يحاول يقرا سجل التدقيق → مرفوض', () => {
  // نفس شرط portal.js:1174-1176 بالحرف
  D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-XG','عميل تجريبي','عميل مباشر')").run();
  const u = { id: 1, username: 'xg-unknown', role: 'portal', party: 'CD-XG', perms: null };
  const xa = { p: { code: 'CD-XG', type: 'عميل مباشر' }, perms: PT.permsOf(u) };
  const ro = OT.accountRole(xa);
  const pa = OT.permsForAccount(u, xa);
  const refused = (ro !== 'agent' && ro !== 'owner') || (!(pa.finance_read === true || pa.accountant === true || xa.perms.owner === true));
  ok(refused === true, 'القراءة عدت: ' + JSON.stringify({ ro, pa: pa.finance_read, owner: xa.perms.owner }));
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
