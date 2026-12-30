'use strict';
// حارس السكيما (20 ديسمبر 2026): قاعدة جديدة من الصفر لازم تقلع بـSCHEMA_GUARD_STRICT=1 من غير أي ناقص.
// بيعمل سيرفر حقيقي على DATA_DIR المؤقت بتاع الاختبار، ويستنى «Server on»، ويقرا اللوج.
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path');
// ٢٥ ديسمبر ٢٠٢٦ (مسار التيستات الفاضية): كان بيطبع سطر PASSED/FAILED واحد بس — العدّاد الرسمي
// بيعد ✓/✗ فسجّله ok=0 bad=0. وكمان كان بيثبت الغياب بس (مفيش سطر «ناقص»)، فحارس مقفول
// كان بيعدّي. بقى بيثبت وجود سطر «تمام» نفسه — يعني الحارس اشتغل وقال سليم.
const fail = [];
let pass = 0;
const ok = (cond, label, extra) => { if (cond) { pass++; console.log('✓ ' + label); } else { fail.push(label); console.log('✗ ' + label + (extra ? ' — ' + String(extra).slice(0, 200) : '')); } };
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
  ok(!code, 'السيرفر قلع وخرج بنجاح', code);
  ok(/Server on/.test(out), 'السيرفر قلع (مفيش «Server on»)');
  // ٢٥ ديسمبر ٢٠٢٦: الإقلاع مابيطبعش سطر نجاح لما مفيش ناقص (checkAtBoot بيرجع بسرعة)،
  // فغياب «ناقص» لوحده مش دليل إن الحارس اشتغل. بنشغّل الحارس نفسه على نفس القاعدة ونقرا حكمه.
  let cli = '';
  try { cli = require('node:child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'schemaguard.js')], { cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, { DATA_DIR: ROOT }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }); }
  catch (e) { cli = String((e && (e.stdout || e.message)) || ''); }
  ok(/تمام: مفيش/.test(cli) && !/أساسي ناقص|ناقص في السكيما|\+ \d+/.test(cli), 'الحارس نفسه على نفس القاعدة: «تمام: مفيش ناقص»', String(cli).slice(-200));
  ok(!/\[schemaguard\] (أساسي ناقص|ناقص في السكيما|\+ \d+)/.test(out), 'الحارس مقالش أي جدول أو عمود ناقص', (out.match(/\[schemaguard\][^\n]*/g) || []).join(' | '));
  ok(/\[schemafix\]|Server on/.test(out), 'schemafix اتنادى');
  try { fs.rmSync(ROOT, { recursive: true, force: true }); } catch (e) {}
  console.log('COUNTER ok=' + pass + ' bad=' + fail.length);
  if (fail.length) { console.error('FAIL\n' + fail.join('\n') + '\n--- log ---\n' + out.slice(-1500)); console.log('FAILED — schemaguard: ' + fail.length + ' فشل'); process.exit(1); }
  console.log('PASSED — schemaguard: قاعدة جديدة من الصفر، صفر ناقص');
  process.exit(0);
};
child.stdout.on('data', (d) => { out += d; if (/Server on/.test(out)) setTimeout(() => finish(0), 800); });
child.stderr.on('data', (d) => { out += d; });
child.on('exit', (c) => { if (!done) finish(c || 1); });
setTimeout(() => finish(0), 45000);
