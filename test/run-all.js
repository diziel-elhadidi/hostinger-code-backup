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

// (٥) 2026-12-22: سقف (ratchet) — عدد تأكيدات «نص المصدر» + عدد الملفات اللي بتخرج ٠ بصفر فحوص.
//     لو زادوا → فشل. لو قلّوا → السقف بينزل لوحده. مفيش إضافة جديدة من غير ما حد ياخد باله.
function _srcAssertions() {
  let total = 0; const per = [];
  const reV = /(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:fs\.)?readFileSync\(([^;\n]{0,200})/g;
  for (const f of files) {
    let s; try { s = fs.readFileSync(path.join(dir, f), 'utf8'); } catch (e) { continue; }
    const vars = new Set(); let m;
    reV.lastIndex = 0;
    while ((m = reV.exec(s))) { if (/\.(js|html|json|css|md)['"]/.test(m[2])) vars.add(m[1]); }
    if (!vars.size) continue;
    let n = 0;
    for (const line of s.split('\n')) {
      if (!/(ok\(|t\.ok\(|assert|expect)/.test(line)) continue;
      for (const v of vars) {
        const esc = v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp('\\b' + esc + '\\b\\s*\\.\\s*(match|includes|indexOf|search)\\s*\\(').test(line) ||
            new RegExp('/[^/\\n]+/\\.test\\(\\s*' + esc + '\\s*\\)').test(line)) { n++; break; }
      }
    }
    if (n) { total += n; per.push(f + '=' + n); }
  }
  return { total, per };
}
{
  const zeroCheckFiles = rows.filter((r) => r.startsWith('OK') && /✓0 ✗0\s*$/.test(r)).map((r) => r.slice(6).trim().split(/\s+/)[0]);
  const sa = _srcAssertions();
  const RF = path.join(dir, '.ratchet.json');
  let prev = {}; try { prev = JSON.parse(fs.readFileSync(RF, 'utf8')) || {}; } catch (e) { }
  const cur = { src_assertions: sa.total, src_assertion_files: sa.per.length, zero_check_files: zeroCheckFiles.length };
  console.log('\nRATCHET src_assertions=' + cur.src_assertions + ' (في ' + cur.src_assertion_files + ' ملف) · zero_check_files=' + cur.zero_check_files);
  let worse = 0;
  for (const k of Object.keys(cur)) {
    if (prev[k] == null) continue;
    if (cur[k] > prev[k]) { console.error('FAIL(سقف): ' + k + ' زاد ' + prev[k] + ' → ' + cur[k] + ' — ممنوع تضيف تأكيد على نص الكود أو ملف بلا فحوص.'); worse++; }
  }
  if (zeroCheckFiles.length) console.log('ملفات بلا أي فحص: ' + zeroCheckFiles.join(', '));
  if (worse) process.exit(1);
  const next = {}; for (const k of Object.keys(cur)) next[k] = prev[k] == null ? cur[k] : Math.min(prev[k], cur[k]);
  if (JSON.stringify(next) !== JSON.stringify(prev)) { try { fs.writeFileSync(RF, JSON.stringify(next, null, 2)); console.log('RATCHET نزل السقف: ' + JSON.stringify(next)); } catch (e) { } }
}

// (٤) التخطّي بسبب شرط مش متحقق = تحذير، مش نجاح ومش فشل.
if (skipped) console.log('WARN: ' + skipped + ' ملف متخطّى (شرط مش متحقق) — مش فشل، بس مش دليل برضه.');
process.exit(0);
