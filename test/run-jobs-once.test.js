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


// ٦) حارس ضد عيب «جوب مش موجود»: كل نداء .start() في مدخل التيست، والموديول بيتحل من أي متغيّر.
// ده اللي كان بيحصل مع collect: hostinger-test.js بينادي collect.start() وهي مش موجودة أصلاً،
// والنداء جوه try/catch فالفشل بيتبلع في الصمت والجوب عمره ما اشتغل.
// التغطية بالمعنى مش بالشكل: مش بنبص على require('./x').start() بس — بنجيب كل X.start() في الملف،
// وX بيتحل لـrequire بتاعه (متغيّر `const X = require('...')` أو نداء مباشر)، وبعدين نفحص exports.
function stripComments(s) {
  let out = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], nx = s[i + 1];
    if (q) { out += ch; if (ch === '\\') { out += s[i + 1] || ''; i++; } else if (ch === q) q = null; continue; }
    if (ch === '"' || ch === "'" || ch === '`') { q = ch; out += ch; continue; }
    if (ch === '/' && nx === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
    if (ch === '/' && nx === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i++; continue; }
    out += ch;
  }
  return out;
}
const entry = stripComments(fs.readFileSync(path.join(ROOT, 'hostinger-test.js'), 'utf8'));
const varMod = new Map();   // const X = require('...')  →  X → '...'
for (const m of entry.matchAll(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*['"]([^'"]+)['"]\s*\)/g)) varMod.set(m[1], m[2]);
const startCalls = [];
for (const m of entry.matchAll(/require\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*([A-Za-z_$][\w$]*)\s*\(/g)) {
  startCalls.push({ mod: m[1], fn: m[2], how: "require('" + m[1] + "')." + m[2] + '()' });
}
for (const m of entry.matchAll(/(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\.\s*start\s*\(/g)) {
  const name = m[2];
  if (varMod.has(name)) startCalls.push({ mod: varMod.get(name), fn: 'start', how: name + '.start() (متغيّر → ' + varMod.get(name) + ')' });
  else startCalls.push({ mod: null, fn: 'start', how: name + '.start() (مش عارفين الموديول — الحل مش مضمون)' });
}
const localStart = startCalls.filter((c) => c.fn === 'start' && c.mod && /^\.\.?\//.test(c.mod));
const badCalls = [];
for (const c of startCalls) {
  if (c.fn !== 'start') continue;
  if (!c.mod) { badCalls.push(c.how); continue; }
  if (!/^\.\.?\//.test(c.mod)) continue;   // موديول خارجي (npm) مش مسؤوليتنا
  try {
    const m = require(path.join(ROOT, c.mod));
    if (typeof m.start !== 'function') badCalls.push(c.how + ' — الموديول مش بيصدّر start');
  } catch (e) { badCalls.push(c.how + ' — الموديول مش بيتحمّل: ' + String(e.message).slice(0, 50)); }
}
const uniqBad = [...new Set(badCalls)];
ok('كل نداء .start() في مدخل التيست موجود فعلًا (' + startCalls.filter((c) => c.fn === 'start').length + ' نداء، ' + localStart.length + ' محليين)', uniqBad.length === 0, uniqBad.join(' · '));
ok('كل نداء .start() اتحل لموديول معروف (مفيش نداء مجهول)', startCalls.filter((c) => c.fn === 'start' && !c.mod).length === 0, startCalls.filter((c) => c.fn === 'start' && !c.mod).map((c) => c.how).join(' · '));

console.log('— النتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل —');
process.exit(fail ? 1 : 0);
