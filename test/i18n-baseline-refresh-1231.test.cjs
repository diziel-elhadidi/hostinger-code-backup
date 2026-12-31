// I18N-BASELINE-REFRESH (٣١ ديسمبر ٢٠٢٦): خط الأساس كان متجمّد على ٣٩٨٤ نص والواقع ١٦٧٠٧،
// فالبوابة كانت بتقع فشل كاذب في كل نشرة. اتجدّد مرة واحدة بأمر محمد (--force) على release.
// الفحص ده بيثبت إن البوابة **لسه بتمسك**: أي نص ظاهر جديد من غير ترجمة بيوقّعها.
const fs = require('node:fs'), path = require('node:path'), { spawnSync } = require('node:child_process');
const assert = require('assert');
const ROOT = path.join(__dirname, '..');
const SCRIPT = path.join(ROOT, 'scripts', 'i18n-visible-strings.js');
const sum = () => {
  const r = spawnSync(process.execPath, [SCRIPT, '--summary'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return JSON.parse(r.stdout || '{}');
};
const base = sum();
assert.ok(base.summary && base.summary.baseline_entries > 5000, 'خط الأساس متجدّد (' + (base.summary || {}).baseline_entries + ')');
assert.strictEqual(Number(base.summary.missing_new), 0, 'خط الأساس الجديد مطابق للواقع — الجديد الناقص: ' + base.summary.missing_new);

// نص وهمي جديد من غير ترجمة — البوابة لازم تقع
const probe = path.join(ROOT, 'public', '_i18n_probe_1231.js');
const FAKE = 'نص وهمي للفحص — لازم يوقف البوابة';
try {
  fs.writeFileSync(probe, "// probe\nfunction p() { toast('" + FAKE + "'); }\n");
  const after = sum();
  assert.ok(Number(after.summary.missing_new) >= 1, 'النص الجديد اتلقط كـmissing_new — الفعلي ' + after.summary.missing_new);
  assert.ok((after.new_missing || []).some((x) => String(x).indexOf(FAKE) >= 0), 'النص الوهمي ظاهر في قايمة الجديد الناقص');
} finally { try { fs.unlinkSync(probe); } catch (e) { } }
const clean = sum();
assert.strictEqual(Number(clean.summary.missing_new), 0, 'وبعد شيله البوابة رجعت خضراء');
console.log('I18N-BASELINE-REFRESH PASS ' + JSON.stringify({ baseline: clean.summary.baseline_entries, missing_new_after_probe: 'caught', visible: clean.summary.visible_distinct }));
