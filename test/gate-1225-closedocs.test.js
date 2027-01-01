'use strict';
// test/gate-1225-closedocs.test.js — قرار محمد ٢٥ ديسمبر ٢٠٢٦ (أمر-٢٧٧): بوابة «closedocs» تحذير مش منع
//   (أ) المنع/التحذير الافتراضي مش من إعداد ولا بيئة   (ب) قيمة SKIP مش بتطفّي ولا بتحوّل
//   (ج) الاستثناء بالاسم: غير المصرّح له ممنوع · محمد مصرّح له
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-gate-closedocs-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const W = require(path.join(ROOT, 'warngate'));
const GO = require(path.join(ROOT, 'gateoverride'));

ok(W.NAMES.indexOf('closedocs') > -1, 'البند closedocs موجود في قايمة البوابات');
ok(W.mode('closedocs') === 'warn', 'الوضع الافتراضي warn — من غير إعداد ولا بيئة', W.mode('closedocs'));
process.env.CLOSEDOCS_GATE_MODE = 'skip';
ok(W.mode('closedocs') === 'warn', 'قيمة SKIP مش بتطفّي البوابة ولا بتحوّلها', W.mode('closedocs'));
delete process.env.CLOSEDOCS_GATE_MODE;
const r = W.gate('closedocs', true, 'T-1', {});
ok(r.ok === true && r.would_block === true && r.mode === 'warn', 'البند تحذير: بيسجل ومش بيمنع', JSON.stringify(r));
ok(W.count('closedocs') >= 1, 'التحذير اتسجل في dz_closedocs_warn', W.count('closedocs'));
ok(GO.has({ username: 'someone.random' }) === false, 'غير المصرّح له ممنوع من الاستثناء');
// GATE-1225-SEED: الاستثناء بقى منح مسجّل في جدول caps (قرار ٢٥ ديسمبر — بالاسم مش بالدور).
//   التيست القديم كان بيفترض إن محمد مصرّح تلقائيًا؛ الحساب melhadidi93@gmail.com متعطّل ومستبعد (paygateauth.js:10).
try { require(path.join(ROOT, 'caps')).grant({ subject: 'melhadidi', cap: GO.CAP, by: 'test', note: 'seed' }); } catch (e) { }
ok(GO.has({ username: 'melhadidi' }) === true, 'محمد مصرّح له بالاسم في القايمة (منح مسجّل في caps)');
console.log('\ngate-1225-closedocs: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
