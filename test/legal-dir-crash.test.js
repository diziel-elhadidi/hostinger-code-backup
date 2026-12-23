'use strict';
// ============================================================================
// test/legal-dir-crash.test.js — ٢٣ ديسمبر ٢٠٢٦
// العيب: servePreview() معرّفة على مستوى الموديول، وبتستخدم LEGAL_DIR اللي كان
// معرّفًا جوّه دالة الهاندلر ⇒ ReferenceError ⇒ procsafe بيعمل process.exit(1)
// ⇒ lsnode بيعيد تشغيل العملية. أي طلب على /site-preview/privacy/ كان بيقتل السيرفر.
// الفحص ده بيقوم سيرفر حقيقي على DATA_DIR مؤقت، بيضرب المسار، وبيتأكد إن العملية عايشة.
//   node test/legal-dir-crash.test.js
// ============================================================================
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');

const ROOTDIR = path.join('/var/tmp', 'dz-legal-' + process.pid);
fs.rmSync(ROOTDIR, { recursive: true, force: true }); fs.mkdirSync(ROOTDIR, { recursive: true });
const SOCK = path.join('/var/tmp', 'dz-legal-' + process.pid + '.sock');
try { fs.unlinkSync(SOCK); } catch (e) {}
const APP = path.resolve(__dirname, '..');
const fails = [];
let out = '', alive = true, status = null, done = false;

const child = spawn(process.execPath, ['-r', path.join(__dirname, '_schemaenv.js'), '-r', path.join(__dirname, '_unixlisten.js'), path.join(APP, 'server.js')], {
  cwd: APP,
  env: Object.assign({}, process.env, {
    DATA_DIR: ROOTDIR, PORT: '0', DZ_TEST_SOCKET: SOCK, ADMIN_PASSWORD: 'Local!Test123',
    COOKIE_SECURE: '0', DIZIEL_BREAKGLASS: '1', NODE_ENV: 'test',
  }),
});
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { out += d; });
child.on('exit', (c, sig) => { alive = false; if (!done) finish('العملية ماتت بعد الطلب — exit=' + c + ' sig=' + sig); });

function finish(why) {
  if (done) return; done = true;
  try { child.kill('SIGKILL'); } catch (e) {}
  if (/LEGAL_DIR is not defined/.test(out)) fails.push('اللوج فيه LEGAL_DIR is not defined');
  if (!/Server on/.test(out)) fails.push('السيرفر مقلعش');
  if (status === null) fails.push('مفيش رد على /site-preview/privacy/ (الاتصال اتقطع)');
  if (!alive) fails.push('العملية ماتت بعد الطلب' + (why ? ' — ' + why : ''));
  try { fs.unlinkSync(SOCK); } catch (e) {}
  try { fs.rmSync(ROOTDIR, { recursive: true, force: true }); } catch (e) {}
  if (fails.length) {
    console.error('FAIL\n' + fails.join('\n') + '\n--- log ---\n' + out.slice(-1200));
    console.log('FAILED — legal-dir-crash: ' + fails.length + ' فشل');
    process.exit(1);
  }
  console.log('PASSED — legal-dir-crash: /site-preview/privacy/ رد ' + status + ' والعملية عايشة');
  process.exit(0);
}

function hit() {
  const req = http.get({ socketPath: SOCK, path: '/site-preview/privacy/', timeout: 8000 }, (res) => {
    status = res.statusCode;
    res.resume();
    // ٢.٥ ثانية بعد الرد: لو الكراش حصل هتكون العملية خرجت
    setTimeout(() => finish('بعد الرد'), 2500);
  });
  req.on('timeout', () => { req.destroy(new Error('timeout')); });
  req.on('error', (e) => { setTimeout(() => finish('خطأ اتصال: ' + e.message), 500); });
}

let waited = 0;
const tick = setInterval(() => {
  waited += 250;
  if (/Server on/.test(out)) { clearInterval(tick); setTimeout(hit, 300); return; }
  if (waited >= 60000) { clearInterval(tick); fails.push('السيرفر مقلعش في ٦٠ ثانية'); finish('timeout الإقلاع'); }
}, 250);
