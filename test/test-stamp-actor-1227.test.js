'use strict';
// ============================================================================
// TEST-STAMP-ACTOR-1227 — **اتعدّل ٢٨ ديسمبر ٢٠٢٦** (قرار محمد عبر main، بعد تشخيص client-docs-gate).
//
//   node test/test-stamp-actor-1227.test.js
//
// الحكم القديم (٢٧ ديسمبر): «الصف اللي بيتعمل من حساب is_test=1 أو جوه رحلة تجريبية يتوسم is_test=1».
// **الحكم الجديد (٢٨ ديسمبر):** «الوسم ميتحطش على أي صف اتعمله فاعل حقيقي — الوسم بيتحط من زارع
// البيانات التجريبية بس». السبب: الفلتر شغال في كل البيئات، فصف حقيقي متوسم test بيختفي عن كل
// قراءة (العميل بيرجع له «العميل مش موجود» في بوابة المستندات وكل طلب). TEST-STAMP-ACTOR بقى
// **تسجيل بس** — بيكتب سطر في اللوج ومابيوسمش.
//
// خريطة الفحوص القديمة → الجديدة (كل فحص قديم ليه بديله هنا، مفيش فحص اتشال):
//   «صف من حساب is_test=1 → is_test=1»  ⇒  «صف من حساب is_test=1 → is_test=0 (تسجيل بس)»
//   «صف من حساب عادي → is_test=0»       ⇒  نفسه (اتأكد)
//   «صف جوه withTest() → is_test=1»     ⇒  «صف جوه withTest() → is_test=0 (سياق عرض مش زارع)»
//   الوسم الصريح من الزارع (`is_test: 1`) ⇒ في test/test-stamp-actor-log-only.test.js
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('stampactor-');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('PASS ' + l); } };

const D = require('../db');

// ---- حسابين: واحد تيست وواحد عادي (بنستنسخ صف موجود عشان الأعمدة الإلزامية تفضل مرضية)
const any = (() => { try { return D.db.prepare('SELECT * FROM users LIMIT 1').get() || null; } catch (e) { return null; } })();
const mkUser = (uname, t) => {
  if (!any) { D.db.prepare("INSERT INTO users(username,is_test,role) VALUES(?,?,'sales')").run(uname, t); return; }
  const cols = Object.keys(any).filter((c) => c !== 'id');
  const vals = cols.map((c) => (c === 'username' ? uname : c === 'is_test' ? t : c === 'created_at' || c === 'updated_at' ? new Date().toISOString() : any[c]));
  D.db.prepare('INSERT INTO users (' + cols.map((c) => '"' + c + '"').join(',') + ') VALUES (' + cols.map(() => '?').join(',') + ')').run(...vals);
};
const testUser = 'qa.stamp1', realUser = 'real.stamp1';
let mkErr = null;
try { mkUser(testUser, 1); mkUser(realUser, 0); } catch (e) { mkErr = e.message; }
ok(!mkErr, 'الحسابين اتعملوا (تيست + عادي)', mkErr);

const stampOf = (code) => { try { let r = null; D.withTest(() => { r = D.db.prepare('SELECT is_test FROM trucks WHERE code=?').get(code) || null; }); return r ? r.is_test : null; } catch (e) { return 'ERR:' + e.message; } };

// ---- ١) صف من حساب تيست على بيئة مش تيست → is_test=1
let c1 = null;
try { c1 = D.insert('trucks', { type: 'تريلا', head_plate: 'أ ب ج 9101', status: 'متاحة' }, testUser); } catch (e) { mkErr = e.message; }
ok(!!c1, 'الصف اتعمل من حساب التيست', c1 || mkErr);
if (c1) ok(Number(stampOf(c1)) === 0, 'صف اتعمل من حساب is_test=1 → is_test=0 (تسجيل بس، مش وسم)', stampOf(c1));

// ---- ٢) صف من حساب عادي على نفس البيئة → is_test=0
let c2 = null;
try { c2 = D.insert('trucks', { type: 'تريلا', head_plate: 'أ ب ج 9102', status: 'متاحة' }, realUser); } catch (e) { }
ok(!!c2, 'الصف التاني اتعمل من حساب عادي', c2);
if (c2) ok(Number(stampOf(c2)) === 0, 'صف اتعمل من حساب عادي → is_test=0 (مفيش وسم زيادة)', stampOf(c2));

// ---- ٣) صف جوه رحلة تجريبية (withTest) → is_test=1
let c3 = null;
try { D.withTest(() => { c3 = D.insert('trucks', { type: 'تريلا', head_plate: 'أ ب ج 9103', status: 'متاحة' }, realUser); }); } catch (e) { }
ok(!!c3, 'صف الرحلة التجريبية اتعمل', c3);
if (c3) ok(Number(stampOf(c3)) === 0, 'صف جوه withTest() → is_test=0 (سياق عرض مش زارع)', stampOf(c3));

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
