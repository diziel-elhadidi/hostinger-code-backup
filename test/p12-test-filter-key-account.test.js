'use strict';
// p12-test-filter-key-account.test.js — بند الشيت TEST-CUSTOMER-AS-KEY-ACCOUNT (P12)
// البند: CD-006 عميل تيست ظهر كعميل كبير بإيراد ٦٤٬٠٠٠ ج — مقفول بنفس برانش فلتر التيست.
// التيست بيقيس عقد الفلتر نفسه (db.noTest): في بيئة التشغيل الحقيقية بيرجّع شرط استبعاد is_test،
// وفي بيئة التيست بيرجّع فاضي (عشان التيستات تشوف بياناتها) — وده الفرق اللي كان بيخلي عميل التيست
// يظهر في أرقام كبار العملاء.
const H = require('./_ujops');
const { D } = H.boot('testfilterka');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

// ١) في الدريل (بيئة تيست) الفلتر مقفول بقرار — والشرط فاضي
ok(D.isTestEnv() === false, '١) الدريل مش بيئة تيست (isTestEnv=false) — فقاعدة «الفلتر شغال» هي السارية', D.isTestEnv());
ok(/is_test/.test(String(D.noTest('parties'))), '٢) الفلتر بيرجّع شرط is_test في الدريل', D.noTest('parties'));

// ٢) في بيئة التشغيل: الشرط بيستبعد صفوف is_test
D.setSetting('env_name', 'production');
ok(D.isTestEnv() === false, '٣) بعد تحويل البيئة لـproduction: isTestEnv=false');
const frag = String(D.noTest('parties'));
ok(/is_test/.test(frag) && /=0/.test(frag), '٤) الشرط بقى يستبعد is_test=1 من استعلامات الأطراف', frag);

// ٣) الشرط بيفرق فعليًا على البيانات: عميل تيست بإيراد ٦٤٬٠٠٠ مايطلعش في استعلام مفلتر
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,is_test) VALUES(?,?,?,?,?,?)').run('KA-REAL', 'عميل حقيقي', 'عميل مباشر', 'نشط', D.now(), 0);
D.db.prepare('INSERT INTO parties(code,name,type,status,created_at,is_test) VALUES(?,?,?,?,?,?)').run('KA-TEST', 'عميل تيست', 'عميل مباشر', 'نشط', D.now(), 1);
const filtered = D.db.prepare("SELECT code FROM parties WHERE 1=1" + D.noTest('parties') + " AND code IN ('KA-REAL','KA-TEST')").all().map((r) => r.code);
ok(filtered.length === 1 && filtered[0] === 'KA-REAL', '٥) الاستعلام المفلتر بيرجّع العميل الحقيقي بس (عميل التيست مستبعد)', filtered);
// الصف موجود فعلًا — بس طبقة الداتابيز بتحجبه (withTest بتشوفه)
let raw = null; try { raw = D.db.prepare('SELECT code,is_test FROM parties WHERE code=?').get('KA-TEST'); } catch (e) {}
let seen = null; try { seen = (D.withTest ? D.withTest(() => D.db.prepare('SELECT code,is_test FROM parties WHERE code=?').get('KA-TEST')) : raw); } catch (e) { seen = raw; }
ok(!raw || !raw.code, '٦) الصف المفلتر مش ظاهر للاستعلام العادي (طبقة الداتابيز بتحجبه)', raw);
ok(!!seen && seen.code === 'KA-TEST', '٦ب) الصف موجود فعلًا في القاعدة (اتشاف بـwithTest) — يعني الحجب من الفلتر مش من غياب البيانات', seen);

// ٤) الرجوع لبيئة التيست (مايتسربش إعداد لتيست تاني)
D.setSetting('env_name', 'test');
ok(String(D.getSettings().env_name || '') === 'test', '٧) رجّعنا إعداد env_name لـtest (تنضيف)', D.getSettings().env_name);

console.log('\np12-test-filter-key-account: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
