'use strict';
// uj-rf-2-sharp.test.js — UJ-RF-2 «كود مُصدر من الشركة»: كود لكل حساب بادئة نوعه، متسلسل، ثابت، ومش بيتكرر بين حسابين.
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
const R = require(path.join(ROOT, 'referral'));
R.ensure();
const mkUser = (username, extra) => { const cols = Object.assign({ username, name: username, role: 'client', active: 1 }, extra || {}); const k = Object.keys(cols), v = k.map((x) => cols[x]); return Number(D.db.prepare('INSERT INTO users (' + k.join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...v).lastInsertRowid); };
const done = () => { console.log('\n' + pass + ' ✓ / ' + fail + ' ✗'); fs.rmSync(DIR, { recursive: true, force: true }); process.exit(fail ? 1 : 0); };
const a = mkUser('rf2-a'), b = mkUser('rf2-b');
const ca = R.myCode(a), cb = R.myCode(b);
ok(typeof ca === 'string' && ca.length >= 6, 'الكود بيتصدر للحساب', ca);
ok(/^CLI\d{4}/.test(ca), 'البادئة على نوع الحساب (CLI للعميل)', ca);
ok(ca !== cb, 'حسابين ما بياخدوش نفس الكود', [ca, cb]);
ok(R.myCode(a) === ca, 'الكود ثابت — نفس الحساب نفس الكود', R.myCode(a));
ok(D.db.prepare('SELECT my_code FROM users WHERE id=?').get(a).my_code === ca, 'والكود محفوظ على الحساب');
ok(/^[A-Z]{3}\d{4}/.test(cb), 'وكود الحساب التاني بنفس الشكل', cb);
done();
