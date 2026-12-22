'use strict';
// test/plate-normalize-20261222.test.js — 2026-12-22 · PLATE-NORMALIZE-AT-WRITE
// قرار محمد: اللوحة تتحفظ بشكل قانوني واحد وقت الكتابة. مجموعتين (حروف + أرقام بأي ترتيب)
// → «حروف منفصلة بمسافة ثم أرقام». أي حاجة تانية (٣ مجموعات · شرطة · لاتيني · رمز) تتساب بالحرف.
const fs = require('node:fs'); const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else console.log('✓ ' + l); };
const DIR = require('./_drill').mk('plate-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const D = require('../db'); const ID = require('../identity');

// ١) الشكل القانوني
ok(ID.canonPlate('1897 ط و ع') === 'ط و ع 1897', 'أرقام قبل حروف → حروف ثم أرقام', ID.canonPlate('1897 ط و ع'));
ok(ID.canonPlate('ط و ع 1897') === 'ط و ع 1897', 'الشكل القانوني بيفضل زي ما هو');
ok(ID.canonPlate('طوع1897') === 'ط و ع 1897', 'حروف وأرقام ملزوقة → حروف منفصلة ثم أرقام', ID.canonPlate('طوع1897'));
ok(ID.canonPlate('١٨٩٧ ط و ع') === 'ط و ع 1897', 'أرقام عربية → إنجليزية', ID.canonPlate('١٨٩٧ ط و ع'));

// ٢) اللي مش مطابق للقاعدة بيتساب بالحرف
for (const v of ['أ ب ج 1234', 'OWN-1234', 'ط/ع/1234', '1234']) ok(ID.canonPlate(v) === v, 'مش مطابق → زي ما هو: ' + v, ID.canonPlate(v));

// ٣) الميجريشن: بيلمس المطابق بس
const cols = new Set(D.db.prepare('PRAGMA table_info("trucks")').all().map((r) => r.name));
if (!cols.has('head_plate')) D.db.exec('ALTER TABLE trucks ADD COLUMN head_plate TEXT');
D.db.prepare("INSERT INTO trucks(code, head_plate) VALUES('T1','1897 ط و ع')").run();
D.db.prepare("INSERT INTO trucks(code, head_plate) VALUES('T2','أ ب ج 1234')").run();
D.db.prepare("INSERT INTO trucks(code, head_plate) VALUES('T3','OWN-1234')").run();
ID.migrate(D.db);
const g = (c) => (D.db.prepare('SELECT head_plate FROM trucks WHERE code=?').get(c) || {}).head_plate;
ok(g('T1') === 'ط و ع 1897', 'الميجريشن وحّد الصف المطابق', g('T1'));
ok(g('T2') === 'أ ب ج 1234', 'الميجريشن ساب ٣ مجموعات زي ما هي', g('T2'));
ok(g('T3') === 'OWN-1234', 'الميجريشن ساب اللاتيني/الشرطة زي ما هي', g('T3'));

// ٤) الكتابة من مسار الحفظ (canonize) بتستخدم نفس القاعدة
const out = { head_plate: '1897 ط و ع' }; ID.canonize('trucks', out);
ok(out.head_plate === 'ط و ع 1897', 'canonize على الكتابة بيوحّد', out.head_plate);
const out2 = { head_plate: 'أ ب ج 1234' }; ID.canonize('trucks', out2);
ok(out2.head_plate === 'أ ب ج 1234', 'canonize مابيلمسش غير المطابق', out2.head_plate);

console.log(fails ? ('\nFAILED=' + fails) : '\nALL PASS');
process.exit(fails ? 1 : 0);
