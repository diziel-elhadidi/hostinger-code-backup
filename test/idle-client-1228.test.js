'use strict';
// ============================================================================
// test/idle-client-1228.test.js
// قرار محمد 285264637 (٢٨ ديسمبر ٢٠٢٦): «العميل الساكن: ٣٠ يوم من غير طلب.»
//   يوم ٣٠ ⇒ ساكن · يوم ٢٩ ⇒ لأ · والافتراضي في الإعدادات ٣٠.
//   node test/idle-client-1228.test.js
// ============================================================================
const path = require('node:path'); const fs = require('node:fs'); const os = require('node:os');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-idle-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertNotProdWrite: () => { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) { }
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) { }
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));
ok(Number(M.DEFAULT_SETTINGS.idle_days) === 30, '(٠) الافتراضي في الإعدادات = ٣٠ يوم', M.DEFAULT_SETTINGS.idle_days);
const d = (n) => { const t = new Date(); t.setDate(t.getDate() - n); return t.toISOString().slice(0, 10); };
for (const [code, days] of [['CL-29', 29], ['CL-30', 30], ['CL-31', 31]]) {
  D.db.prepare("INSERT OR REPLACE INTO parties(code,name,type,status,is_test) VALUES(?,?,?,?,0)").run(code, 'عميل ' + days, 'عميل', 'نشط');
  try { D.db.prepare("INSERT INTO interactions(party,date,next_action,is_test) VALUES(?,?,?,0)").run(code, d(days), 'متابعة'); } catch (e) { console.log('interactions: ' + e.message); }
}
D.bump();
const C = require(path.join(ROOT, 'compute')).computeAll();
const st = (code) => { const p = C.maps.par.get(code); return p ? p.followup_status : null; };
ok(st('CL-29') !== 'خامل', '(١) ٢٩ يوم ⇒ مش ساكن', st('CL-29'));
ok(st('CL-30') === 'خامل', '(٢) ٣٠ يوم ⇒ ساكن', st('CL-30'));
ok(st('CL-31') === 'خامل', '(٣) ٣١ يوم ⇒ ساكن', st('CL-31'));
console.log('\n' + pass + ' ✓ · ' + fail + ' ✗');
fs.rmSync(DIR, { recursive: true, force: true });
process.exit(fail ? 1 : 0);
