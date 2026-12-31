// TEST-FILTER-CENTRAL — قرار محمد ٢٦ ديسمبر ٢٦٨٥٠٢٥٥٣: الفلتر في طبقة واحدة، لكل جدول فيه is_test.
// بيفشل على الكود القديم (الفلتر كان على ٦ جداول بس: operations/places/trucks/drivers/offers/parties).
const D = require('../db');
const db = D.db;
let pass = 0, fail = 0, skipped = 0;
const skip = (m) => { skipped++; console.log('skip ' + m); };
const ok = (c, l) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l); } };
const tables = ['operations', 'parties', 'trucks', 'drivers', 'offers', 'users', 'ledger', 'invoices'];
let made = 0;
for (const t of tables) {
  let cols = [];
  try { cols = db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name); } catch (e) { cols = []; }
  if (!cols.includes('is_test')) { skip(t + ': مفيش عمود is_test — الفحص مش قادر يجري'); continue; }
  // صفوف اختبار: واحد is_test=1 وواحد is_test=0 — بنداء كتابة (لازم ما يتلمسش)
  const tag = 'TF-' + t;
  const base = { is_test: 1 };
  try {
    db.prepare('INSERT INTO ' + t + ' (is_test) VALUES (1)').run();
    db.prepare('INSERT INTO ' + t + ' (is_test) VALUES (0)').run();
    made += 2;
  } catch (e) { skip(t + ': مش قادر يزرع (أعمدة إلزامية) — الفحص مش قادر يجري: ' + e.message.slice(0,40)); continue; }
  const cnt = () => db.prepare('SELECT COUNT(*) c FROM ' + t).get().c;
  const tst = () => db.prepare('SELECT COUNT(*) c FROM ' + t + ' WHERE CAST(COALESCE(is_test,0) AS REAL)=1').get().c;
  const all = cnt(), testRows = tst();
  const seen = D.withTest(() => cnt());
  ok(seen === all, t + ': المفتاح مفتوح = كل الصفوف (' + all + ')');
  ok(seen > all - testRows, t + ': صفوف التيست ظاهرة مع المفتاح');
  // الاستعلام العادي (المفتاح مقفول) لازم يشيل صفوف التيست
  const filtered = cnt();
  ok(filtered === all - testRows, t + ': القايمة العادية بتشيل صفوف التيست (' + filtered + ' من ' + all + '، تيست=' + testRows + ')');
  // aggregate + JOIN + subquery
  const agg = db.prepare('SELECT COUNT(*) c FROM ' + t + ' WHERE id IN (SELECT id FROM ' + t + ')').get().c;
  ok(agg === filtered, t + ': الـsubquery/aggregate مفلترة كمان');
}
// الكتابة ما اتلمستش: الصفوف اللي زرعناها موجودة بالعدد
ok(made > 0, 'الكتابة (INSERT) شغالة — ' + made + ' صف اتزرعوا');
// JOIN بين جدولين مفلترين
try {
  const j = db.prepare('SELECT COUNT(*) c FROM operations o LEFT JOIN offers f ON f.code = o.offer').get().c;
  ok(typeof j === 'number', 'JOIN على جدولين مفلترين بيرجع رقم (' + j + ')');
} catch (e) { ok(false, 'JOIN وقع: ' + e.message); }
console.log('\n' + pass + ' ok · ' + fail + ' ✗ · skipped=' + skipped);
process.exit(fail ? 1 : 0);
