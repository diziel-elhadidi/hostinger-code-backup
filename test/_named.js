'use strict';
// _named.js — مشترك لتيستات «باسم البند» (فرع claude/named-tests-1225). ملفات تيست بس.
// سطر النجاح «✓ ok CODE: …» وسطر الفشل «✗ x CODE: …» — العلامتين اللي العدّادات بتقراهم.
// أي كراش (ملف/دالة مش موجودة على الأب) بيطلع سطر فشل فيه كود البند، مش خروج صامت.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ROOT = path.join(__dirname, '..');

module.exports = function named(code) {
  let pass = 0, fail = 0;
  const ok = (c, label, extra) => {
    if (c) { pass++; console.log('✓ ok ' + code + ': ' + label); }
    else { fail++; console.log('✗ x ' + code + ': ' + label + (extra !== undefined ? ' — ' + String(typeof extra === 'string' ? extra : JSON.stringify(extra)).slice(0, 220) : '')); }
    return !!c;
  };
  const done = () => { console.log('COUNTER ok=' + pass + ' bad=' + fail); process.exit(fail || !pass ? 1 : 0); };
  const crash = (e) => { ok(false, 'الفحص وقع', String((e && e.message) || e).split('\n')[0]); done(); };
  process.on('uncaughtException', crash);
  process.on('unhandledRejection', crash);

  const DIR = fs.mkdtempSync(path.join(os.homedir(), '.dz-test-named-'));
  fs.writeFileSync(path.join(DIR, '.drill'), '1');
  process.env.DATA_DIR = DIR;
  process.env.NODE_ENV = 'test';
  process.env.BOOTFP_STORE = path.join(DIR, 'bootfp.json');
  process.on('exit', () => { try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { } });

  const stub = (rel, exports) => { try { const p = require.resolve(path.join(ROOT, rel)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; } catch (e) { } };
  stub('envguard', { ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW', assertBoot() { }, assertNotProdWrite() { }, drillActive: () => false, testAllowOn: () => false, isDrillDir: () => true, envOfPath: () => 'test', envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }) });
  stub('procsafe', { alert() { }, note() { }, warn() { } });

  const req = (m) => require(path.join(ROOT, m));
  const read = (p) => { try { return fs.readFileSync(path.join(ROOT, p), 'utf8'); } catch (e) { return ''; } };
  // قاعدة التطبيق الحقيقية على schema.sql (من غير سيرفر)
  const boot = () => { const D = req('db'); try { req('schemaboot').applyOn(D.db); } catch (e) { } return D; };
  const codeOf = (x) => (typeof x === 'string' ? x : (x && x.code));
  return { code, ok, done, req, read, boot, stub, codeOf, DIR, ROOT, fs, path };
};
