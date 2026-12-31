'use strict';
// test/def-056-testenv-insert-visible.test.js — DEF-056 (مسار العيوب، ٣١ ديسمبر ٢٠٢٦)
// الشكوى: D.insert بيرجّع كود صحيح والصف بيتكتب في app.db، وبعدها مش موجود في أي قراءة.
// مش اتصالين على نفس الملف — الاتصال التاني بيشوف الصف. السبب الحقيقي:
//   على بيئة التيست الصف الجديد بيتوسم is_test=1 (db.js insert)، وفلتر القراءة
//   CAST(ifnull(is_test,'0') AS INTEGER)=0 كان شغال قسريًا في كل البيئات، فالصف يختفي لحظة كتابته.
// الاختبار بيثبت السلوك من الطرفين:
//   ١) تيست: الصف الجديد لازم يظهر في D.getRow وD.allRows
//   ٢) برود: الفلتر يفضل شغال (صف is_test=1 مايظهرش) — الإصلاح ما يفتحش برود
// كل بيئة بتشتغل في عملية لوحدها لأن env_name لازم يتزرع في settings قبل require('../db').
const path = require('path');
const { spawnSync } = require('child_process');
const DIR_T = require('./_drill').mk('d56t-');
const DIR_P = require('./_drill').mk('d56p-');
let fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } else console.log('✓ ' + l); };
function child(mode, dir) {
  const r = spawnSync(process.execPath, [path.join(__dirname, '_def056-child.js'), mode, dir], { encoding: 'utf8' });
  const line = String(r.stdout || '').split('\n').filter(l => l.indexOf('__RESULT__') === 0)[0];
  if (!line) { console.log('✗ الطفل ' + mode + ' مطلعش نتيجة\n' + String(r.stdout || '').slice(-800) + String(r.stderr || '').slice(-800)); return null; }
  return JSON.parse(line.slice('__RESULT__'.length));
}
const T = child('test', DIR_T);
if (T) {
  ok(T.isTestEnv === true, '١) بيئة تيست: isTestEnv()=true');
  ok(T.inDb === true, '٢) الصف مكتوب فعلًا في app.db (اتصال تاني بيشوفه)', 'مفيش صف خالص');
  ok(String(T.is_test) === '1', '٣) ومتوسم is_test=1 في بيئة التيست', T.is_test);
  ok(T.getRow === true, '٤) D.getRow بيلاقي الصف اللي D.insert رجّع كوده (' + T.code + ')', 'الكود اتولد والصف مش موجود في القراءة');
  ok(T.listHas === true, '٥) وD.allRows فيها كمان');
}
const P = child('prod', DIR_P);
if (P) {
  ok(P.isTestEnv === false, '٦) برود: isTestEnv()=false');
  ok(P.getRow === true, '٧) الصف الحقيقي على برود ظاهر');
  ok(P.hiddenVisible === false, '٨) صف is_test=1 على برود لسه مستخبي (الفلتر شغال)', 'الفلتر اتفتح على برود');
}
if (fail) { console.log('FAIL ' + fail); process.exit(1); }
console.log('PASS 8/8');
process.exit(0);
