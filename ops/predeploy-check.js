'use strict';
// تحقق محلي قبل النشر — مش بوابة CI. ده تشغيل بنعمله إحنا على السيرفر بنفس التيستات،
// وبيطلع ملف واحد فيه الأمر والنتيجة والعدد والكوميت.
//
// الاستخدام:
//   DATA_DIR=<drill dir> node ops/predeploy-check.js
//   DATA_DIR=<drill dir> node ops/predeploy-check.js --out /path/report.md

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const outPath = outIdx >= 0 ? args[outIdx + 1] : null;

const CHECKS = [
  { name: 'حارس الاستعلامات', cmd: 'node', args: ['test/testguard.js'] },
  { name: 'عدّاد البلع', cmd: 'node', args: ['test/swallow-write.test.js'] },
  { name: 'عقد الموديولات', cmd: 'node', args: ['test/modules-contract.test.js'] },
  { name: 'المناقصات', cmd: 'node', args: ['test/tenders.test.cjs'] },
  { name: 'الرصيد الدائن ١٨٩', cmd: 'node', args: ['test/credit189.test.cjs'] },
  { name: 'شروط الدفع ٤١٣', cmd: 'node', args: ['test/credit-terms-413.test.cjs'] },
  { name: 'الفواتير ٤٨', cmd: 'node', args: ['test/invoice48.test.cjs'] },
  { name: 'الفواتير التلقائية ٣٧٦', cmd: 'node', args: ['test/invoice-auto-376.test.cjs'] },
];

const root = path.resolve(__dirname, '..');
const dataDir = process.env.DATA_DIR || '';
const git = (a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8' }); return (r.stdout || '').trim(); };
const sha = git(['rev-parse', 'HEAD']);
const branch = git(['rev-parse', '--abbrev-ref', 'HEAD']);
const startedAt = new Date().toISOString();

const results = [];
let failed = 0;
for (const c of CHECKS) {
  const t0 = Date.now();
  const r = spawnSync(c.cmd, c.args, { cwd: root, encoding: 'utf8', env: process.env, timeout: 300000 });
  const ms = Date.now() - t0;
  const out = ((r.stdout || '') + (r.stderr || '')).trim();
  const tail = out.split('\n').filter(Boolean).slice(-2).join(' · ').slice(0, 300);
  const ok = r.status === 0;
  if (!ok) failed++;
  results.push({ name: c.name, cmd: c.cmd + ' ' + c.args.join(' '), ok, status: r.status, ms, tail });
  console.log((ok ? '✓ ' : '✗ ') + c.name + ' — ' + tail);
}

const lines = [];
lines.push('# تحقق محلي قبل النشر');
lines.push('');
lines.push('- الفرع: `' + branch + '`');
lines.push('- الكوميت: `' + sha + '`');
lines.push('- وقت التشغيل: ' + startedAt);
lines.push('- مجلد البيانات: `' + (dataDir || '(مش محدد — التيستات اللي محتاجة قاعدة ممكن تفشل)') + '`');
lines.push('- النتيجة: **' + (failed ? 'فشل — ' + failed + ' من ' + results.length : 'كل ' + results.length + ' نجحوا') + '**');
lines.push('');
lines.push('| الفحص | الأمر | النتيجة | الزمن | آخر سطر |');
lines.push('|---|---|---|---|---|');
for (const r of results) {
  lines.push('| ' + r.name + ' | `' + r.cmd + '` | ' + (r.ok ? 'نجح' : 'فشل (exit ' + r.status + ')') + ' | ' + (r.ms / 1000).toFixed(1) + 'ث | ' + r.tail.replace(/\|/g, '\\|') + ' |');
}
lines.push('');
lines.push('ملاحظة: ده تحقق محلي شغّلناه إحنا على السيرفر — مش بوابة CI مستقلة، ومش بديل عنها.');
const report = lines.join('\n');

const file = outPath || path.join('/tmp', 'predeploy-' + sha.slice(0, 8) + '.md');
fs.writeFileSync(file, report + '\n');
console.log('\nالتقرير: ' + file);
console.log(failed ? 'النتيجة: فشل — ' + failed + ' من ' + results.length : 'النتيجة: كل ' + results.length + ' نجحوا');
process.exit(failed ? 1 : 0);
