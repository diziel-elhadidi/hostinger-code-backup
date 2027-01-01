'use strict';
// test/credit-notes-silent-skip.test.cjs — بند CREDIT-NOTES-SILENT-SKIP (بند ٧٣) — كوميت 4ee0661.
// العيب: إشعارات الدائن كانت مكتوبة ومش موصولة بأي مسار، وجدولها مش موجود على برود.
// الإثبات: الموديول موصول بمسار فعلي + جدوله بيتعمل عند الإقلاع.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const ROOT = path.join(__dirname, '..');
const read = (f) => { try { return fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch (e) { return ''; } };
const server = read('server.js');
const caproom = read('caproom.js');
ok(/creditnotes['"]\)\.ensure\(\)/.test(server), 'server.js بينادي creditnotes.ensure() عند الإقلاع (الجدول بيتعمل)', '');
ok(/optReq\('\.\/creditnotes\.js'\)/.test(server) && /EXT_CN/.test(server), 'إشعارات الدائن موصولة بطبقة المسارات في server.js (EXT_CN)', '');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cn-wired-'));
process.env.DATA_DIR = dir; process.env.NODE_ENV = 'test';
try { const ep = require.resolve('../envguard'); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve('../procsafe'); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
const D = require('../db');
const CN = require('../creditnotes');
ok(typeof CN.route === 'function', 'الموديول بيصدّر مسار (route)', typeof CN.route);
ok(typeof CN.ensure === 'function', 'الموديول بيصدّر ensure (بيعمل جدوله)', typeof CN.ensure);
try { CN.ensure(); } catch (e) { }
const t = D.db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='credit_notes'").get();
ok(!!t, 'جدول credit_notes موجود بعد ensure (مش بيتبلع بصمت)', t && t.name);
console.log('\n' + pass + ' ok · ' + fail + ' bad');
process.exit(fail ? 1 : 0);
