'use strict';
// يشغّل كل اختبارات test/*.test.js ورا بعض ويطبع عدد النجاح لكل ملف. خروج 0 بس لو الكل نجح.
//   node test/run-all.js
// documents.test.js يعمل كتدريب: يجب تشغيله من نسخة الكود داخل domains/test.diziel.app/ (وإلا يرجع كود 2 ويُعدّ «متخطّى» لا نجاحًا).
// 2026-12-20 (أمر main): التخطّي مش مسموح يكون صامت — أي ملف بيرجع «متخطّى» لازم يكتب سبب مكتوب >= ٨ حروف،
// وإلا بيتحسب فشل. العدّاد الأخضر الكاذب ممنوع.
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f)).sort();
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
const MIN_REASON = 8;
if (!path.resolve(dir, '..').startsWith(DRILL_ROOT + '/')) { console.log('SKIP الكل: شغّل من نسخة الكود جوه ' + DRILL_ROOT + ' (envguard بيمنع أي مكان تاني)'); process.exit(0)  /* 2026-12-18 (أمر main): skip مش فشل */; }
let bad = 0; const rows = [];
// سبب التخطّي: من سطر SKIP في المخرجات، أو من DIZIEL_SKIP_REASON صراحةً
function skipReason(out) {
  const env = String(process.env.DIZIEL_SKIP_REASON || '').trim();
  if (env) return env;
  const line = (out.split('\n').find((l) => /^\s*SKIP\b/i.test(l)) || '').trim();
  return line.replace(/^\s*SKIP\s*[:：-]?\s*/i, '').trim();
}
for (const f of files) {
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  const dd = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8)); fs.mkdirSync(dd, { recursive: true }); fs.writeFileSync(path.join(dd, '.drill'), '');
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { DATA_DIR: dd }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); } catch (e) {}
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = (out.match(/✓/g) || []).length; const fail = (out.match(/✗/g) || []).length;
  let status = r.status === 0 ? 'OK' : r.status === 2 ? 'SKIP' : 'FAIL';
  let why = '';
  if (status === 'SKIP') {
    const reason = skipReason(out);
    if (reason.length < MIN_REASON) {
      status = 'FAIL';
      why = ' — تخطّي بلا سبب مكتوب (أقل من ' + MIN_REASON + ' حروف): "' + reason + '"';
    } else { why = ' — السبب: ' + reason; }
  }
  if (status === 'FAIL') bad++;
  rows.push(`${status.padEnd(5)} ${f.padEnd(28)} ✓${pass} ✗${fail}${why}`);
  if (status !== 'OK') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
console.log('\n' + rows.join('\n'));
process.exit(bad ? 1 : 0);
