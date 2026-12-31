'use strict';
// test/uj-roles-allows.test.js — بند UJ-ROLES-ALLOWS
// المشكلة: roles.allows مش موجودة في roles.js على برود → server.js بيناديها في قرار الأقساط
// فبيرمي TypeError = 500 على POST /api/offers/<code>/installment-decision.
// التيست مستقل عن أي هارنس مساعد (باش ما يتأثرش بتغيُّر توقيع ok بين الكوميتات).
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-roles-allows-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let R = null;
try { R = require('../roles'); } catch (e) { console.log('✗ roles.js مش بيتحمّل: ' + e.message); process.exit(1); }

ok(typeof R.allows === 'function', 'roles.allows موجودة وبتتصدّر كدالة', typeof R.allows);
ok(typeof R.gateRole === 'function', 'gateRole بتتصدّر', typeof R.gateRole);
ok(typeof R.gateOn === 'function', 'gateOn بتتصدّر', typeof R.gateOn);

if (typeof R.allows === 'function') {
  const def = { read: ['client'], update: ['ops'] };
  const client = { role: 'client', role_full: 'client' };
  ok(R.allows(client, def, 'read') === true, 'دور العميل مسموح بالعرض (دوره في قايمة read)', R.allows(client, def, 'read'));
  ok(R.allows(client, def, 'update') === false, 'نفس الدور ممنوع من التعديل', R.allows(client, def, 'update'));
  ok(R.allows(client, def, 'create') === false, 'فعل مالوش منحة (create) بيرجع false مش بيرمي', R.allows(client, def, 'create'));
  ok(R.allows(null, def, 'read') === false, 'مستخدم فاضي بيرجع false مش استثناء', R.allows(null, def, 'read'));
  ok(R.allows(client, null, 'read') === false, 'تعريف كيان فاضي بيرجع false مش استثناء', R.allows(client, null, 'read'));
}
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK roles-allows'));
process.exit(fails ? 1 : 0);
