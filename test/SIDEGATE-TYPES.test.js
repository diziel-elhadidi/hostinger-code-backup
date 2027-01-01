'use strict';
// test/SIDEGATE-TYPES.test.js — ٣٠/١٢/٢٠٢٦
// العيب: قوايم البوابة في server.js كانت بتقفل شاشات المالك/الوكيل/السواق/المورد
//   قبل ما الطلب يوصل للموديول، رغم إن الحسابات دي role='portal' أو 'driver'.
// الإصلاح: sidegate.js — النوع من الداتا، والخريطة شاشة → أنواع.
// التيست بيحقن قاعدة وهمية في require.cache عشان يبقى حتمي (زي باقي تيستات الريبو).
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };

// قاعدة وهمية: كل جدول مصفوفة صفوف، والاستعلام بيتم بالبحث البسيط
const DATA = {
  truck_owner_links: [{ owner_party: 'OW-001', status: 'نشط' }, { owner_party: 'OW-009', status: 'موقوف' }],
  parties: [{ code: 'OW-001', type: 'مالك فرد' }, { code: 'OW-009', type: 'مالك فرد' }, { code: 'CD-001', type: 'عميل مباشر' }, { code: 'SP-004', type: 'مورد' }, { code: 'SU-001', type: 'مورد' }],
  agents: [{ own_party: 'SU-001', user_id: 535 }],
  drivers: [{ code: 'DR-001', user_id: 588 }],
};
const fakeDb = { db: { prepare(sql) {
  return { get(...args) {
    const t = (sql.match(/FROM\s+(\w+)/) || [])[1];
    const rows = DATA[t] || [];
    return rows.find((r) => {
      const conds = sql.split('WHERE')[1] || '';
      const parts = conds.split(/AND|OR/).map((x) => x.trim()).filter(Boolean);
      return parts.every((c, i) => { const col = (c.match(/^(\w+)\s*=/) || [])[1]; return !col || String(r[col]) === String(args[i]); });
    });
  } };
} } };
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakeDb, children: [], paths: [] };
const SG = require('../sidegate');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');

// ١) متوصّل قبل قوايم الأدوار
ok(/const _sideOk = require\('\.\/sidegate'\)\.allow/.test(SRC), '١) sidegate متستدعى في السيرفر');
ok(SRC.indexOf("require('./sidegate').allow") < SRC.indexOf("if (!_sideOk && u.role === PT.ROLE"), '٢) النداء قبل قايمة البوابة');
ok(/if \(!_sideOk && u\.role === DR\.ROLE/.test(SRC) && /if \(!_sideOk && u\.role === AG\.ROLE/.test(SRC), '٣) السواق والوكيل بقوا يعدّوا من نفس البوابة');

// ٤) الخريطة المتفق عليها
const M = SG.MAP; const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
ok(eq(M['maint-orders'], ['owner', 'agent']), '٤) maint-orders = مالك + وكيل');
ok(eq(M['truck-maint'], ['owner', 'driver']), '٥) truck-maint = مالك + سواق');
ok(eq(M['workshop-quotes'], ['owner', 'supplier']), '٦) workshop-quotes = مالك + مورد');
ok(eq(M['workorders'], ['owner']), '٧) workorders = مالك');
ok(eq(M['insure-renewals'], ['owner']), '٨) insure-renewals = مالك');
ok(eq(M['truck-money'], ['owner', 'agent']), '٩) truck-money = مالك + وكيل');
ok(eq(M['agent-wa'], ['agent']), '١٠) agent-wa = وكيل');
ok(eq(M['operations'], ['driver']), '١١) operations = سواق');

// ١٢) الأنواع من الداتا (قاعدة وهمية)
ok(SG.kindOf({ id: 1, party: 'OW-001', role: 'portal' }) === 'owner', '١٢) ربط نشط ⇒ مالك');
ok(SG.kindOf({ id: 2, party: 'OW-009', role: 'portal' }) === 'owner', '١٣) OW-% بلا ربط نشط ⇒ مالك برضه (fallback)');
ok(SG.kindOf({ id: 535, party: 'SU-001', role: 'portal' }) === 'agent', '١٤) صف agents ⇒ وكيل');
ok(SG.kindOf({ id: 588, party: 'DR-001', role: 'driver' }) === 'driver', '١٥) صف drivers ⇒ سواق');
ok(SG.kindOf({ id: 3, party: 'CD-001', role: 'portal' }) === 'client', '١٦) طرف عميل ⇒ عميل');
ok(SG.kindOf({ id: 4, party: 'SP-004', role: 'portal' }) === 'supplier', '١٧) طرف مورد ⇒ مورد');

// ١٨) العكسي
ok(SG.allow('maint-orders', { id: 1, party: 'OW-001' }) === true, '١٨) المالك يفتح maint-orders');
ok(SG.allow('agent-wa', { id: 1, party: 'OW-001' }) === false, '١٩) المالك مقفول على agent-wa');
ok(SG.allow('operations', { id: 1, party: 'OW-001' }) === false, '٢٠) المالك مقفول على operations');
ok(SG.allow('portal', { id: 3, party: 'CD-001' }) === true, '٢١) العميل يفتح portal');
ok(SG.allow('maint-orders', { id: 3, party: 'CD-001' }) === false, '٢٢) العميل مقفول على maint-orders');

console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
