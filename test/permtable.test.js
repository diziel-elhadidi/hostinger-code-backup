'use strict';
// بند ٥٧ مرحلة ١: الجدول الواحد — القيم ثابتة بالحرف (من غير قاعدة ولا سيرفر)
const assert = require('node:assert');
const T = require('../permtable'), R = require('../roles'), M = require('../moneyroles');
assert.deepStrictEqual(R.BASE, ['admin', 'executive', 'sales', 'operations', 'accountant', 'fin_mgr', 'data']);
assert.deepStrictEqual(R.LEAD, { sales_mgr: 'sales', ops_mgr: 'operations', acc_mgr: 'accountant', fleet_mgr: 'data' });
assert.deepStrictEqual([R.EXT, R.NAMED], [['portal', 'driver', 'agent'], ['reviewer']]);
assert.deepStrictEqual(M.APPROVE, ['admin', 'acc_mgr', 'fin_mgr']);
assert.deepStrictEqual(M.TRANSFER_SEE, ['admin', 'executive', 'accountant', 'acc_mgr', 'operations', 'ops_mgr']);
for (const k of Object.keys(T.MONEY)) assert.strictEqual(M[k], T.MONEY[k], k);
assert.deepStrictEqual(Object.keys(T.IT.SECTIONS), ['backup', 'actlog', 'import', 'demo', 'settings', 'mail', 'defects', 'health']);
// المرحلة التانية: كل دالة = الشرط القديم المكتوب بالاسم، لكل دور
const OLD = {
  users_admin: ["admin"],
  screens_all: ["admin"],
  reset_2fa: ["admin"],
  restore_deleted: ["admin"],
  ops_approve_admin: ["admin"],
  ops_approve_exec: ["executive"],
  money_boss: ["admin"],
  money_boss_lead: ["accountant"],
  acct_approve: ["admin", "accountant"],
  approve_sales_lead: ["sales"],
  approve_ops_lead: ["operations"],
  approve_data_lead: ["data"],
  pay_channel_toggle: ["admin"],
  credit_limit: ["admin", "executive", "acc_mgr", "accountant"],
  payroll_void: ["admin"],
  it_sections: ["admin"],
  owner_base: ["admin"],
  backup: ["admin"],
  doc_delete: ["admin"],
  face_approve: ["admin"],
  require_2fa: ["admin"],
  see_fin_extra: ["acc_mgr"],
  hide_client_records: ["accountant"],
};
assert.deepStrictEqual(Object.keys(T.GATES).sort(), Object.keys(OLD).sort());
const ALL = [...R.BASE, ...Object.keys(R.LEAD), ...R.EXT, ...R.NAMED, '', 'Admin', ' admin', 'xyz', undefined, null];
for (const [g, list] of Object.entries(OLD)) for (const r of ALL) assert.strictEqual(T.is(g, r), list.some((x) => x === r), g + ' ' + r);
const fs = require('node:fs'), path = require('node:path'), used = new Set();
for (const f of fs.readdirSync(path.join(__dirname, '..'))) if (f.endsWith('.js')) for (const m of fs.readFileSync(path.join(__dirname, '..', f), 'utf8').matchAll(/roleIs\('([a-z0-9_]+)'/g)) used.add(m[1]);
assert.deepStrictEqual([...used].sort(), Object.keys(T.GATES).sort(), 'كل اسم مستعمل موجود في الجدول والعكس');
console.log('✓ permtable OK');
