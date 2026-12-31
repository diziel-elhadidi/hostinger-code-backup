// SITE-PREVIEW-V1-REMOVED (٣١ ديسمبر ٢٠٢٦): مجلد public/site-preview-v1 اتشال بقرار main.
// المسار اتغيّر من site-preview-v1 لـsite-preview — نفس الفحوص.
'use strict';
// test/legal-dir-crash.test.js — ٢٣ ديسمبر ٢٠٢٦ · محدَّث ٢٥ ديسمبر ٢٠٢٦
// الإصلاح: LEGAL_DIR اتنقل لمستوى الموديول + المسارات الأربعة اتشالت من pvExempt
// (بقيت تحت بوابة الكوكي ⇒ ٤٠٣ للمجهول). الفحص بيثبت: الأربعة ٤٠٣ · control عام ٢٠٠ · العملية عايشة.
//   node test/legal-dir-crash.test.js
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');

const ROOTDIR = path.join('/var/tmp', 'dz-legal-' + process.pid);
fs.rmSync(ROOTDIR, { recursive: true, force: true }); fs.mkdirSync(ROOTDIR, { recursive: true });
const SOCK = path.join('/var/tmp', 'dz-legal-' + process.pid + '.sock');
try { fs.unlinkSync(SOCK); } catch (e) {}
const APP = path.resolve(__dirname, '..');
const PATHS = ['/guide/privacy/', '/site-preview/privacy/', '/site-preview/account-deletion/', '/preview/account-deletion/'];
const CONTROL = '/site-preview/';
const fails = [];
let out = '', alive = true, done = false;
const got = [];

const child = spawn(process.execPath, ['-r', path.join(__dirname, '_schemaenv.js'), '-r', path.join(__dirname, '_unixlisten.js'), path.join(APP, 'server.js')], {
  cwd: APP,
  env: Object.assign({}, process.env, {
    DATA_DIR: ROOTDIR, PORT: '0', DZ_TEST_SOCKET: SOCK, ADMIN_PASSWORD: 'Local!Test123',
    COOKIE_SECURE: '0', NODE_ENV: 'test',
  }),
});
child.stdout.on('data', (d) => { out += d; });
child.stderr.on('data', (d) => { out += d; });
child.on('exit', (c, sig) => { alive = false; if (!done) finish('العملية ماتت — exit=' + c + ' sig=' + sig); });

function finish(why) {
  if (done) return; done = true;
  try { child.kill('SIGKILL'); } catch (e) {}
  if (/LEGAL_DIR is not defined/.test(out)) fails.push('اللوج فيه LEGAL_DIR is not defined');
  if (!/Server on/.test(out)) fails.push('السيرفر مقلعش');
  PATHS.forEach((p) => {
    const st = got.find((g) => g.p === p);
    if (!st) fails.push('مفيش رد على ' + p);
    else if (st.status !== 403) fails.push(p + ' رد ' + st.status + ' — المتوقع ٤٠٣');
  });
  const ctl = got.find((g) => g.p === CONTROL);
  if (!ctl) fails.push('مفيش رد على control ' + CONTROL);
  else if (ctl.status !== 200) fails.push('control ' + CONTROL + ' رد ' + ctl.status + ' — المتوقع ٢٠٠');
  if (!alive) fails.push('العملية ماتت بعد الطلبات' + (why ? ' — ' + why : ''));
  try { fs.unlinkSync(SOCK); } catch (e) {}
  try { fs.rmSync(ROOTDIR, { recursive: true, force: true }); } catch (e) {}
  if (fails.length) {
    console.error('FAIL\n' + fails.join('\n') + '\n--- log ---\n' + out.slice(-1200));
    console.log('FAILED — legal-dir-crash: ' + fails.length + ' فشل');
    process.exit(1);
  }
  console.log('PASSED — legal-dir-crash: الأربعة ٤٠٣ · control ٢٠٠ · العملية عايشة');
  process.exit(0);
}

function one(p, cb) {
  const req = http.get({ socketPath: SOCK, path: p, timeout: 8000, headers: { accept: 'text/html' } }, (res) => {
    got.push({ p, status: res.statusCode });
    res.resume();
    res.on('end', () => setTimeout(cb, 400));
  });
  req.on('timeout', () => req.destroy(new Error('timeout')));
  req.on('error', (e) => setTimeout(() => finish('خطأ اتصال على ' + p + ': ' + e.message), 500));
}

function run(i) {
  if (!alive) return;
  if (i < PATHS.length) return one(PATHS[i], () => run(i + 1));
  if (i === PATHS.length) return one(CONTROL, () => finish('بعد كل الطلبات'));
}

let waited = 0;
const tick = setInterval(() => {
  waited += 250;
  if (/Server on/.test(out)) { clearInterval(tick); setTimeout(() => run(0), 300); return; }
  if (waited >= 60000) { clearInterval(tick); fails.push('السيرفر مقلعش في ٦٠ ثانية'); finish('timeout الإقلاع'); }
}, 250);
