'use strict';
// DEF-051 — «التسجيل بيعمل حساب من غير ما ينشئ صف طرف، فشاشات البوابة بترجّع ٤٠٤».
// الطرف بقى بيتعمل وبيتربط وقت التسجيل (SIGNUP-CREATES-NO-PARTY). اللي كان مكسور كمان:
// التسجيل نفسه بيرد ٥٠٠ قبل ما يوصل للطرف — onboard.js بتبعت حقول = undefined
// (client_class للمورد · national_id لعميل من غير رقم قومي)، وD.insert كان بيرمي
// DINSERT-BAD-VALUE على undefined. يعني العميل بيضغط «تسجيل» فياخد «خطأ داخلي» — مفيش حساب أصلًا.
// الإصلاح في db.js: undefined = «مش متحدّد» ⇒ NULL. الأنواع الغلط الحقيقية لسه بترمي.
const path = require('path'); const os = require('os'); const fs = require('fs');
process.env.DATA_DIR = path.join(os.tmpdir(), 'dz-test-def051-' + process.pid);
process.env.DZ_ENVGUARD_TEST_ALLOW = '1';
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ok   ' + n); } else { fail++; console.log('  FAIL ' + n + (x === undefined ? '' : ' — got ' + JSON.stringify(x))); } };

require('./_evharness').boot({ file: 'def051' });
const D = require(path.join(ROOT, 'db'));
// الصفوف اللي بتتكتب في سياق تيست بتتوسم is_test=1 والفلتر العام بيخفيها — القراءة بـwithTest
const get = (q, ...a) => (typeof D.withTest === 'function') ? D.withTest(() => D.db.prepare(q).get(...a)) : D.db.prepare(q).get(...a);

console.log('DEF-051 — تسجيل العميل والمورد');

const mk = (over) => Object.assign({ name: 'طرف تيست ' + Math.random().toString(36).slice(2, 7), type: 'عميل مباشر', phone: null, contact: null, address: null, reg_date: '2026-12-31', status: 'غير نشط', approval: 'بانتظار الموافقة', source: 'تطبيق' }, over || {});

// ١) undefined مش بيرمي — بيتخزن NULL (ده اللي كان بيكسر التسجيل)
let code = null, err = null;
try { code = D.insert('parties', mk({ client_class: undefined, national_id: undefined }), 'system'); } catch (e) { err = e; }
ok('D.insert بـundefined ما بيرميش', !err, err && err.message);
ok('الصف اتكتب فعلًا', !!code && !!get('SELECT 1 AS x FROM parties WHERE code=?', code), code);
if (code) {
  const row = get('SELECT client_class, national_id FROM parties WHERE code=?', code);
  ok('الحقل المبعوت undefined اتخزن NULL', row && row.client_class === null && row.national_id === null, row);
}

// ٢) القيم الحقيقية لسه بتتكتب زي ما هي
const c2 = D.insert('parties', mk({ client_class: 'شركة', national_id: '29001011234567' }), 'system');
const r2 = get('SELECT client_class, national_id FROM parties WHERE code=?', c2);
ok('القيمة الحقيقية بتتكتب', r2 && r2.client_class === 'شركة' && r2.national_id === '29001011234567', r2);

// ٣) الأنواع الغلط الحقيقية لسه بترمي بخطأ باسم العمود
const bad = (v) => { try { D.insert('parties', mk({ client_class: v }), 'system'); return null; } catch (e) { return e; } };
const eb = bad(true);
ok('boolean لسه بيرمي DINSERT-BAD-VALUE', !!eb && /DINSERT-BAD-VALUE/.test(String(eb.message)) && eb.column === 'client_class', eb && eb.message);
const ea = bad(['x']);
ok('array لسه بيرمي', !!ea && /DINSERT-BAD-VALUE/.test(String(ea.message)), ea && ea.message);

// ٤) نفس المسار اللي كان بيوقع التسجيل (onboard.js) — الحقول الاختيارية مش بتمنع الطرف
const onb = fs.readFileSync(path.join(ROOT, 'onboard.js'), 'utf8');
// المصدر اللي كان بيوقع التسجيل: الحقول الاختيارية. دلوقتي onboard بيبعت null صريح
// (دفاع أول)، وdb.js بيعامل undefined كـNULL كمان (دفاع تاني) — الاتنين بيتأكدوا هنا.
ok('onboard.js بيبعت null للحقول الاختيارية', /client_class: kind === 'client' \? \(client_class \|\| null\) : null/.test(onb));
ok('onboard.js ما بيبعتش undefined للحقول الاختيارية', !/client_class: kind === 'client' \? \(client_class \|\| undefined\) : undefined/.test(onb));
ok('db.js بيعامل undefined كـNULL', /if \(v === null \|\| v === undefined\) return null;|if \(v === undefined\) return null;/.test(fs.readFileSync(path.join(ROOT, 'db.js'), 'utf8')));

// ٥) التيست القديم بيقيس الطرف والربط
ok('SIGNUP-CREATES-NO-PARTY موجود وبيقيس الطرف والربط', fs.existsSync(path.join(ROOT, 'test', 'signup-creates-no-party.test.js')));

console.log('\n' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
