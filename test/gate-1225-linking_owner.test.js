'use strict';
// test/gate-1225-linking_owner.test.js — قرار محمد ٢٥ ديسمبر ٢٠٢٦ (أمر-٢٧٧): بوابة «linking_owner» منع افتراضي
//   (أ) المنع/التحذير الافتراضي مش من إعداد ولا بيئة   (ب) قيمة SKIP مش بتطفّي ولا بتحوّل
//   (ج) الاستثناء بالاسم: غير المصرّح له ممنوع · محمد مصرّح له
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-gate-linking_owner-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const W = require(path.join(ROOT, 'warngate'));
const GO = require(path.join(ROOT, 'gateoverride'));

ok(W.NAMES.indexOf('linking_owner') > -1, 'البند linking_owner موجود في قايمة البوابات');
ok(W.mode('linking_owner') === 'block', 'الوضع الافتراضي block — من غير إعداد ولا بيئة', W.mode('linking_owner'));
process.env.LINKING_OWNER_GATE_MODE = 'skip';
ok(W.mode('linking_owner') === 'block', 'قيمة SKIP مش بتطفّي البوابة ولا بتحوّلها', W.mode('linking_owner'));
delete process.env.LINKING_OWNER_GATE_MODE;
const r = W.gate('linking_owner', true, 'T-1', {});
ok(r.ok === false && r.mode === 'block', 'الحالة اللي كانت هتترفض بتتمنع (block)', JSON.stringify(r));
ok(GO.has({ username: 'someone.random' }) === false, 'غير المصرّح له ممنوع من الاستثناء');
// GATE-1225-SEED: الاستثناء بقى منح مسجّل في جدول caps (قرار ٢٥ ديسمبر — بالاسم مش بالدور).
//   التيست القديم كان بيفترض إن محمد مصرّح تلقائيًا؛ الحساب melhadidi93@gmail.com متعطّل ومستبعد (paygateauth.js:10).
try { require(path.join(ROOT, 'caps')).grant({ subject: 'melhadidi', cap: GO.CAP, by: 'test', note: 'seed' }); } catch (e) { }
ok(GO.has({ username: 'melhadidi' }) === true, 'محمد مصرّح له بالاسم في القايمة (منح مسجّل في caps)');
console.log('\ngate-1225-linking_owner: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
