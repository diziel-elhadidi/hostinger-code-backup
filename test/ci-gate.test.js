'use strict';
// test/ci-gate.test.js — TEST-JOBS-DISABLED
// الحارس: أي خطوة تيست فاشلة في regression.yml لازم تفشّل الـjob.
// قبل الإصلاح: آخر خطوة (الإبلاغ) بتنتهي بـexit 0، فالفشل كان بيتخفي والرن بيبان أخضر.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const G = require('../ops/ci-gate.js');

let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('✓ ' + name); } else { fail++; console.log('✗ ' + name + (extra ? ' :: ' + extra : '')); } };

// ١) منطق البوابة نفسه
ok('بوابة: كل الخطوات ناجحة → مفيش فشل', G.bad({ logic: 'success', units: 'success', sweep: 'success' }).length === 0);
ok('بوابة: خطوة فاشلة → فشل', G.bad({ logic: 'success', units: 'failure' }).length === 1);
ok('بوابة: cancelled محسوبة فشل', G.bad({ sweep: 'cancelled' }).length === 1);
ok('بوابة: skipped مسموحة', G.bad({ cjs: 'skipped', units: 'success' }).length === 0);
ok('بوابة: متغيّر فاضي مش فشل', G.bad({ cjs: '' }).length === 0);

// ٢) تشغيل فعلي بالسكربت (exit code)
const runGate = (env) => {
  try { execFileSync(process.execPath, [path.join(__dirname, '..', 'ops', 'ci-gate.js')], { env: Object.assign({}, process.env, env), stdio: 'pipe' }); return 0; }
  catch (e) { return e.status || 1; }
};
ok('سكربت البوابة: يرجّع ١ لما خطوة تفشل', runGate({ S_UNITS: 'failure', S_LOGIC: 'success' }) === 1);
ok('سكربت البوابة: يرجّع ٠ لما الكل ناجح', runGate({ S_UNITS: 'success', S_LOGIC: 'success' }) === 0);

// ٢ب) البوابة على الأربع حالات الحقيقية اللي GitHub بيطلّعها — بالـexit code مش بالمنطق بس
const cases = [
  ['failure', 1, 'خطوة فاشلة تفشّل الـjob'],
  ['cancelled', 1, 'خطوة ملغية تفشّل الـjob'],
  ['timed_out', 1, 'خطوة عدّت الوقت تفشّل الـjob'],
  ['skipped', 0, 'خطوة متخطية ما تفشّلش الـjob'],
];
for (const [outcome, want, label] of cases) {
  const rc = runGate({ S_LOGIC: 'success', S_UNITS: outcome, S_SWEEP: 'success' });
  ok('سكربت البوابة [' + outcome + '] → exit ' + want + ' (' + label + ')', rc === want, 'جاي ' + rc);
}

// ٣) الـworkflow نفسه: لازم يكون فيه خطوة بوابة بتقرا نتايج الخطوات، ومكانها بعد الإبلاغ
const wf = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'regression.yml'), 'utf8');
ok('workflow: فيه خطوة بوابة ops/ci-gate.js', /run:\s*node\s+ops\/ci-gate\.js/.test(wf));
ok('workflow: البوابة بتاخد نتيجة الخطوات (S_*)', /S_UNITS:\s*\$\{\{\s*steps\.units\.outcome\s*\}\}/.test(wf) && /S_SWEEP:\s*\$\{\{\s*steps\.sweep\.outcome\s*\}\}/.test(wf));
const iReport = wf.indexOf('أبلغ نتيجة الـCI');
const iGate = wf.indexOf('node ops/ci-gate.js');
ok('workflow: البوابة بعد خطوة الإبلاغ (آخر حاجة)', iGate > 0 && iReport > 0 && iGate > iReport);
ok('workflow: مفيش خطوة أخيرة بتنتهي بـexit 0 بعد البوابة', wf.slice(iGate).indexOf('exit 0') === -1);

console.log('— النتيجة: ' + pass + ' ناجح · ' + fail + ' فاشل —');
process.exit(fail ? 1 : 0);
