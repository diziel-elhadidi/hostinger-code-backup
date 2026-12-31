'use strict';
// ops/ci-gate.js — TEST-JOBS-DISABLED: بوابة نتيجة الـCI.
//
// المشكلة: في .github/workflows/regression.yml كل خطوة بـ`if: always()` عشان الخطوة الفاشلة
// ما تحجبش اللي بعدها. بس ده خلّى نتيجة الـjob = نتيجة **آخر** خطوة بس، وآخر خطوة (الإبلاغ)
// بتنتهي بـ`exit 0` — فأي فشل فوق كان بيتخفي والرن بيبان أخضر.
//
// الحل: الخطوة دي آخر حاجة في الـjob. بتاخد نتيجة كل خطوة من الـenv وبتفشل لو أي واحدة
// منها failure/cancelled. success و skipped مسموحين (skipped مش فشل).
// المدخلات: متغيّرات S_<NAME> = outcome (زي ما GitHub بيطلّعها في steps.<id>.outcome).
// كمان بيقبل ملف JSON عبر CI_OUTCOMES_FILE ({"units":"failure",...}) للاختبار المحلي.
const fs = require('node:fs');

function readOutcomes(env) {
  const out = {};
  const f = env.CI_OUTCOMES_FILE;
  if (f) {
    try { Object.assign(out, JSON.parse(fs.readFileSync(f, 'utf8')) || {}); } catch (e) { out.__file_error = 'تعذّر قراءة ' + f + ': ' + e.message; }
  }
  for (const k of Object.keys(env)) {
    if (!/^S_[A-Z0-9_]+$/.test(k)) continue;
    out[k.slice(2).toLowerCase()] = String(env[k] || '').trim();
  }
  return out;
}

function bad(outcomes) {
  const BAD = new Set(['failure', 'cancelled', 'timed_out', 'action_required']);
  const list = [];
  for (const [k, v] of Object.entries(outcomes)) {
    if (k === '__file_error') { list.push([k, v]); continue; }
    if (!v) continue;                       // متغيّر فاضي = الخطوة ما اشتغلتش؛ مش بنخترع نتيجة
    if (BAD.has(v)) list.push([k, v]);
  }
  return list;
}

function main() {
  const outcomes = readOutcomes(process.env);
  const failed = bad(outcomes);
  const summary = Object.entries(outcomes).filter(([k]) => k !== '__file_error').map(([k, v]) => k + '=' + (v || '—')).join(' · ');
  console.log('CI-GATE: ' + (summary || 'مفيش نتايج'));
  if (!failed.length) { console.log('CI-GATE: PASS — مفيش خطوة فاشلة'); return 0; }
  for (const [k, v] of failed) console.log('::error::CI-GATE: خطوة فاشلة → ' + k + '=' + v);
  console.log('CI-GATE: FAIL — ' + failed.length + ' خطوة فاشلة: ' + failed.map(([k]) => k).join('، '));
  return 1;
}

module.exports = { readOutcomes, bad };
if (require.main === module) process.exit(main());
