'use strict';
// ============================================================================
// MISSING-TABLES-SWALLOW-WRITES — الإقلاع بينشئ الجداول الناقصة بدل ما يبلع الكتابة
//   العيب: قاعدة فيها جدول ناقص كانت تقلع عادي، وأي كتابة على الجدول الناقص تتشال في
//   السكوت — الشغل بيضيع ومحدش بيعرف. الإصلاح: الإقلاع بيعمل الجداول الناقصة من schema.sql.
//   القياس سلوكي: بنمسح جدول، بنعيد الإقلاع، وبعدين بنكتب صف ونقراه بالعدد.
//   الإصلاح: 9f6ca563 · الأب: 9f6ca563^
//   node test/missing-tables-swallow-writes.behavior.test.cjs
// ============================================================================
const fs = require('fs');
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('mtables-');
const DIR = process.env.DATA_DIR;
let pass = 0, fail = 0;
const CODE = 'MISSING-TABLES-SWALLOW-WRITES';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); }
};
const D = require('../db');
ok('الإقلاع الأول عمل الجداول', !!D.db, 'db');
const TABLES = ['credit_notes', 'deposit_receipts', 'debt_plans'];
let dropped = [];
for (const t of TABLES) { try { D.db.exec('DROP TABLE IF EXISTS ' + t); dropped.push(t); } catch (e) { } }
ok('جداول اتشالت من القاعدة', dropped.length === TABLES.length, dropped);
// إعادة الإقلاع: نفس العملية، موديول جديد — زي تشغيل السيرفر تاني على نفس القاعدة
const dbPath = require.resolve('../db');
delete require.cache[dbPath];
let D2 = null, bootErr = null;
try { D2 = require('../db'); } catch (e) { bootErr = e; }
ok('إعادة الإقلاع نجحت', !!D2 && !bootErr, bootErr && (bootErr.message || String(bootErr)));
if (D2) {
  let alive = [];
  for (const t of TABLES) { try { D2.db.prepare('SELECT COUNT(*) c FROM ' + t).get(); alive.push(t); } catch (e) { } }
  ok('الجداول الناقصة اتعملت تاني عند الإقلاع', alive.length === TABLES.length, { alive, missing: TABLES.filter((t) => !alive.includes(t)) });
  let wrote = null, wErr = null;
  try { D2.db.prepare("INSERT INTO credit_notes(code,party,currency,issue_date,subtotal,vat_amount,total,status) VALUES(?,?,?,?,?,?,?,?)").run('CN-MT-1', 'CL-MT', 'جنيه', '2026-12-27', 100, 14, 114, 'مرحّل'); wrote = D2.db.prepare('SELECT COUNT(*) c FROM credit_notes').get().c; } catch (e) { wErr = e; }
  ok('الكتابة على الجدول بتتحفظ (صف واحد)', wrote === 1, wErr ? ('THROW: ' + wErr.message).slice(0, 160) : wrote);
}
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
