'use strict';
// ============================================================================
// test/DEF-095-api-timeout-ui.test.cjs — DEF-095 (٣١ ديسمبر ٢٠٢٦)
//   البند: «مهلة النداء: ١٥ ثانية افتراضي وسقف ٦٠ للتقارير — كانت مش موجودة في app.js».
//   الدليل: بنستخرج التعريفات من public/app.js نفسه ونشغّلها، وبنقيس السلوك:
//   مسار عادي ⇒ 15000 · مسار تقارير/تصدير ⇒ 60000 · o.timeout صريح بيعدّي أي سقف.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + x : '')); } };

const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const pick = (re, name) => { const m = src.match(re); return m ? m[0] : null; };
const defs = [
  pick(/const API_TIMEOUT_MS\s*=\s*\d+;/, 'API_TIMEOUT_MS'),
  pick(/const API_LONG_TIMEOUT_MS\s*=\s*\d+;/, 'API_LONG_TIMEOUT_MS'),
  pick(/const API_LONG_PATH\s*=\s*\/[^\n]*?\/[a-z]*;/, 'API_LONG_PATH'),
  pick(/function apiTimeoutFor\(path, o\)\s*\{[\s\S]*?\n\}/, 'apiTimeoutFor'),
];
ok(defs.every(Boolean), '١) التعريفات الأربعة موجودة في public/app.js', defs.map((d) => (d ? 'ok' : 'missing')).join(','));
const ctx = {};
vm.createContext(ctx);
vm.runInContext(defs.join('\n') + '\nthis.apiTimeoutFor = apiTimeoutFor;', ctx);
const f = ctx.apiTimeoutFor;
ok(typeof f === 'function', '٢) apiTimeoutFor اشتغلت بعد الاستخراج', typeof f);
ok(f('operations') === 15000, '٣) نداء عادي ⇒ ١٥ ثانية', f('operations'));
ok(f('reports/sales') === 60000, '٤) مسار تقارير ⇒ ٦٠ ثانية', f('reports/sales'));
ok(f('export/offers') === 60000, '٥) مسار تصدير ⇒ ٦٠ ثانية', f('export/offers'));
ok(f('operations', { timeout: 120000 }) === 120000, '٦) o.timeout الصريح بيعدّي السقف', f('operations', { timeout: 120000 }));
ok(/new AbortController\(\)/.test(src) && /signal:\s*o\.signal \|\| _ac\.signal/.test(src), '٧) النداء نفسه مربوط بـAbortController (مش قيمة على الورق)', 'signal');
ok(/setTimeout\(\(\) => \{ try \{ _ac\.abort\(\); \}/.test(src), '٨) المؤقّت بيلغي النداء فعلاً', 'abort');

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + fail);
process.exit(fail ? 1 : 0);
