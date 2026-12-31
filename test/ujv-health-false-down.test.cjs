// HEALTH-FALSE-DOWN — أمر main ٢٨ ديسمبر: `health-collect.js` بينده فحوص مش متصدّرة من `health.js`
// (`quotaCheck` متعرّفة ومش متصدّرة · `testBypassCheck` مش موجودة)، فالخطوتين بيرجعوا «down: is not a function»
// **دايمًا** — أي حد بيبص على health بيشوف «واقع» مش موجود.
// التست بيثبت: (١) كل خطوة في العامل ليها دالة متصدّرة · (٢) مفيش نتيجة فيها «is not a function» ·
// (٣) `quota` و`test_bypass_env` بيرجعوا حالة حقيقية · (٤) فحص الـbypass بيفشل مغلق بره التيست.
const H = require('./_evharness').boot('ujv-health-false-down');
const assert = require('assert');
// ZERO-CHECKS: assert بيرمي على الفشل بس ومش بيعدّ — العدّاد هنا وبيتبلّغ للهارنس.
let _checks = 0;
(function () { const A = assert; for (const k of ['ok', 'strictEqual', 'deepStrictEqual', 'notStrictEqual', 'throws', 'match']) { const f = A[k]; if (typeof f !== 'function') continue; A[k] = function () { _checks++; return f.apply(A, arguments); }; } })();
const fs = require('node:fs');
const path = require('node:path');
const HEALTH = require('../health');
const C = HEALTH._checks || {};
// (١) كل خطوة في العامل ليها دالة
const collector = fs.readFileSync(path.join(__dirname, '..', 'health-collect.js'), 'utf8');
const steps = [...collector.matchAll(/\[\s*'([a-z_]+)'\s*,\s*\(\)\s*=>\s*C\.([A-Za-z]+)/g)].map((m) => ({ step: m[1], fn: m[2] }));
assert.ok(steps.length >= 5, 'لقيت خطوات العامل — الفعلي ' + steps.length);
const missing = steps.filter((s) => typeof C[s.fn] !== 'function');
assert.deepStrictEqual(missing.map((m) => m.step + '→' + m.fn), [], 'كل خطوة ليها دالة متصدّرة — الناقص: ' + missing.map((m) => m.fn).join(','));
// (٢) مفيش نتيجة «is not a function»
const results = {};
for (const s of steps) {
  try { results[s.step] = C[s.fn](s.step === 'disk' || s.step === 'quota' ? (process.env.DATA_DIR || __dirname) : (s.step === 'files' ? path.join(__dirname, '..', 'public') : { db: H.D.db, DATA_DIR: process.env.DATA_DIR, getSettings: () => ({}), noTest: () => '' })); }
  catch (e) { results[s.step] = { status: 'down', error: String(e && e.message) }; }
  const err = String((results[s.step] && results[s.step].error) || '');
  assert.strictEqual(/is not a function/.test(err), false, 'خطوة ' + s.step + ' مابترجعش «is not a function» — ' + err);
}
// (٣) الحالتين المكسورين قبل الإصلاح بقوا حالة حقيقية
assert.ok(['ok', 'warn', 'checking', 'unknown', 'down'].includes(String(results.quota.status)), 'quota بيرجع حالة معروفة — الفعلي ' + results.quota.status);
assert.strictEqual(/is not a function/.test(String(results.quota.error || '')), false, 'quota مش «is not a function»');
assert.ok(['ok', 'warn'].includes(String(results.test_bypass_env.status)), 'test_bypass_env بيرجع ok/warn — الفعلي ' + results.test_bypass_env.status);
// (٤) فشل مغلق: مفتاح تجاوز مفتوح بره التيست = warn · جوّه التيست = ok
const saved = { DIZIEL_TEST: process.env.DIZIEL_TEST, NODE_ENV: process.env.NODE_ENV, DIZIEL_BREAKGLASS: process.env.DIZIEL_BREAKGLASS };
process.env.DIZIEL_BREAKGLASS = '1';
process.env.NODE_ENV = 'production';
delete process.env.DIZIEL_TEST;
const outside = C.testBypassCheck();
assert.strictEqual(outside.status, 'warn', 'بره التيست: مفتاح مفتوح ⇒ warn — الفعلي ' + outside.status);
assert.ok((outside.env || []).includes('DIZIEL_BREAKGLASS'), 'السبب مسمّى: DIZIEL_BREAKGLASS');
process.env.NODE_ENV = 'test';
const inside = C.testBypassCheck();
assert.strictEqual(inside.status, 'ok', 'جوّه التيست: مفتاح مفتوح متوقع ⇒ ok — الفعلي ' + inside.status);
process.env.DIZIEL_BREAKGLASS = '';
const none = C.testBypassCheck();
assert.strictEqual(none.status, 'ok', 'من غير مفاتيح ⇒ ok — الفعلي ' + none.status);
for (const k of Object.keys(saved)) { if (saved[k] == null) delete process.env[k]; else process.env[k] = saved[k]; }
console.log('HEALTH-FALSE-DOWN PASS ' + JSON.stringify({ steps: steps.length, missing: 0, quota: results.quota.status, test_bypass_env: results.test_bypass_env.status, outside: 'warn', inside: 'ok' }));
H.done(null, { pass: _checks, fail: 0 });
