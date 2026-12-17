'use strict';
// يشغّل كل اختبارات test/*.test.js ورا بعض ويطبع عدد النجاح لكل ملف. خروج 0 بس لو الكل نجح.
//   node test/run-all.js
// documents.test.js بيشتغل كتدريب: لازم يتشغل من نسخة الكود جوه domains/test.diziel.app/ (وإلا بيرجع كود 2 ويتعدّ «اتخطّى» مش نجاح).
const { spawnSync } = require('node:child_process');
const fs = require('node:fs'); const path = require('node:path');
const dir = __dirname;
const files = fs.readdirSync(dir).filter((f) => /\.test\.js$/.test(f)).sort();
const DRILL_ROOT = '/home/u203575446/domains/test.diziel.app';
if (!path.resolve(dir, '..').startsWith(DRILL_ROOT + '/')) { console.log('SKIP الكل: شغّل من نسخة الكود جوه ' + DRILL_ROOT + ' (envguard بيمنع أي مكان تاني)'); process.exit(2); }
// 2026-12-17 (أمر main): بوابة التيست بترد 401 لكل نداء من غير كوكي dzgate، فالاختبارات
// كانت بتفشل على البوابة مش على الكود. بنحسب الكوكي من .testgate-token ونمرره للأبناء.
let GATE_ENV = {};
try {
  const crypto = require('node:crypto');
  const tok = fs.readFileSync(path.join(dir, '..', '.testgate-token'), 'utf8').trim();
  if (tok) GATE_ENV = { DZ_TEST_GATE_COOKIE: 'dzgate=' + crypto.createHmac('sha256', tok).update('diziel-test-gate-v1').digest('hex') };
} catch (e) { console.log('GATE_COOKIE: مش متاح (' + ((e && e.message) || e) + ')'); }
// 2026-12-17 (أمر main): أي سيرفر يشغله الهارنس بيتشغّل بـDZ_STAGING_NO_JOBS=1 — جوب النسخ ممنوع يشتغل جوه الاختبارات.
let bad = 0; const rows = [];
for (const f of files) {
  // كل اختبار ياخد DATA_DIR تدريب لوحده (restore-drill-<اسم> + .drill) وبيتمسح بعده
  const dd = path.join(DRILL_ROOT, 'restore-drill-t' + Math.random().toString(36).slice(2, 8)); fs.mkdirSync(dd, { recursive: true }); fs.writeFileSync(path.join(dd, '.drill'), '');
  const r = spawnSync(process.execPath, [path.join(dir, f)], { cwd: path.resolve(dir, '..'), encoding: 'utf8', timeout: 180000, env: Object.assign({}, process.env, GATE_ENV, { DATA_DIR: dd, DZ_STAGING_NO_JOBS: '1' }) });
  try { fs.rmSync(dd, { recursive: true, force: true }); } catch (e) {}
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = (out.match(/✓/g) || []).length; const fail = (out.match(/✗/g) || []).length;
  let status = r.status === 0 ? 'OK' : r.status === 2 ? 'SKIP' : 'FAIL';
  // 2026-12-17 (أمر main): ملف بيخرج 0 من غير أي تأكيد (✓0 ✗0) مش ناجح — ده «فاضي»، وبيتحسب فشل.
  if (status === 'FAIL' || status === 'EMPTY') bad++;
  // 2026-12-17: عدد الفحوص اللي الملف نفسه بيعلنه (N checks / N فحص / N cases / PASS n FAIL m)
  let claimed = 0;
  { const m1 = out.match(/(\d+)\s*(?:checks|static checks|فحص|فحوص|cases)/i); if (m1) claimed = parseInt(m1[1], 10) || 0;
    const m2 = out.match(/PASS\s*(\d+)/i); if (!claimed && m2) claimed = parseInt(m2[1], 10) || 0; }
  const real = Math.max(pass, claimed);
  if (status === 'OK' && real === 0) status = 'EMPTY';
  rows.push(`${status.padEnd(5)} ${f.padEnd(28)} ✓${pass} ✗${fail} n=${real}`);
  if (status === 'EMPTY') console.log('EMPTY: ' + f + ' — خرج 0 من غير أي تأكيد (✓0 ✗0)');
  if (status === 'FAIL') console.log(out.split('\n').filter((l) => /✗|FAILED|SKIP|Error/.test(l)).slice(0, 8).join('\n'));
}
console.log('\n' + rows.join('\n'));
const by = (st) => rows.filter((r) => r.startsWith(st)).length;
const okReal = rows.filter((r) => r.startsWith('OK')).length;
console.log('\nالإجمالي: ' + files.length + ' ملف · عدّى-بتأكيدات ' + okReal + ' · فاضي ' + by('EMPTY') + ' · فشل ' + by('FAIL') + ' · اتخطى ' + by('SKIP'));
process.exit(bad ? 1 : 0);
