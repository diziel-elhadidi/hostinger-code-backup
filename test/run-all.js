'use strict';
// يشغّل كل اختبارات test/*.test.js ورا بعض ويطبع عدد النجاح لكل ملف. خروج 0 بس لو الكل نجح.
//   node test/run-all.js
// documents.test.js يعمل كتدريب: يجب تشغيله من نسخة الكود داخل domains/test.diziel.app/ (وإلا يرجع كود 2 ويُعدّ «متخطّى» لا نجاحًا).
// 2026-12-22 (أمر main): SKIP مش نجاح. المسار الغلط = فشل صريح، وصفر فحوص = فشل صريح.
// 2026-12-22 (أمر main): التدريب يبدأ من نسخة حقيقية منضّفة (548 جدول) مش مجلد فاضي (82).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f)).sort();
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';

// (١) المسار الغلط: الفحوص ما بتشتغلش أصلًا، فده خطأ مش تخطّي.
if (!path.resolve(dir, '..').startsWith(DRILL_ROOT + '/')) {
  console.error('FAIL: مسار غلط — شغّل من نسخة الكود جوه ' + DRILL_ROOT + ' (envguard بيمنع أي مكان تاني).');
  console.error('FAIL: ده مش SKIP — صفر فحص اتشغّل، فمفيش أي نتيجة تتحسب.');
  process.exit(1);
}

// (٢) قالب التدريب: نسخة حقيقية منضّفة. من غيرها الفحوص بتقع على مخطط ناقص، فمفيش دليل.
const seed = require('./_drillseed');
const tpl = seed.ensureTemplate({});
if (!tpl.template) {
  console.error('FAIL: مفيش قالب تدريب — ' + (tpl.reason || 'سبب غير معروف'));
  console.error('FAIL: تشغيل الفحوص على قاعدة فاضية (82 جدول) مش دليل، فمش بنشغّلها.');
  process.exit(1);
}
console.log('SEED ' + (tpl.reused ? '(معاد استخدامه) ' : '(جديد) ') + 'tables=' + tpl.tables + (tpl.source ? ' from=' + path.basename(tpl.source) : '') + (tpl.scrubbed && tpl.scrubbed.cols !== undefined ? ' masked_cols=' + tpl.scrubbed.cols + ' masked_rows=' + tpl.scrubbed.rows : ''));
if (tpl.tables > 0 && tpl.tables < 500) console.log('WARN: القالب فيه ' + tpl.tables + ' جدول — أقل من مخطط برود (548).');

let bad = 0, checks = 0, skipped = 0, okFiles = 0; const rows = [];
for (const f of files) {
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  const dd = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8));
  seed.seedDrill(dd, tpl.template);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { DATA_DIR: dd }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); } catch (e) {}
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = (out.match(/✓/g) || []).length; const fail = (out.match(/✗/g) || []).length;
  checks += pass + fail;
  const status = r.status === 0 ? 'OK' : r.status === 2 ? 'SKIP' : 'FAIL';
  if (status === 'SKIP') skipped++;
  if (status === 'OK') okFiles++;
  if (status === 'FAIL') bad++;
  rows.push(`${status.padEnd(5)} ${f.padEnd(34)} ✓${pass} ✗${fail}`);
  if (status !== 'OK') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
seed.dropTemplate();
console.log('\n' + rows.join('\n'));
console.log(`\nTOTAL checks=${checks} ok_files=${okFiles} skipped_files=${skipped} failed_files=${bad} of ${files.length}`);

// (٣) صفر فحص = مفيش دليل. فشل صريح بدل «كله تمام».
if (checks === 0) {
  console.error('FAIL: لم يُشغَّل أي فحص — ' + files.length + ' ملف، كلهم SKIP أو بلا فحوص.');
  process.exit(1);
}
if (bad) process.exit(1);
// (٤) التخطّي بسبب شرط مش متحقق = تحذير، مش نجاح ومش فشل.
if (skipped) console.log('WARN: ' + skipped + ' ملف متخطّى (شرط مش متحقق) — مش فشل، بس مش دليل برضه.');
process.exit(0);
