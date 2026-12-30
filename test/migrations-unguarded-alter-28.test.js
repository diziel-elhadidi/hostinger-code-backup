'use strict';
// ============================================================================
// test/migrations-unguarded-alter-28.test.js — MIGRATIONS-UNGUARDED-ALTER-28
//   البند اتفتح على «٢٨ ALTER من غير pragma_table_info». التحقق سطر بسطر طلّع إن
//   **كل الـ٢٨ محميين فعلًا** — الفحص القديم كان بياخد أول pragma في النافذة بس
//   ويقارنه بالجدول، فكان بيعلّم كود محمي كخطر (devices.js:14 محمي على نفس السطر
//   وكان بيتقرا خطر لأن أول pragma في النافذة كان لجدول sessions).
//   اللي اتعمل: تصحيح الفحص ليعرف الأشكال الأربعة الحقيقية + حارس يمنع التكرار.
//   التيست ده بيثبت إن الفحص الجديد **بيمسك** غير المحمي فعلًا (مفيش false negative)
//   وبيعدّي المحمي، وإن الشجرة الحالية صفر خطر.
//   node test/migrations-unguarded-alter-28.test.js
// ============================================================================
const fs = require('fs');
const os = require('os');
const path = require('path');
const H = require('./_evharness').boot('mig28');
const MA = require('../ops/migrations-audit');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dz-mig-fixture-'));
const w = (name, body) => fs.writeFileSync(path.join(dir, name), body);

// (أ) غير محمي خالص — لازم يتلقط
w('a-unguarded.js', "D.db.exec('ALTER TABLE ops ADD COLUMN x TEXT');\n");
// (ب) محمي على نفس السطر
w('b-sameline.js', "if (!db.prepare('PRAGMA table_info(ops)').all().some(c => c.name === 'y')) db.exec('ALTER TABLE ops ADD COLUMN y TEXT');\n");
// (ج) محمي بهيلبر جدوله حرفي
w('c-helper.js', "function cols(t) { return db.prepare('PRAGMA table_info(' + t + ')').all().map(c => c.name); }\nif (!cols('ops').includes('z')) db.exec('ALTER TABLE ops ADD COLUMN z TEXT');\n");
// (د) محمي بـSet مبني من pragma
w('d-set.js', "const lc = new Set(db.prepare('PRAGMA table_info(ops)').all().map(c => c.name));\nif (!lc.has('w')) db.exec('ALTER TABLE ops ADD COLUMN w TEXT');\n");
// (هـ) محمي بـtry/catch بيسكت
w('e-trycatch.js', "try { db.exec('ALTER TABLE ops ADD COLUMN v TEXT'); } catch (e) { }\n");
// (و) الحماية لجدول تاني — لازم يتلقط (ده بالظبط اللي الفحص القديم كان بيغلط فيه بالعكس)
w('f-othertable.js', "if (!db.prepare('PRAGMA table_info(other)').all().some(c => c.name === 'u')) db.exec('ALTER TABLE ops ADD COLUMN u TEXT');\n");

const fx = MA.scan({ root: dir });
const lvl = (f) => (fx.unsafe.find((u) => u.file === f) || fx.safe.find((u) => u.file === f) || {}).level;
const byOf = (f) => (fx.safe.find((u) => u.file === f) || {}).by;

H.ok('أ) ALTER بلا أي حماية → يتلقط خطر', lvl('a-unguarded.js') === 'unguarded', String(lvl('a-unguarded.js')));
H.ok('ب) حماية على نفس السطر → محمي', lvl('b-sameline.js') === 'guarded', String(lvl('b-sameline.js')) + ' · ' + byOf('b-sameline.js'));
H.ok('ج) حماية بهيلبر cols(\'ops\') → محمي', lvl('c-helper.js') === 'guarded', String(lvl('c-helper.js')) + ' · ' + byOf('c-helper.js'));
H.ok('د) حماية بـSet مبني من pragma → محمي', lvl('d-set.js') === 'guarded', String(lvl('d-set.js')) + ' · ' + byOf('d-set.js'));
H.ok('هـ) try/catch بيسكت → مش خطر', lvl('e-trycatch.js') !== 'unguarded', String(lvl('e-trycatch.js')));
H.ok('و) حماية لجدول تاني مابتعديش → خطر', lvl('f-othertable.js') === 'unguarded', String(lvl('f-othertable.js')));
H.ok('أ) العدد الكلي في الـfixtures ٦', fx.alters === 6, 'ALTER: ' + fx.alters);

// الحارس: الشجرة الحالية صفر ALTER غير محمي — أي ALTER جديد بلا حماية بيفشّل التيست
const r = MA.scan();
H.ok('حارس) الشجرة كلها: مفيش ALTER غير محمي', r.unsafe.length === 0, r.unsafe.map((u) => u.file + ':' + u.line + ' ' + u.table).join(' · ') || 'صفر');
H.ok('حارس) الفحص لسه بيقرا الشجرة كلها', r.scanned > 500 && r.alters > 200, 'ملفات: ' + r.scanned + ' · ALTER: ' + r.alters);
const byKinds = {};
for (const s of r.safe) byKinds[String(s.by || s.level).split(':')[0]] = (byKinds[String(s.by || s.level).split(':')[0]] || 0) + 1;
H.ok('حارس) أشكال الحماية اللي اتعرّفت', true, JSON.stringify(byKinds));

H.done();
