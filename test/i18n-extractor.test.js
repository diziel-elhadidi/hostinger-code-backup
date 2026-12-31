'use strict';
// ============================================================================
// I18N-EXTRACTOR — أداة استخراج نصوص الترجمة من الكود
//   node test/i18n-extractor.test.js
//
// التيست بيشغّل الأداة الحقيقية (scripts/i18n-visible-strings.js --json) ويقرا مخرجاتها:
// لازم تطلع JSON سليم فيه ملخص بالأسطح التلاتة (HTML · JS · رسائل السيرفر)، والأرقام
// متسقة (مغطى + ناقص + معفى = إجمالي النصوص)، والحكم مطابق للكود الخروج.
// ============================================================================
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

const ROOT = path.join(__dirname, '..');
// المخرجات بتتكتب في ملف: الأداة بتعمل process.exit قبل ما الـstdout يتفضّى على pipe،
// فالتقاطها في ملف (زي ما البوابة بتعمل) هو الاستخدام الحقيقي.
const OUT = path.join(os.tmpdir(), 'dz-i18n-visible-' + process.pid + '.json');
const run = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'i18n-visible-strings.js'), '--json'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', fs.openSync(OUT, 'w'), 'pipe'] });
let data = null;
try { data = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { data = null; }

t('I18N-EXTRACTOR: الأداة بتطلع JSON سليم', () => {
  ok(data && data.summary, 'المخرجات مش JSON فيها summary — rc=' + run.status + ' stderr=' + String(run.stderr || '').slice(0, 120));
});

t('I18N-EXTRACTOR: الملخص فيه الأسطح والأرقام', () => {
  const s = data.summary;
  for (const k of ['visible_distinct', 'covered', 'logic_exempt', 'missing', 'missing_new', 'baseline_entries']) {
    ok(typeof s[k] === 'number', 'الحقل ' + k + ' مش رقم: ' + JSON.stringify(s[k]));
  }
  ok(s.visible_distinct > 1000, 'عدد النصوص الظاهرة صغير: ' + s.visible_distinct);
  ok(s.covered > 0, 'مفيش نص مغطى');
});

t('I18N-EXTRACTOR: الحساب متسق (مغطى + ناقص + معفى = الإجمالي)', () => {
  const s = data.summary;
  ok(s.covered + s.missing + s.logic_exempt === s.visible_distinct, 'المجموع: ' + (s.covered + s.missing + s.logic_exempt) + ' ≠ ' + s.visible_distinct);
});

t('I18N-EXTRACTOR: الحكم مطابق للكود الخروج (بوابة شغالة)', () => {
  const s = data.summary;
  if (s.missing_new > 0) ok(run.status !== 0, 'فيه ' + s.missing_new + ' نص جديد من غير ترجمة والأداة رجعت 0 (بوابة عمياء)');
  else ok(run.status === 0, 'مفيش نص ناقص جديد والأداة رجعت ' + run.status);
});

t('I18N-EXTRACTOR: النصوص الناقصة الجديدة جاية بملفاتها', () => {
  const list = data.new_missing || [];
  ok(Array.isArray(list), 'new_missing مش مصفوفة');
  ok(list.length === data.summary.missing_new, 'العدد مش مطابق: ' + list.length + ' ≠ ' + data.summary.missing_new);
  if (list.length) {
    const first = list[0];
    ok(typeof first.text === 'string' && first.text.length > 0, 'نص فاضي في القايمة');
    ok(Array.isArray(first.files) && first.files.length > 0, 'النص من غير ملف مصدر: ' + JSON.stringify(first));
  }
});

console.log('\ni18n-extractor: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
