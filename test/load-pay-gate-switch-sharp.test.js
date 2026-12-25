'use strict';
// load-pay-gate-switch-sharp.test.js — LOAD-PAY-GATE-SWITCH
// بوابة التحميل قبل الدفع: الافتراضي «منع» (block) مش «تحذير»، والمفتاح بيتقرا من الإعدادات، وأي قيمة غلط بترجع للافتراضي.
const path = require('node:path'), fs = require('node:fs'), os = require('node:os');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const DIR = path.join(os.homedir(), '.dz-test-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
const D = require(path.join(ROOT, 'db'));
delete process.env.LOAD_PAY_GATE_MODE; delete process.env.MOVE_PAY_GATE_MODE;
const P = require(path.join(ROOT, 'paygate'));
const nap = () => { const t = Date.now() + 1100; while (Date.now() < t) { } };
const set = (k, v) => { try { D.setSetting(k, v, 'test'); } catch (e) { D.db.prepare('INSERT INTO settings(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').run(k, JSON.stringify(v)); try { D.bump(); } catch (x) { } } nap(); };
ok(P.DEF_MODE === 'block', 'الافتراضي «منع» مش «تحذير»', P.DEF_MODE);
ok(JSON.stringify(P.MODES) === JSON.stringify(['warn', 'block', 'off']), 'الأوضاع التلاتة: تحذير · منع · مقفول', P.MODES);
ok(P.KEY === 'load_pay_gate_mode' && P.MOVE_KEY === 'move_pay_gate_mode', 'مفتاح التحميل ومفتاح التحرك منفصلين', [P.KEY, P.MOVE_KEY]);
ok(P.mode() === 'block', 'من غير إعداد: بوابة التحميل بتمنع', P.mode());
ok(P.moveMode() === 'block', 'ومن غير إعداد: بوابة التحرك بتمنع', P.moveMode());
set('load_pay_gate_mode', 'warn');
ok(P.mode() === 'warn', 'المفتاح بيغيّر الوضع لتحذير', P.mode());
set('load_pay_gate_mode', 'nonsense');
ok(P.mode() === 'block', 'قيمة غير معروفة بترجع للافتراضي «منع»', P.mode());
set('move_pay_gate_mode', 'off');
ok(P.moveMode() === 'off', 'مفتاح التحرك بيشتغل لوحده (off)', P.moveMode());
ok(P.mode() === 'block', 'ومايأثرش على بوابة التحميل', P.mode());
console.log('\n' + pass + ' ✓ / ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
