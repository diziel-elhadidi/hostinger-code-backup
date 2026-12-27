'use strict';
// BOOT-GATE-1227 (أمر محمد ٢٧ ديسمبر، عبر main): الران يقع في ثانية لو السيرفر مش بيقوم.
// السيرفر بيتشغّل بدري من run-all.js (قبل الزرع) عشان يبقى عنده وقت يقلع زي برود،
// والبوابة هنا بتستنى ٣٠ ثانية على رد قبل أي تيست. ماردّش = آخر ٥٠ سطر + BOOT-GATE FAILED + كود ٢.
const fs = require('node:fs'), http = require('node:http');
const port = Number(process.env.BOOT_GATE_PORT || 0);
const logPath = process.env.BOOT_GATE_LOG || '';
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
  if (ok) { console.log('BOOT-GATE OK ' + which + ' port=' + port); process.exit(0); }
  console.error('--- آخر ٥٠ سطر من لوج الإقلاع (' + logPath + ') ---');
  try { console.error(fs.readFileSync(logPath, 'utf8').split('\n').slice(-50).join('\n')); } catch (e) { }
  console.error('BOOT-GATE FAILED');
  process.exit(2);
})();
