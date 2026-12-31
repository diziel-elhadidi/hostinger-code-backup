'use strict';
// test/deliver-gate.test.js — بند DELIVER-GATE
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-delivergate-'));
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try {
  const ep = require.resolve('../envguard');
  require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {},
    drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }),
  } };
} catch (e) {}
let fails = 0;
const ok = (c, l, x) => { if (c) console.log('✓ ' + l); else { fails++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
let P = null;
try { P = require('../paygate'); } catch (e) { console.log('✗ paygate.js مش موجود: ' + e.message); process.exit(1); }
ok(typeof P.guard === 'function', 'حارس بوابة الدفع (guard) موجود', typeof P.guard);
ok(typeof P.check === 'function' && typeof P.mode === 'function', 'الفحص والوضع موجودين', [typeof P.check, typeof P.mode]);
ok(Array.isArray(P.MODES) && P.MODES.length > 0, 'أوضاع البوابة معلنة', P.MODES);
const m = P.mode();
ok(P.MODES.includes(m), 'الوضع الحالي واحد من الأوضاع المعلنة', m);
const comp = { maps: { ops: new Map() } };
const r = P.guard('OP-NOT-THERE', { name: 'tester' }, {}, comp);
ok(!!r && typeof r.ok === 'boolean', 'القرار بيرجّع ok منطقي', r && r.ok);
ok(!!r && !!(r.why || r.mode), 'القرار بيقول السبب أو الوضع', r && (r.why || r.mode));
const c = P.check('OP-NOT-THERE', comp);
ok(!!c && typeof c.ok === 'boolean', 'الفحص بيرجّع قرار منطقي', c && c.ok);
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK deliver-gate'));
process.exit(fails ? 1 : 0);
