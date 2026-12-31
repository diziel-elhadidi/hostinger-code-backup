'use strict';
// بوابة «الترجمة على مسار عرض بس»: ممنوع tr()/t() في مقارنة أو شرط أو SQL أو مفتاح كائن.
// القاعدة (قرار محمد ٢٢ ديسمبر ٢٠٢٦): الترجمة تغيّر النص الظاهر بس، وعمرها ما تغيّر قيمة كود.
//   node test/i18n-display-only.test.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'i18n-display-only.js');
const BASELINE = path.join(ROOT, 'i18n', 'display-only-baseline.json');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

ok(fs.existsSync(SCRIPT), 'سكربت البوابة موجود (scripts/i18n-display-only.js)');
ok(fs.existsSync(BASELINE), 'خط الأساس موجود (i18n/display-only-baseline.json)');
if (!fs.existsSync(SCRIPT) || !fs.existsSync(BASELINE)) { console.log('\nFAIL ' + fails); process.exit(1); }

const st = spawnSync(process.execPath, [SCRIPT, '--self-test'], { cwd: ROOT, encoding: 'utf8' });
ok(st.status === 0, 'فحص ذاتي: ترجمة في مقارنة/SQL بتتلقط', (st.stdout || st.stderr || '').trim().slice(0, 120));

const r = spawnSync(process.execPath, [SCRIPT, '--json'], { cwd: ROOT, encoding: 'utf8' });
let out = null;
try { out = JSON.parse(r.stdout || '{}'); } catch (e) { out = null; }
ok(!!out, 'الفحص اشتغل ورجّع JSON', (r.stderr || '').slice(0, 160));
if (out) {
  ok(!(out.fresh > 0), 'مفيش ترجمة جديدة على مسار منطق', (out.fresh_hits || []).slice(0, 3).map((h) => h.file + ':' + h.line).join(' · '));
  ok(!(out.stale > 0), 'خط الأساس مفيش فيه مدخلات اتصلحت', (out.stale || []).slice(0, 3).join(' · '));
}
ok(r.status === 0, 'البوابة خضراء', (r.stdout || '').split('\n').filter((l) => /✗/.test(l)).slice(0, 3).join(' · '));

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — الترجمة على مسار العرض بس');
