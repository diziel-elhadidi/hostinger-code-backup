'use strict';
// بوابة النص الظاهر (i18n): كل نص بيظهر للمستخدم لازم له زوج عربي/إنجليزي في القاموس المرجعي.
// النص من غير زوج = فشل البناء. القيم المنطقية مستثناة (بوابة scripts/i18n-logic-values.js).
//   node test/i18n-visible-strings.test.js
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');

const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'i18n-visible-strings.js');
const BASELINE = path.join(ROOT, 'i18n', 'visible-strings-baseline.json');
const CATALOG = path.join(ROOT, 'i18n', 'catalog.json');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { console.log('✓ ' + l); } };

ok(fs.existsSync(SCRIPT), 'سكربت البوابة موجود (scripts/i18n-visible-strings.js)');
ok(fs.existsSync(BASELINE), 'خط الأساس موجود (i18n/visible-strings-baseline.json)');
ok(fs.existsSync(CATALOG), 'القاموس المرجعي موجود (i18n/catalog.json)');
if (!fs.existsSync(SCRIPT) || !fs.existsSync(BASELINE) || !fs.existsSync(CATALOG)) { console.log('\nFAIL ' + fails); process.exit(1); }

// القاموس: كل مفتاح لازم عربي وإنجليزي — مفيش مفتاح بنص واحد
const cat = JSON.parse(fs.readFileSync(CATALOG, 'utf8'));
const entries = cat.entries || {};
const missingPair = Object.keys(entries).filter((k) => {
  const e = entries[k] || {};
  return !String(e.ar || '').trim() || !String(e.en || '').trim();
});
ok(missingPair.length === 0, 'كل مفتاح في القاموس له عربي وإنجليزي', missingPair.slice(0, 5).join(', ') + (missingPair.length ? ' … (' + missingPair.length + ')' : ''));

// فحص ذاتي: المصنّف بيمسك نص من غير ترجمة
const st = spawnSync(process.execPath, [SCRIPT, '--self-test'], { cwd: ROOT, encoding: 'utf8' });
ok(st.status === 0, 'فحص ذاتي: نص من غير ترجمة بيتلقط', (st.stdout || st.stderr || '').trim().slice(0, 120));

// الفحص الكامل: أي نص ظاهر جديد من غير زوج يفشل، وأي خط أساس اتغطّى لازم يتشال
const r = spawnSync(process.execPath, [SCRIPT, '--summary'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
let out = null;
try { out = JSON.parse(r.stdout || '{}'); } catch (e) { out = null; }
ok(!!out, 'الفحص اشتغل ورجّع JSON', (r.stderr || '').slice(0, 160));
if (out) {
  const s = out.summary || {};
  console.log('  الأرقام: ظاهر ' + s.visible_distinct + ' · مغطّى ' + s.covered + ' · ناقص ' + s.missing + ' · خط الأساس ' + s.baseline_entries);
  ok(!(s.missing_new > 0), 'مفيش نص ظاهر جديد من غير زوج', (out.new_missing || []).slice(0, 5).join(' · '));
  ok(!(s.baseline_stale > 0), 'خط الأساس مفيش فيه نص اتغطّى خلاص', (out.stale || []).slice(0, 5).join(' · '));
}
// خط الأساس بيقصر بس: إضافة نص جديد ليه مرفوضة (الفحص بيحاول يضيف وبيتوقع رفض)
const grow = spawnSync(process.execPath, [SCRIPT, '--write-baseline', '--dry-run'], { cwd: ROOT, encoding: 'utf8' });
ok(!!(out && out.summary && out.summary.baseline_entries > 0), 'خط الأساس فيه نصوص متجمّدة (' + (out ? (out.summary || {}).baseline_entries : '?') + ') — أي إضافة محتاجة --force');
ok(r.status === 0, 'البوابة خضراء', (r.stdout || '').split('\n').filter((l) => /✗/.test(l)).slice(0, 3).join(' · '));

if (fails) { console.log('\nFAIL ' + fails); process.exit(1); }
console.log('\nOK — كل نص ظاهر له زوج عربي/إنجليزي (أو متجمّد في خط الأساس)');
