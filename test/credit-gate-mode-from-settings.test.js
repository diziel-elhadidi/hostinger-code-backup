'use strict';
// ============================================================================
// CREDIT-GATE-MODE-FROM-SETTINGS
//   node test/credit-gate-mode-from-settings.test.js
// العيب: credit-gate.js كان بيقرا process.env.CREDIT_GATE_MODE بس، والمفتاح
//   credit_gate_mode موجود في الإعدادات (server.js:3822/4063) وبيتحفظ فعلًا.
//   يعني تغيير وضع البوابة من الشاشة ماكانش بيأثر فيها.
// المطلوب: الإعدادات أولًا، والبيئة fallback، وأي قيمة غير معروفة ⇒ block.
// ============================================================================
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const DIR = path.join(os.homedir(), '.dz-test-creditgatemode');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };

const D = require('../db');
const CG = require('../credit-gate');
const setMode = (v) => { D.setSetting('credit_gate_mode', v, 'test'); };   // setSetting بيزوّد الإصدار ⇒ كاش الإعدادات بيتحدّث
const clearMode = () => { D.db.prepare("DELETE FROM settings WHERE k='credit_gate_mode'").run(); D.setSetting('__bump', String(Date.now()), 'test'); };
delete process.env.CREDIT_GATE_MODE;

setMode('warn');  ok(CG.mode() === 'warn',  'credit_gate_mode=warn في الإعدادات ⇒ mode()=warn (كان بيرجّع block قبل الإصلاح)');
setMode('off');   ok(CG.mode() === 'off',   'credit_gate_mode=off ⇒ mode()=off');
setMode('block'); ok(CG.mode() === 'block', 'credit_gate_mode=block ⇒ mode()=block');

setMode('كلام غلط'); delete process.env.CREDIT_GATE_MODE;
ok(CG.mode() === 'block', 'قيمة غير معروفة في الإعدادات ومفيش بيئة ⇒ block (فشل مغلق)');

clearMode(); process.env.CREDIT_GATE_MODE = 'warn';
ok(CG.mode() === 'warn', 'مفيش إعداد + CREDIT_GATE_MODE=warn في البيئة ⇒ warn (البيئة fallback)');

setMode('off'); process.env.CREDIT_GATE_MODE = 'block';
ok(CG.mode() === 'off', 'الإعداد بيكسب على البيئة (off مش block)');

delete process.env.CREDIT_GATE_MODE; clearMode();
ok(CG.mode() === 'block', 'مفيش إعداد ومفيش بيئة ⇒ block (الافتراضي)');

console.log('\n' + (fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح'));
process.exit(fail ? 1 : 0);
