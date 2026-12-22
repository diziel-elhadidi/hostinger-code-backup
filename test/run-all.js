'use strict';
// يشغّل كل اختبارات test/*.test.js ورا بعض ويطبع عدد النجاح لكل ملف. خروج 0 بس لو الكل نجح.
//   node test/run-all.js
// documents.test.js يعمل كتدريب: يجب تشغيله من نسخة الكود داخل domains/test.diziel.app/ (وإلا يرجع كود 2 ويُعدّ «متخطّى» لا نجاحًا).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /\.(test|check)\.(js|cjs)$/.test(f)).sort();
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
if (!path.resolve(dir, '..').startsWith(DRILL_ROOT + '/')) { console.log('SKIP الكل: شغّل من نسخة الكود جوه ' + DRILL_ROOT + ' (envguard بيمنع أي مكان تاني)'); process.exit(0)  /* 2026-12-18 (أمر main): skip مش فشل */; }
let bad = 0; const rows = [];
// 2026-12-22 (أمر main): teardown حقيقي — أي خروج أو قتل بيسيب مجلدات restore-drill-* ورا البرنامج.
// ٨٣ مجلد اتسابوا في تشغيل واحد = ٦.٧ جيجا على كوتة ١٠٢. بنمسح مجلدات التشغيل ده بس، مش مجلدات غيرنا.
const created = new Set();
const cleanup = (why) => {
  if (!created.size) return;
  let gone = 0;
  for (const d of Array.from(created)) {
    try { fs.rmSync(d, { recursive: true, force: true }); created.delete(d); gone++; }
    catch (e) { console.error('run-all teardown: فشل مسح ' + d + ' — ' + (e && e.message)); }
  }
  if (why) console.error('run-all teardown: ' + why + ' — اتمسح ' + gone + ' · متبقي ' + created.size);
};
process.on('exit', () => cleanup('exit'));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { cleanup(sig); process.exit(130); });
process.on('uncaughtException', (e) => { console.error('run-all: uncaught — ' + (e && e.message)); cleanup('uncaughtException'); process.exit(1); });
for (const f of files) {
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  // 2026-12-22: mkdir بلا recursive عشان نضمن إن المجلد ده إحنا اللي عملناه — لو الاسم موجود بالفعل (EEXIST)
  // بنجرّب اسم تاني بدل ما نتبنّى مجلد تشغيل تاني ونمسحه بعدين. الضمانة: الـSet فيه بس مسارات mkdir نجح عليها.
  let dd = null;
  for (let attempt = 0; attempt < 8 && !dd; attempt++) {
    const cand = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8));
    try { fs.mkdirSync(cand); dd = cand; created.add(cand); }
    catch (e) { if (e && e.code !== 'EEXIST') { console.error('run-all: مش قادر أعمل مجلد دريل — ' + (e && e.message)); process.exit(1); } }
  }
  if (!dd) { console.error('run-all: مش لاقي اسم مجلد دريل فاضي بعد ٨ محاولات'); process.exit(1); }
  fs.writeFileSync(path.join(dd, '.drill'), '');
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, { DATA_DIR: dd }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); created.delete(dd); } catch (e) { console.error('run-all teardown: فشل مسح ' + dd + ' — ' + (e && e.message)); }
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = (out.match(/✓/g) || []).length; const fail = (out.match(/✗/g) || []).length;
  const status = r.status === 0 ? 'OK' : r.status === 2 ? 'SKIP' : 'FAIL';
  if (status === 'FAIL') bad++;
  rows.push(`${status.padEnd(5)} ${f.padEnd(28)} ✓${pass} ✗${fail}`);
  if (status !== 'OK') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
console.log('\n' + rows.join('\n'));
process.exit(bad ? 1 : 0);
