'use strict';
// BUILD-SHA-FALLBACK — بصمة النشر على شجرة من غير .git (زي برود) مش تكون null.
// العيب: BUILD_SHA كان `git rev-parse` وبس؛ على برود (ملفات بدون .git) بيرجع null فالبصمة تضيع.
// الإصلاح: 3a1b14e1 (مدمج في 66b9feb8) — السلسلة: git → hbuilds/.deployed_commit → hbuilds/.deployed_sha.
// القياس سلوكي: بنشغّل السيرفر في عملية ابن بدون git على الـPATH، مع ملف .deployed_commit،
// ونقرا `v` من GET /api/version (اللي الشاشة بتعرضه) — لازم يساوي قيمة الملف.
//   node test/build-sha-fallback.behavior.test.cjs
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } else { pass++; console.log('✓ ' + l); } };

const ROOT = path.join(__dirname, '..');
const HB = path.join(ROOT, 'hbuilds');
const F_COMMIT = path.join(HB, '.deployed_commit');
const F_SHA = path.join(HB, '.deployed_sha');
const COMMIT_VAL = 'deadbeef12';
const SHA_VAL = 'cafebabe99';

// bin بدون git: عشان فرع git في BUILD_SHA يفشل زي على برود
const NOGIT = fs.mkdtempSync(path.join(os.tmpdir(), 'nogit-'));
for (const c of ['sh', 'bash', 'ls', 'cat', 'uname']) {
  try { fs.symlinkSync('/bin/' + c, path.join(NOGIT, c)); } catch (e) { }
}

const CHILD = `
process.env.PATH = ${JSON.stringify(NOGIT)};   // مفيش git
process.env.NODE_ENV = 'test';
const H = require(${JSON.stringify(path.join(ROOT, 'test', '_evharness.js'))}).boot('buildsha');
(async () => {
  const r = await H.call('GET', '/api/version', {});
  const v = (r.json && r.json.v) || null;
  console.log('BUILD_SHA_RESULT ' + JSON.stringify({ status: r.status, v }));
  process.exit(0);
})();
`;

let out = null;
try {
  fs.mkdirSync(HB, { recursive: true });
  fs.writeFileSync(F_COMMIT, COMMIT_VAL + '\n');
  fs.writeFileSync(F_SHA, SHA_VAL + '\n');
  const r = spawnSync(process.execPath, ['-e', CHILD], { cwd: ROOT, encoding: 'utf8', timeout: 90000 });
  const m = /BUILD_SHA_RESULT (\{.*\})/.exec(String(r.stdout || ''));
  out = m ? JSON.parse(m[1]) : { raw: String(r.stdout || '').slice(-300) + String(r.stderr || '').slice(-300) };
} catch (e) { out = { error: (e && e.message) || String(e) }; }
finally {
  try { fs.rmSync(F_COMMIT, { force: true }); fs.rmSync(F_SHA, { force: true }); } catch (e) { }
  try { fs.rmSync(HB, { recursive: true, force: true }); } catch (e) { }
  try { fs.rmSync(NOGIT, { recursive: true, force: true }); } catch (e) { }
}

ok(!!out && out.status === 200, 'BUILD-SHA-FALLBACK: /api/version بيرد ٢٠٠ على شجرة من غير git', out);
ok(!!out && out.v === COMMIT_VAL, 'BUILD-SHA-FALLBACK: البصمة جت من hbuilds/.deployed_commit (مش null ومش hash الأصول)', out);
ok(!!out && out.v !== SHA_VAL, 'BUILD-SHA-FALLBACK: .deployed_commit بياخد الأولوية على .deployed_sha', out);

console.log('\n' + (fail ? '✗' : '✓') + ' BUILD-SHA-FALLBACK: ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
