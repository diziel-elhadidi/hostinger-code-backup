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
console.log('✓ permtable OK');
