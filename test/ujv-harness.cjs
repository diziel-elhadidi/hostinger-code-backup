'use strict';
// ujv-harness.cjs — حَمالة تحقق بنود UJ (فرع instinct/verify-g2).
// عدّاد بسطر يحمل كود البند + بيئة تيست + قاعدة التطبيق الحقيقية على schema.sql.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
function stub(rel, ex) { try { const p = require.resolve(path.join(ROOT, rel)); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; } catch (e) { } }
function named(code) {
  const DIR = path.join(os.homedir(), '.dz-ujv-' + String(code).replace(/[^0-9a-z]/gi, ''));
  fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
  process.env.ADMIN_PASSWORD = 'Uj!pass1234'; process.env.FEATURE_2FA = '0'; process.env.DIZIEL_BREAKGLASS = '1';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot() { }, assertNotProdWrite() { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('procsafe', { alert() { }, note() { }, warn() { } });
  let pass = 0, fail = 0;
  const ok = (c, l, x) => {
    if (c) { pass++; console.log('✓ ok ' + code + ': ' + l); }
    else { fail++; console.log('✗ x ' + code + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
    return !!c;
  };
  const done = () => { console.log('COUNTER ok=' + pass + ' bad=' + fail); try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } process.exit(fail || !pass ? 1 : 0); };
  const quiet = (fn) => { const orig = console.log; console.log = (...a) => { const t = String(a[0] || ''); if (/^\[|^migrate:|^schema/.test(t)) return; orig.apply(console, a); }; try { return fn(); } finally { console.log = orig; } };
  const req = (m) => require(path.join(ROOT, m));
  const bootDb = () => { const D = quiet(() => req('db')); quiet(() => { try { req('schemaboot').applyOn(D.db); } catch (e) { console.log('WARN ujv: schemaboot — ' + (e && e.message)); } }); return D; };
  const ins = (D, t, o) => {
    const have = new Set(D.db.prepare('PRAGMA table_info("' + t + '")').all().map((r) => r.name));
    const k = Object.keys(o).filter((x) => have.has(x));
    if (!have.size) throw new Error('no table ' + t);
    return D.db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x])).lastInsertRowid;
  };
  // ٣١ ديسمبر ٢٠٢٦ (HARNESS-COUNTER-PRINTS-ZERO): _evharness.done() كان بيطبع «نجح ٠ · فشل ٠»
  // لأن عدّاده بيعدّ H.ok بس، والتيستات دي بتعدّ بـN.ok. بنعرّف العدّاد هنا عشان done() تقراه.
  global.__ujvCounts = () => ({ pass, fail });
  return { code, ok, done, DIR, ROOT, req, bootDb, ins, quiet };
}
module.exports = { named, stub, ROOT };
