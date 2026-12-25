'use strict';
// test/uj-notes-sharp.test.js — UJ-NOTES
// ميجريشن الأطراف idempotent: بوتين على نفس قاعدة البيانات — التاني ميتكسرشش،
// والأعمدة (email · owner_class · needs_review) موجودة بعد البوت التاني.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path'), cp = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const DB = fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8');
const alters = DB.match(/ALTER TABLE "parties" ADD COLUMN "[a-z_]+"/g) || [];
ok('فيه ميجريشنات على جدول الأطراف', alters.length >= 2, alters.length);
const unguarded = alters.filter((a) => {
  const col = (a.match(/ADD COLUMN "([a-z_]+)"/) || [])[1];
  return DB.indexOf("hpa.has('" + col + "')") < 0;
});
ok('كل ALTER محروس بفحص PRAGMA (مفيش إضافة عمود أعمى)', unguarded.length === 0, unguarded.join(' · '));

const DIR = path.join(os.homedir(), 'dz-test-notes-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), 'x');
const BOOT = path.join(DIR, 'boot.js');
fs.writeFileSync(BOOT, `
const path = require('path'), ROOT = ${JSON.stringify(ROOT)};
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => true, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => {}, note: () => {}, warn: () => {} } }; } catch (e) {}
process.env.NODE_ENV = 'test';
try { const D = require(path.join(ROOT, 'db')); const c = D.db.prepare('PRAGMA table_info("parties")').all().map((r) => r.name);
  console.log('BOOT_OK ' + ['email', 'owner_class', 'needs_review'].filter((x) => c.includes(x)).join(',')); process.exit(0); }
catch (e) { console.log('BOOT_FAIL ' + e.message); process.exit(1); }
`);
function boot() {
  const r = cp.spawnSync(process.execPath, [BOOT], { env: Object.assign({}, process.env, { DATA_DIR: DIR, NODE_ENV: 'test' }), encoding: 'utf8', timeout: 120000 });
  const out = String(r.stdout || '') + String(r.stderr || '');
  const line = (out.match(/BOOT_(OK|FAIL)[^\n]*/g) || []).pop() || out.slice(-160);
  return { code: r.status, line };
}
const b1 = boot();
ok('البوت الأول نجح', b1.code === 0, b1.line);
ok('البوت الأول عمل الأعمدة التلاتة', /BOOT_OK email,owner_class,needs_review/.test(b1.line), b1.line);
const b2 = boot();
ok('البوت التاني على نفس القاعدة متكسرش (idempotent)', b2.code === 0, b2.line);
ok('الأعمدة لسه موجودة بعد البوت التاني', /BOOT_OK email,owner_class,needs_review/.test(b2.line), b2.line);
fs.rmSync(DIR, { recursive: true, force: true });

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
