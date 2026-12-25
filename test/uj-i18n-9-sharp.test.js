'use strict';
// test/uj-i18n-9-sharp.test.js — UJ-I18N-9: لغة المستخدم المفضلة
// اللغة بتتقرا من prefs.lang المحفوظ على الحساب، والإنجليزي بس لما تكون 'en'، والعربي افتراضي
const fs = require('node:fs'), path = require('node:path'), Module = require('node:module');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };
const DIR = '/home/sandbox/dz-test-i18n9-' + process.pid;
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
function stub(f, ex) { try { const p = require.resolve(path.join(ROOT, f)); const m = new Module(p); m.filename = p; m.loaded = true; m.exports = ex; require.cache[p] = m; } catch (e) { } }
stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'X', assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => true, testAllowOn: () => true, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
stub('procsafe', { alert: () => { }, note: () => { }, warn: () => { }, install: () => { } });

const M = require(path.join(ROOT, 'mail'));
ok('موديول البريد فيه قارئ اللغة', typeof M.langOf === 'function');
ok('افتراضي عربي لما مفيش تفضيل', M.langOf({}) === 'ar');
ok('تفضيل en بيرجع إنجليزي', M.langOf({ prefs: JSON.stringify({ lang: 'en' }) }) === 'en');
ok('تفضيل ar بيرجع عربي', M.langOf({ prefs: JSON.stringify({ lang: 'ar' }) }) === 'ar');
ok('قيمة غريبة بترجع عربي (مش بتكسر)', M.langOf({ prefs: JSON.stringify({ lang: 'fr' }) }) === 'ar');
ok('prefs مش JSON بترجع عربي', M.langOf({ prefs: 'not-json' }) === 'ar');
ok('حساب من غير prefs بترجع عربي', M.langOf(null) === 'ar');

const names = fs.readFileSync(path.join(ROOT, 'names.js'), 'utf8');
ok('عرض الاسم بيتبع نفس التفضيل', /prefs/.test(names) && /lang/.test(names));

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
process.exit(fail ? 1 : 0);
