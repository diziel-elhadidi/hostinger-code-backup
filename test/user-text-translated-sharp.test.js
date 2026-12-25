'use strict';
// test/user-text-translated-sharp.test.js — USER-TEXT-TRANSLATED
// بوابة «الترجمة على مسار عرض بس»: صفر نداء ترجمة في مقارنة/شرط/استعلام/مفتاح — النص المترجم للعرض مش للمنطق
const fs = require('node:fs'), path = require('node:path'), child_process = require('node:child_process');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (l, c, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + x : '')); } };

const script = path.join(ROOT, 'scripts/i18n-display-only.js');
ok('سكربت البوابة موجود', fs.existsSync(script));
let out = '', code = 0;
try {
  const r = child_process.spawnSync(process.execPath, [script, '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 90000 });
  out = String(r.stdout || '') + String(r.stderr || ''); code = r.status;
} catch (e) { out = String(e.message); code = -1; }
ok('البوابة بتشتغل', code === 0, code);
let data = null;
try { data = JSON.parse((out.match(/\{[\s\S]*\}/) || [out])[0]); } catch (e) { data = null; }
ok('البوابة بترجع نتيجة مقروءة', !!data, out.slice(0, 120));
const n = data ? (data.total != null ? data.total : (data.count != null ? data.count : null)) : null;
ok('صفر نداء ترجمة على مسار منطق', n === 0, n);
ok('مفيش نتائج جديدة على مسار المنطق', !data || data.fresh == null || data.fresh === 0, data && data.fresh);

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
process.exit(fail ? 1 : 0);
