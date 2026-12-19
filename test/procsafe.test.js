'use strict';
// اختبار procsafe — عملية فرعية بتقع، ونتأكد إن السطر اتكتب وإن كود الخروج ١
//   node test/procsafe.test.js
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const ROOT = path.join(__dirname, '..');
let ok = 0, bad = 0;
function check(name, cond, extra) { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name + (extra ? ' — ' + extra : '')); } }

function run(code, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'procsafe-'));
  const r = spawnSync(process.execPath, ['-e', code], {
    cwd: ROOT, encoding: 'utf8', timeout: 20000,
    env: Object.assign({}, process.env, { DATA_DIR: dir }, env || {})
  });
  let log = '';
  try { log = fs.readFileSync(path.join(dir, 'api-errors.log'), 'utf8'); } catch (e) { log = ''; }
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { }
  return { status: r.status, out: (r.stdout || '') + (r.stderr || ''), log };
}

// ١) Promise مرفوض من غير catch
{
  const r = run("require('./procsafe').install(); Promise.reject(new Error('رفض-تجريبي'));");
  check('rejection: العملية بتخرج بكود ١', r.status === 1, 'status=' + r.status);
  check('rejection: السطر اتكتب في api-errors.log', /"kind":"unhandledRejection"/.test(r.log), r.log.slice(0, 120));
  check('rejection: الرسالة موجودة', /رفض-تجريبي/.test(r.log));
  check('rejection: الستاك موجود', /"stack":"[^"]*at /.test(r.log));
}

// ٢) throw متزامن بره try (بعد tick)
{
  const r = run("require('./procsafe').install(); setTimeout(function () { throw new Error('رمي-تجريبي'); }, 10);");
  check('uncaught: العملية بتخرج بكود ١', r.status === 1, 'status=' + r.status);
  check('uncaught: السطر اتكتب', /"kind":"uncaughtException"/.test(r.log), r.log.slice(0, 120));
  check('uncaught: الرسالة موجودة', /رمي-تجريبي/.test(r.log));
}

// ٣) وضع الطوارئ: يتسجل والعملية تكمّل
{
  const r = run("require('./procsafe').install(); Promise.reject(new Error('رفض-مسموح')); setTimeout(function () { console.log('لسه شغال'); process.exit(0); }, 50);", { DIZIEL_KEEP_ALIVE_ON_REJECTION: '1' });
  check('keep-alive: العملية كمّلت بكود ٠', r.status === 0, 'status=' + r.status);
  check('keep-alive: السطر اتكتب برغم الاستمرار', /رفض-مسموح/.test(r.log));
  check('keep-alive: kept_alive=true', /"kept_alive":true/.test(r.log));
}

// ٤) من غير install: السلوك القديم (مفيش ملف)
{
  const r = run("Promise.reject(new Error('من-غير-تسجيل'));");
  check('من غير install: مفيش ملف لوج', r.log === '');
}

console.log('\n' + (bad ? 'فشل: ' + bad + ' · نجح: ' + ok : 'تمام: ' + ok + ' اختبار'));
process.exit(bad ? 1 : 0);
