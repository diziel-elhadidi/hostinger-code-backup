'use strict';
// test/query-concat.test.js — ٢٠ ديسمبر ٢٠٢٦ (أمر main)
// الحارس اللي بيمنع تكرار عيب «لصق الاستعلام من غير فاصل»:
//   keyaccounts  → ناقص `AND` قبل الشرط
//   depositnotice → ناقص مسافة، فبقى `WHERE 1=1code=?` وبيرجع «الطلب غير موجود»
// البوابة: حالات صناعية للاتنين (لازم تتلقط) + فحص الريبو كله (لازم يطلع نضيف).
const path = require('node:path');
const { scanSource, scanRepo } = require('../scripts/check-query-concat');

let ok = 0, bad = 0;
const check = (name, cond) => { if (cond) { ok++; console.log('✓ ' + name); } else { bad++; console.log('✗ ' + name); } };

// ---- ١) عيب depositnotice: `WHERE 1=1` + noTest فاضي + `code=?` بدون مسافة ----
const deposit = [
  "const sql = 'SELECT code FROM offers WHERE 1=1' + D.noTest('offers') + 'code=?';",
].join('\n');
const d1 = scanSource(deposit, 'depositnotice.js');
check('نص بعد D.noTest من غير مسافة بيتلقط', d1.some((x) => x.rule === 'noTest-no-space-after'));
// النمط الشائع `'… WHERE 1=1' + D.noTest(...)` سليم ومش المفروض يتلقط (وإلا الأداة تبقى ضوضاء)
check('النمط الشائع قبل noTest مابيتلقطش', !d1.some((x) => x.rule === 'noTest-no-space-before'));

// ---- ٢) عيب keyaccounts: شرط جديد ملزوق من غير AND ----
const keyacc = [
  "const sql = 'SELECT code FROM key_accounts WHERE 1=1 ' + D.noTest('key_accounts') + \"status='active'\";",
].join('\n');
const d2 = scanSource(keyacc, 'keyaccounts.js');
check('شرط بعد noTest من غير AND بيتلقط', d2.some((x) => x.rule === 'noTest-no-space-after'));

// ---- ٣) `+ 'AND …` من غير مسافة قبلها ----
const andGlue = "const sql = 'SELECT * FROM offers WHERE 1=1' + 'AND status=?';";
const d3 = scanSource(andGlue, 'x.js');
check("'AND' ملزوق قبلها من غير مسافة بيتلقط", d3.some((x) => x.rule === 'and-no-space-before'));

// ---- ٤) الشكل الصح: مفيش ملاحظات ----
const good = [
  "const a = 'SELECT code FROM offers WHERE 1=1 ' + D.noTest('offers') + ' AND code=?';",
  "const b = 'SELECT code FROM offers WHERE 1=1 ' + D.noTest('offers') + ' AND status=?';",
  "const c = 'SELECT * FROM offers WHERE 1=1' + ' AND status=?';",
].join('\n');
const d4 = scanSource(good, 'good.js');
check('الشكل الصح مابيتلقطش', d4.length === 0);

// ---- ٥) الشرح جوّه التعليق مش مخالفة ----
const commented = "// مثال قديم: 'WHERE 1=1' + D.noTest('offers') + 'code=?'\nconst x = 1;";
check('الكلام جوّه التعليق مابيتحسبش', scanSource(commented, 'c.js').length === 0);

// ---- ٧) الشكل اللي كان بيفوت الحارس: مسافة بس من غير AND ----
const missingAnd = [
  "const q1 = 'SELECT * FROM expenses WHERE 1=1 ' + D.noTest('expenses') + ' code=?';",
  "const q2 = 'SELECT * FROM docs WHERE 1=1 ' + D.noTest('docs') + ' operation=?';",
  "const q3 = 'SELECT * FROM maint WHERE 1=1 ' + D.noTest('maint') + ' user_id IS NOT NULL';",
].join('\n');
const d5 = scanSource(missingAnd, 'broken.js');
check('شرط بعد noTest بمسافة من غير AND بيتلقط (٣ حالات)', d5.filter((x) => x.rule === 'noTest-missing-connector').length === 3);
check('الشرط السليم AND مابيتلقطش', scanSource("const q = 'SELECT * FROM expenses WHERE 1=1 ' + D.noTest('expenses') + ' AND code=?';", 'ok.js').length === 0);
check('ORDER BY بعد noTest مابيتلقطش', scanSource("const q = 'SELECT * FROM expenses WHERE 1=1 ' + D.noTest('expenses') + ' ORDER BY id';", 'ok2.js').length === 0);

check('AND قبل ORDER BY بيتلقط', scanSource("const q = 'SELECT * FROM campaigns WHERE 1=1 ' + D.noTest('campaigns') + ' AND ORDER BY id DESC';", 'ao.js').some((x) => x.rule === 'and-then-order'));

// ---- ٦) الريبو نفسه نضيف ----
const repo = scanRepo(path.join(__dirname, '..'));
if (repo.length) { for (const x of repo.slice(0, 10)) console.log('   ' + x.file + ':' + x.line + ' — ' + x.rule + ' — ' + x.detail); }
check('الريبو كله مفيهوش لصق استعلام ناقص فاصل (' + (repo.length ? repo.length + ' ملاحظة' : 'صفر') + ')', repo.length === 0);

console.log(bad ? 'FAILED — ' + ok + ' نجح · ' + bad + ' فشل' : 'PASSED — ' + ok + ' فحوص');
process.exit(bad ? 1 : 0);
