'use strict';
// ============================================================================
// TEST-FILTER-OWNER-INDEPENDENT (١ يناير ٢٠٢٧) — عيب منتج من التحقق على البناء المدموج:
//   فلتر عروض العميل كان:  !TEST_FLAG(offer) || (isTestEnv() && TEST_FLAG(party))
//   ⇒ عرض متوسم is_test وطرفه مش متوسم **يختفي في كل مكان، حتى على التيست**.
//   النتيجة: POST بيرجّع كود، GET بيرجّع ٤٠٤، والقوايم صفر — الطلب «بيضيع» من صاحبه.
// الحكم: وسم الطرف مش داخل في القرار. عرض تيست يبان في بيئة تيست، ويتخفي في برود.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + JSON.stringify(d))); } };

// ---------- ١) الشرط الجديد موجود في المسارين (عميل + وكيل) ----------
const fixed = SRC.match(/\(!K\.TEST_FLAG\(f\) \|\| D\.isTestEnv\(\)\)/g) || [];
ok(fixed.length === 2, '١) الشرط الجديد في مسارَي العميل والوكيل', fixed.length);
ok(!/\(D\.isTestEnv\(\) && K\.TEST_FLAG\(p\)\)/.test(SRC), '٢) وسم الطرف (p) خرج من القرار خالص');

// ---------- ٢) السلوك: ٤ حالات على الشرط الحقيقي ----------
const src = (SRC.match(/\(!K\.TEST_FLAG\(f\) \|\| D\.isTestEnv\(\)\)/) || [])[0];
ok(!!src, '٣) لقيت الشرط نفسه في الكود');
const visible = new Function('K', 'D', 'f', 'p', 'return ' + src);
// TEST_FLAG بياخد الصف نفسه — الفلتر بيوسم العرض (f) والطرف (p) بحاجات مختلفة
const K = { TEST_FLAG: (x) => !!(x && x.isTest === true) };
const env = (isTest) => ({ isTestEnv: () => isTest });
const OFF = { isTest: false }, OFF_T = { isTest: true }, P = { isTest: false }, P_T = { isTest: true };

// ١) عرض عادي في برود ⇒ يبان
ok(visible(K, env(false), OFF, P) === true, '٤) عرض عادي في برود ⇒ يبان');
// ٢) عرض تيست في بيئة تيست ⇒ يبان (ده اللي كان بيختفي)
ok(visible(K, env(true), OFF_T, P) === true, '٥) عرض تيست في بيئة تيست ⇒ يبان');
// ٣) عرض تيست في برود ⇒ يتخفي
ok(visible(K, env(false), OFF_T, P) === false, '٦) عرض تيست في برود ⇒ يتخفي');
// ٤) طرف متوسم وعرض عادي في برود ⇒ يبان (وسم الطرف مش داخل)
ok(visible(K, env(false), OFF, P_T) === true, '٧) طرف متوسم وعرض عادي ⇒ يبان');

// ---------- ٣) التحكم السلبي: الشرط القديم بيسقط في الحالتين ٢ و٤ ----------
const oldSrc = '(!K.TEST_FLAG(f) || (D.isTestEnv() && K.TEST_FLAG(p)))';
const oldVisible = new Function('K', 'D', 'f', 'p', 'return ' + oldSrc);
const partyFlagged = P_T;
ok(oldVisible(K, env(true), OFF_T, P) === false, '٨) القديم: عرض تيست + طرف مش متوسم في بيئة تيست ⇒ كان بيختفي (العيب)');
ok(oldVisible(K, env(true), OFF_T, partyFlagged) === true, '٩) القديم: كان بيبان بس لو الطرف كمان متوسم');

console.log('\nTEST-FILTER-OWNER-INDEPENDENT: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
