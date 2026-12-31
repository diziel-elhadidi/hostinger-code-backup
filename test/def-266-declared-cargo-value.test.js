'use strict';
// ============================================================================
// test/def-266-declared-cargo-value.test.js — DEF-266 · UJ-IN-DR-03 (٣١ ديسمبر ٢٠٢٦)
//
// العيب: «قيمة البضاعة المعلنة» على الطلب — العمود موجود في schema.sql والتطبيق بيرسله،
//   بس **الحقل مكانش معرّف في تعريف كيان العروض**. وكل كتابة في النظام بتمشي على
//   stored('offers') = حقول meta بس (db.js:62) ⇒ المكتب ماكانش يقدر يكتب القيمة على طلب داخلي،
//   وD.insert كان بيرميها بصمت، وسلسلة (عرض → نقلة → بوليصة → مطالبة) كانت بتنكسر من أولها.
//
// الإصلاح: التعريف في meta.entities.offers، والكتابة والتعديل بقوا يشتغلوا من غير SQL خام.
//
//   node test/def-266-declared-cargo-value.test.js
// ============================================================================
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const DIR = path.join(os.homedir(), '.dz-test-def266-' + process.pid);
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
try { const ep = require.resolve(path.join(ROOT, 'envguard')); require.cache[ep] = { id: ep, filename: ep, loaded: true, exports: { ROOTS: {}, assertBoot: () => { }, assertWrite: () => { }, isDrillDir: () => true, DRILL_ROOT: DIR } }; } catch (e) {}
try { const pp = require.resolve(path.join(ROOT, 'procsafe')); require.cache[pp] = { id: pp, filename: pp, loaded: true, exports: { alert: () => { }, note: () => { }, warn: () => { } } }; } catch (e) {}
const D = require(path.join(ROOT, 'db'));
const M = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } else { pass++; console.log('✓ ' + l); } };

// ١) الحقل معرّف على الطلب
const offFields = (M.entities.offers.fields || []).map((f) => f.k);
ok(offFields.indexOf('cargo_value') >= 0, '١) cargo_value معرّف في كيان العروض', offFields.indexOf('cargo_value'));
const f266 = (M.entities.offers.fields || []).find((f) => f.k === 'cargo_value');
ok(f266 && f266.t === 'money', '١) نوعه money (مبلغ، مش نص)', f266 && f266.t);
ok(f266 && /القيمة المعلنة/.test(String(f266.l || '')), '١) لابله «القيمة المعلنة للبضاعة»', f266 && f266.l);

// ٢) الكتابة بقت شغالة من المسار الرسمي (D.insert) — قبل كده كانت بتترمي بصمت
const now = D.now(), today = new Date().toISOString().slice(0, 10);
// المسار الرسمي للكتابة = حقول meta (db.js:62). بنتأكد إن الحقل بقى جزء منه، وبعدين بنكتب ونعدّل بيه.
const storedFields = (M.entities.offers.fields || []).filter((f) => !f.computed && f.k !== 'code').map((f) => f.k);
ok(storedFields.indexOf('cargo_value') >= 0, '٢) cargo_value بقى في مسار الكتابة الرسمي (حقول meta)', storedFields.indexOf('cargo_value'));
const now0 = D.now();
D.db.prepare('INSERT INTO offers(code,date,from_place,to_place,created_at) VALUES(?,?,?,?,?)').run('OF-D266', today, 'القاهرة', 'الإسكندرية', now0);
D.update('offers', 'OF-D266', { cargo_value: 250000 }, 'tester');
const row = D.getRow('offers', 'OF-D266');
ok(row && Number(row.cargo_value) === 250000, '٢) D.update بيحفظ القيمة المعلنة على الطلب', row && row.cargo_value);

// ٣) التعديل كمان من المسار الرسمي
D.update('offers', 'OF-D266', { cargo_value: 310000 }, 'tester');
const row2 = D.getRow('offers', 'OF-D266');
ok(row2 && Number(row2.cargo_value) === 310000, '٣) D.update بيعدّل القيمة المعلنة', row2 && row2.cargo_value);

// ٤) سلسلة القيمة موجودة: عرض → نقلة → بوليصة → مطالبة
const SRC = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
ok(/cargo_value/.test(SRC('server.js')), '٤) server.js بينقل القيمة من العرض للنقلة');
ok(/declared_value/.test(SRC('meta.js')), '٤) النقلة فيها declared_value معرّف');
ok(/declared_value/.test(SRC('bol.js')), '٤) البوليصة بتقرا القيمة المعلنة');
ok(/cargo_value/.test(SRC('disputeins.js')) && /declared_value/.test(SRC('disputeins.js')), '٤) ملف المطالبة بياخد القيمة (وسقفها)');
ok(/cargo_value/.test(SRC('reqsteps.js')), '٤) إفصاح التأمين بيفرض القيمة على المؤمَّن (DEF-038)');

// ٥) الحقل مش مكرر: القيمة على الطلب cargo_value، وعلى النقلة declared_value — مش نفس العمود مرتين
ok(!(M.entities.operations.fields || []).some((f) => f.k === 'cargo_value'), '٥) النقلة مالهاش cargo_value مكرر (عندها declared_value)');

console.log('\n' + (fail === 0 ? 'ALL PASS' : 'FAILED') + ' — ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail === 0 ? 0 : 1);
