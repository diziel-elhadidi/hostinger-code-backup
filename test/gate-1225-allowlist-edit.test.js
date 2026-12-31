'use strict';
// test/gate-1225-allowlist-edit.test.js — قرار محمد ٢٥ ديسمبر: قايمة الاستثناء بتتعدّل بحساب محمد بالاسم بس
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };
const DIR = path.join(os.homedir(), '.dz-test-gate-allow-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { } } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const W = require(path.join(ROOT, 'warngate'));
const GO = require(path.join(ROOT, 'gateoverride'));

ok(Array.isArray(W.OWNER_NAMES) && W.OWNER_NAMES.indexOf('melhadidi') > -1 && W.OWNER_NAMES.indexOf('elhadidi') > -1, 'القايمة فيها حسابَي محمد الاتنين', W.OWNER_NAMES);
ok(W.canEditGateAllowlist({ username: 'melhadidi' }) === true, 'محمد (melhadidi) بيقدر يعدّل القايمة');
ok(W.canEditGateAllowlist({ username: 'elhadidi' }) === true, 'محمد (elhadidi) بيقدر يعدّل القايمة');
ok(W.canEditGateAllowlist({ username: 'some.admin', role: 'admin' }) === false, 'أدمن تاني مش بيقدر يعدّل القايمة — مفيش دور');
ok(W.canEditGateAllowlist({ username: 'random.user' }) === false, 'مستخدم عادي مش بيقدر يعدّل');
let threw = null;
try { GO.grant({ actor: { username: 'some.admin', role: 'admin' }, username: 'some.admin', reason: 'عايز أعدي البوابة' }); } catch (e) { threw = e; }
ok(!!threw && threw.status === 403, 'المنح من أدمن غير محمد بيترفض 403', threw && (threw.message + '|' + threw.status));
ok(!/isOwner/.test(require('node:fs').readFileSync(path.join(ROOT, 'gateoverride.js'), 'utf8')), 'caps.isOwner مش موجود في gateoverride.js خالص');
console.log('\ngate-1225-allowlist-edit: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
