'use strict';
// test/run-jobs-once.test.js — TEST-JOBS-DISABLED
// التيست سيرفر بيشتغل بـDZ_STAGING_NO_JOBS=1 فكل الجوبات الخلفية متقفلة، فأي تحقق بيقول
// «الجوب شغال» وهو عمره ما اشتغل. الحل: ops/run-jobs-once.js — تشغيل جوب مرة واحدة عند الطلب.
// التيست ده بيتأكد من: السجل كامل · الحارس بيرفض · مفيش مؤقتات · مفيش تنفيذ في وضع dry.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };

const ROOT = path.join(__dirname, '..');
const SRC = fs.readFileSync(path.join(ROOT, 'ops', 'run-jobs-once.js'), 'utf8');
const J = require('../ops/run-jobs-once.js');

// ١) السجل: كل جوب لازم يكون ليه دالة حقيقية في الموديول
let missing = [];
for (const j of J.JOBS) {
  try {
    const m = require(path.join(ROOT, j.mod));
    if (typeof m[j.fn] !== 'function') missing.push(j.name + ' (' + j.fn + ')');
  } catch (e) { missing.push(j.name + ' (الموديول مش بيتحمّل: ' + e.message.slice(0, 60) + ')'); }
}
ok('السجل فيه جوبات (' + J.JOBS.length + ')', J.JOBS.length >= 20);
ok('كل جوب في السجل ليه دالة موجودة فعلًا', missing.length === 0, missing.join(' · '));
ok('مفيش اسم جوب مكرر', new Set(J.JOBS.map((j) => j.name)).size === J.JOBS.length);

// ٢) الحارس
ok('حارس: من غير فلاج → مرفوض (2)', J.guard('', 'test') === 2);
ok('حارس: فلاج + بيئة تيست → مسموح (0)', J.guard('1', 'test') === 0);
ok('حارس: فلاج + برود → مرفوض (2)', J.guard('1', 'prod') === 2);
ok('حارس: فلاج + داشبورد → مرفوض (2)', J.guard('1', 'dashboard') === 2);
ok('حارس: فلاج + drill (فحص) → مسموح (0)', J.guard('1', 'drill') === 0);

// ٣) مفيش مؤقتات — «مرة واحدة» بالحرف
ok('مفيش setInterval في السكربت', !/setInterval\s*\(/.test(SRC));
ok('مفيش setTimeout في السكربت', !/setTimeout\s*\(/.test(SRC));

// ٤) التنفيذ الفعلي: وضع dry مابينفّذش حاجة، والرفض بكود خروج 2
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-jobs-'));
fs.writeFileSync(path.join(tmp, '.drill'), '');
const run = (args, env) => {
  try { return { code: 0, out: execFileSync(process.execPath, [path.join(ROOT, 'ops', 'run-jobs-once.js')].concat(args), { env: Object.assign({}, process.env, { DATA_DIR: tmp, DZ_TEST_CODE_ROOT: ROOT }, env || {}), stdio: 'pipe' }).toString() }; }
  catch (e) { return { code: e.status || 1, out: (e.stdout || Buffer.from('')).toString() + (e.stderr || Buffer.from('')).toString() }; }
};
const noFlag = run(['--all']);
ok('تشغيل من غير فلاج → كود 2', noFlag.code === 2, 'code=' + noFlag.code);
const dry = run(['--all', '--dry'], { DZ_STAGING_RUN_ONCE: '1' });
ok('dry run → كود 0', dry.code === 0, 'code=' + dry.code);
ok('dry run بيعلن كل الجوبات ومابينفّذش ولا واحد', dry.out.includes('هيتنفّذ') && dry.out.includes('اشتغل 0'));
ok('dry run بيسرد كل جوبات السجل', J.JOBS.every((j) => dry.out.includes(j.name)), 'ناقص: ' + J.JOBS.filter((j) => !dry.out.includes(j.name)).map((j) => j.name).join(','));

// ٥) جوب واحد فعلي على قاعدة الفحص — actlog.prune آمن (تنضيف سجلات قديمة، مفيش إرسال)
const one = run(['--job=actlog', '--dry'], { DZ_STAGING_RUN_ONCE: '1' });
ok('--job=actlog بيختار جوب واحد بس', one.code === 0 && one.out.includes('actlog.prune') && !one.out.includes('telegrambot.tick'), one.out.slice(0, 120));


// ٦) حارس ضد عيب «جوب مش موجود»: أي require('./x').start() في مدخل التيست لازم تكون الدالة موجودة.
// ده اللي كان بيحصل مع collect: hostinger-test.js بينادي collect.start() وهي مش موجودة أصلاً،
// والنداء جوه try/catch فالفشل بيتبلع في الصمت والجوب عمره ما اشتغل.
const entry = fs.readFileSync(path.join(ROOT, 'hostinger-test.js'), 'utf8');
const calls = [...entry.matchAll(/require\('\.\/([\w./-]+)'\)\.([A-Za-z_$][\w$]*)/g)].map((m) => ({ mod: m[1], fn: m[2] }));
const badCalls = [];
for (const c of calls) {
  if (c.fn !== 'start') continue;
  try {
    const m = require(path.join(ROOT, c.mod));
    if (typeof m.start !== 'function') badCalls.push(c.mod + '.start (الموديول مش بيصدّر start)');
  } catch (e) { badCalls.push(c.mod + '.start (الموديول مش بيتحمّل: ' + String(e.message).slice(0, 50) + ')'); }
}
ok('كل start() في مدخل التيست موجودة فعلًا (' + calls.filter((c) => c.fn === 'start').length + ' نداء)', badCalls.length === 0, badCalls.join(' · '));

console.log('— النتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل —');
process.exit(fail ? 1 : 0);
