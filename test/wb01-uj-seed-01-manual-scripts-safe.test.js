'use strict';
// ============================================================================
// test/wb01-uj-seed-01-manual-scripts-safe.test.js — WB-01 · UJ-SEED-01
//   البندين دول سكربتات يدوية مقصودة (بتشغّل بإيد على مجلد بيانات معيّن)،
//   فمش المفروض تتوصل بتايمر ولا بمسار API — التوصيل الغلط هنا بيكتب داتا.
//   اللي محتاج حماية هو قاعدة الأمان بتاعتهم، والتيست ده بيثبتها:
//     • scripts/seedops.js بيزرع صفوف is_test=1 بس (مايلمسش أي صف حقيقي).
//     • scripts/complete-test-waybill.js بيقف بـSTOP لو العملية مش موجودة أو مش is_test=1.
//   node test/wb01-uj-seed-01-manual-scripts-safe.test.js
// ============================================================================
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { DatabaseSync } = require('node:sqlite');
const H = require('./_evharness').boot('manualscripts');

const ROOT = path.join(__dirname, '..');
const mkdir = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-test-manual-')); fs.writeFileSync(path.join(d, '.drill'), ''); return d; };
const run = (script, dir, args) => {
  try { return { out: execFileSync(process.execPath, [path.join(ROOT, script)].concat(args || []), { cwd: ROOT, env: Object.assign({}, process.env, { DATA_DIR: dir, APP_ENV: 'drill' }), encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }), rc: 0 }; }
  catch (e) { return { out: String((e.stdout || '') + (e.stderr || '')), rc: e.status === undefined ? -1 : e.status }; }
};

// ١) seedops: كل اللي بيزرعه موسوم is_test=1
const d1 = mkdir();
const r1 = run('scripts/seedops.js', d1, []);
const db1 = new DatabaseSync(path.join(d1, 'app.db'));
const opRow = db1.prepare("SELECT count(*) AS n, sum(CASE WHEN CAST(is_test AS REAL)=1 THEN 1 ELSE 0 END) AS t FROM operations").get();
const trRow = db1.prepare("SELECT count(*) AS n, sum(CASE WHEN CAST(is_test AS REAL)=1 THEN 1 ELSE 0 END) AS t FROM trucks").get();
H.ok('١) seedops اشتغل وزرع عمليات', Number(opRow.n) > 0, 'عمليات: ' + opRow.n + ' · rc=' + r1.rc);
H.ok('١) كل العمليات المزروعة is_test=1', Number(opRow.n) === Number(opRow.t), 'is_test: ' + opRow.t + '/' + opRow.n);
H.ok('١) كل العربيات المزروعة is_test=1', Number(trRow.n) === Number(trRow.t), 'is_test: ' + trRow.t + '/' + trRow.n);
// إعادة التشغيل آمنة: مفيش صفوف مضاعفة
const r2 = run('scripts/seedops.js', d1, []);
const opRow2 = db1.prepare("SELECT count(*) AS n FROM operations").get();
H.ok('١) إعادة التشغيل مابتضاعفش الصفوف', Number(opRow2.n) === Number(opRow.n), 'قبل: ' + opRow.n + ' · بعد: ' + opRow2.n + ' · rc=' + r2.rc);
db1.close();

// ٢) complete-test-waybill: بيقف STOP على قاعدة مفيهاش العملية (مفيش كتابة)
const d2 = mkdir();
const r3 = run('scripts/complete-test-waybill.js', d2, []);
const db2 = new DatabaseSync(path.join(d2, 'app.db'));
const wb = db2.prepare("SELECT count(*) AS n FROM bols").get();
H.ok('٢) السكربت وقف بـSTOP على قاعدة مفيهاش العملية', /STOP/.test(r3.out), (r3.out || '').split('\n').filter((l) => /STOP/.test(l)).join(' ').slice(0, 160));
H.ok('٢) مفيش بوليصة اتكتبت', Number(wb.n) === 0, 'بوليصة: ' + wb.n);
db2.close();

H.done();
