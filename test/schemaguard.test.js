'use strict';
// حارس السكيما (20 ديسمبر 2026): قاعدة جديدة من الصفر لازم تقلع بـSCHEMA_GUARD_STRICT=1 من غير أي ناقص.
// بيعمل سيرفر حقيقي على DATA_DIR المؤقت بتاع الاختبار، ويستنى «Server on»، ويقرا اللوج.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
const fail = [];
const ROOT = process.env.DATA_DIR || path.join('/var/tmp', 'dz-sg-' + process.pid);
fs.rmSync(ROOT, { recursive: true, force: true }); fs.mkdirSync(ROOT, { recursive: true });
const PORT = 3000 + (process.pid % 900);
const child = spawn(process.execPath, ['-r', path.join(__dirname, '_schemaenv.js'), path.join(__dirname, '..', 'server.js')], {
  cwd: path.resolve(__dirname, '..'),
  env: Object.assign({}, process.env, { DATA_DIR: ROOT, PORT: String(PORT), ADMIN_PASSWORD: 'Local!Test123', COOKIE_SECURE: '0', SCHEMA_GUARD_STRICT: '1', DIZIEL_TEST_FAST_LOGIN: '1', DIZIEL_BREAKGLASS: '1' }),
});
let out = '', done = false;
const finish = (code) => {
  if (done) return; done = true;
  try { child.kill('SIGKILL'); } catch (e) {}
  if (code) fail.push('السيرفر خرج بكود ' + code + ' قبل ما يقلع');
  if (!/Server on/.test(out)) fail.push('السيرفر مقلعش (مفيش «Server on»)');
  if (/\[schemaguard\] (أساسي ناقص|ناقص في السكيما|\+ \d+)/.test(out)) fail.push('الحارس لقى ناقص: ' + (out.match(/\[schemaguard\][^\n]*/g) || []).join(' | ').slice(0, 400));
  if (!/\[schemafix\]|Server on/.test(out)) fail.push('schemafix مش متنادى');
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) {}
  if (fail.length) { console.error('FAIL\n' + fail.join('\n') + '\n--- log ---\n' + out.slice(-1500)); console.log('FAILED — schemaguard: ' + fail.length + ' فشل'); process.exit(1); }
  console.log('PASSED — schemaguard: قاعدة جديدة من الصفر، صفر ناقص');
  process.exit(0);
};
child.stdout.on('data', (d) => { out += d; if (/Server on/.test(out)) setTimeout(() => finish(0), 800); });
child.stderr.on('data', (d) => { out += d; });
child.on('exit', (c) => { if (!done) finish(c || 1); });
setTimeout(() => finish(0), 45000);
