'use strict';
// test/move-gate.test.js — بند MOVE-GATE
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const DIR = fs.mkdtempSync(path.join(os.homedir(), 'dz-test-movegate-'));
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
ok(typeof P.guardMove === 'function', 'حارس التحرك (guardMove) موجود', typeof P.guardMove);
ok(typeof P.checkMove === 'function' && typeof P.moveMode === 'function', 'فحص التحرك والوضع موجودين', [typeof P.checkMove, typeof P.moveMode]);
ok(Array.isArray(P.MODES) && P.MODES.length > 0, 'أوضاع البوابة معلنة', P.MODES);
let r = null, err = null;
try { r = P.guardMove('OP-NOT-THERE', { name: 'tester' }, {}, { maps: { ops: new Map() } }); } catch (e) { err = e; }
ok(!!r || !!err, 'الحارس بيرجّع قرار أو بيرمي خطأ مفهوم', r ? 'decision' : String(err && err.message).slice(0, 60));
if (r) {
  ok(typeof r.ok === 'boolean', 'القرار بيرجّع ok منطقي', r.ok);
  ok(!!(r.mode || r.why), 'القرار بيقول الوضع أو السبب', r.mode || r.why);
} else {
  ok(/نقلة|operation|موجود/i.test(String(err && err.message)), 'الخطأ بيشرح السبب (نقلة غير موجودة)', String(err && err.message).slice(0, 80));
}
ok(P.MODES.includes('off') && P.MODES.includes('block'), 'الوضعين off وblock معرّفين', P.MODES);
console.log('\n' + (fails ? 'FAIL ' + fails : 'OK move-gate'));
process.exit(fails ? 1 : 0);
