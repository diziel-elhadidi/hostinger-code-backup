'use strict';
// BOOT-GATE-1227 (أمر محمد ٢٧ ديسمبر، عبر main): الران لازم يقع في ثانية لو السيرفر مش بيقوم،
// مش يفضل ساعة بيفشل ملف ورا ملف. البوابة: تشغيل السيرفر زي برود، استنى لحد ٣٠ ثانية على رد،
// ولو ماردّش: اطبع آخر ٥٠ سطر من لوج الإقلاع + BOOT-GATE FAILED واخرج بكود غير صفر.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), http = require('node:http');

const root = path.join(__dirname, '..');
const drill = require('./_drill').mk('bootgate-');
const port = 4100 + Math.floor(Math.random() * 800);
const logPath = path.join(os.tmpdir(), 'boot-gate-' + process.pid + '.log');
const out = fs.openSync(logPath, 'w');
const p = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: drill, APP_ENV: 'dashboard' }),
  stdio: ['ignore', out, out],
});

const PATHS = ['/api/version', '/api/health'];
const probe = (pth) => new Promise((res) => {
  const r = http.get({ host: '127.0.0.1', port, path: pth, timeout: 2000 }, (x) => { x.resume(); res(x.statusCode > 0 && x.statusCode < 500); });
  r.on('error', () => res(false));
  r.on('timeout', () => { r.destroy(); res(false); });
});

(async () => {
  const deadline = Date.now() + 30000;
  let ok = false, which = '';
  while (Date.now() < deadline && !ok) {
    for (const pth of PATHS) { if (await probe(pth)) { ok = true; which = pth; break; } }
    if (!ok) await new Promise((r) => setTimeout(r, 500));
  }
  try { p.kill('SIGKILL'); } catch (e) { }
  if (ok) { console.log('BOOT-GATE OK ' + which + ' port=' + port); process.exit(0); }
  console.error('--- آخر ٥٠ سطر من لوج الإقلاع (' + logPath + ') ---');
  try { console.error(fs.readFileSync(logPath, 'utf8').split('\n').slice(-50).join('\n')); } catch (e) { }
  console.error('BOOT-GATE FAILED');
  process.exit(2);
})();
