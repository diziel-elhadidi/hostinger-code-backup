'use strict';
// ============================================================================
// PERMS-1 / PERMS-5 — جرد الأدوار، و«الدور اللي مش معروف = صفر صلاحية» (٢٢ ديسمبر ٢٠٢٦)
//   node test/permissions-inventory.test.js
// قيم الأدوار تحت منقولة من برود (٢٦٢ حساب، ١٨ قيمة دور). كل قيمة لازم يكون لها صف،
// المرجع: القرار الأصلي 221010687 بند ٥. التصميم: 9f8a8937 (الدور المجهول = صفر صلاحية)
// و5bf4b5db (fleet بقى منح صريح).
// وأي قيمة مش في القايمة لازم تطلع بصفر مفاتيح — مش «عميل» بالافتراضي.
// ============================================================================
const path = require('node:path');
const fs = require('node:fs');
const DIR = path.join(__dirname, '..', '.testdata-inv');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = { id: egPath, filename: egPath, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } };

const D = require('../db');
const OT = require('../orgteam');
const PR = require('../partyroles');
const PT = require('../portal');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); pass++; console.log('✓ ' + label); } catch (e) { fail++; console.log('✗ ' + label + ' — ' + e.message); } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };
const KEYS = ['request', 'approve_shipment', 'accountant', 'finance_read', 'accounts'];
const anyKey = (p) => KEYS.some((k) => p[k] === true);

// قيم الأدوار على برود — منقولة بالأرقام من نسخة قراءة فقط
const PROD_ROLES = {
  driver: 157, portal: 44, admin: 16, applicant: 8, operations: 6, accountant: 5, agent: 5,
  reviewer: 6, sales: 3, ops_mgr: 2, fleet_mgr: 2, data: 2, sales_mgr: 1, acc_mgr: 1,
  executive: 1, partner_owner: 1, client: 1, seed: 1,
};
const mk = (username, role, party, perms) => {
  const id = Number(D.db.prepare("INSERT INTO users(username,name,role,salt,hash,party,perms,active,created_at) VALUES(?,?,?,'s','h',?,?,1,?)")
    .run(username, username, role, party || null, perms === undefined ? null : JSON.stringify(perms), D.now()).lastInsertRowid);
  return D.db.prepare('SELECT * FROM users WHERE id=?').get(id);
};

t('كل قيمة دور موجودة على برود ليها صف في المصفوفة (١٨ قيمة)', () => {
  const missing = Object.keys(PROD_ROLES).filter((r) => r !== 'portal' && !OT.PRINCIPAL_ROLES.includes(r) && !Object.prototype.hasOwnProperty.call(OT.STAFF_KEYS, r));
  ok(missing.length === 0, 'أدوار من غير صف: ' + JSON.stringify(missing));
});
t('مفيش دور في المصفوفة بياخد كل المفاتيح بالغلط غير admin/executive/agent', () => {
  const all = Object.entries(OT.STAFF_KEYS).filter(([, v]) => v === null).map(([k]) => k).sort();
  ok(JSON.stringify(all) === JSON.stringify(['admin', 'agent', 'executive']), 'طلع ' + JSON.stringify(all));
});
t('دور مش معروف في orgteam = صفر مفاتيح', () => {
  for (const r of ['auditor_x', 'intern', 'fin_mgr', '']) ok(anyKey(OT.permsOf(mk('inv-' + (r || 'empty'), r))) === false, 'الدور ' + r + ' أخد مفاتيح');
});
t('دور مش معروف في partyroles = صفر صلاحيات (مش «عميل»)', () => {
  for (const r of ['auditor_x', 'intern', null, undefined, '']) {
    const p = PR.permsFor(r, {});
    ok(anyKey(p) === false, 'الدور ' + String(r) + ' أخد: ' + JSON.stringify(p));
    ok(p.owner === false && p.trusted === false, 'owner/trusted اتفتحوا للدور ' + String(r));
  }
});
t('دور معروف لسه شغال (مفيش انحدار): عميل ومورد ومالك', () => {
  ok(PR.permsFor('client', {}).request === true, 'العميل فقد الطلب');
  ok(PR.permsFor('supplier', { fleet: true }).fleet === true, 'المورد فقد الأسطول حتى بالمنح');
  ok(PR.permsFor('owner', {}).approve_shipment === true, 'المالك فقد الاعتماد');
  ok(PR.permsFor('supplier', {}).fleet === false, 'الأسطول رجع افتراضي بعد PERMS-3');
});
t('حساب بوابة بلا طرف = صفر في البوابة كمان', () => {
  const u = mk('inv-orphan', 'portal', null);
  ok(anyKey(PT.permsOf(u)) === false, 'طلع ' + JSON.stringify(PT.permsOf(u)));
});
t('حساب بوابة على طرف عميل = طلب بس (approve_shipment مقفول)', () => {
  D.db.prepare("INSERT INTO parties(code,name,type) VALUES('CD-INV','عميل تجريبي','عميل مباشر')").run();
  const u = mk('inv-client', 'portal', 'CD-INV');
  const p = PT.permsOf(u);
  ok(p.request === true && p.approve_shipment === false && p.finance_read === false, JSON.stringify(p));
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
