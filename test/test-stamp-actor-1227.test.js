'use strict';
// ============================================================================
// TEST-STAMP-ACTOR-1227 — أمر محمد ٢٧ ديسمبر (عبر main):
// «الصفوف اللي بتتعمل من حساب is_test=1 أو في رحلة تجريبية تتوسم is_test=1 صراحة».
//
//   node test/test-stamp-actor-1227.test.js
//
// السبب: isTestEnv() بترجّع false على برود (env_name="dashboard")، فرحلة تجريبية بحساب تيست
// كانت بتتسجل is_test=0 — تفضل ظاهرة في الشاشات وتفلت من التصفير.
// التيست بيثبت: الحساب التيست → is_test=1 · الحساب العادي → 0 · جوه withTest() → 1.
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
if (c1) ok(Number(stampOf(c1)) === 1, 'صف اتعمل من حساب is_test=1 → is_test=1 (مش 0)', stampOf(c1));

// ---- ٢) صف من حساب عادي على نفس البيئة → is_test=0
let c2 = null;
try { c2 = D.insert('trucks', { type: 'تريلا', head_plate: 'أ ب ج 9102', status: 'متاحة' }, realUser); } catch (e) { }
ok(!!c2, 'الصف التاني اتعمل من حساب عادي', c2);
if (c2) ok(Number(stampOf(c2)) === 0, 'صف اتعمل من حساب عادي → is_test=0 (مفيش وسم زيادة)', stampOf(c2));

// ---- ٣) صف جوه رحلة تجريبية (withTest) → is_test=1
let c3 = null;
try { D.withTest(() => { c3 = D.insert('trucks', { type: 'تريلا', head_plate: 'أ ب ج 9103', status: 'متاحة' }, realUser); }); } catch (e) { }
ok(!!c3, 'صف الرحلة التجريبية اتعمل', c3);
if (c3) ok(Number(stampOf(c3)) === 1, 'صف جوه withTest() → is_test=1', stampOf(c3));

console.log('\n' + (fail ? 'FAILED ' : 'OK ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
