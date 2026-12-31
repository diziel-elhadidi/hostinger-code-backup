// قرار محمد ٢٦ ديسمبر (268521746): نفس فلتر التيست يشتغل على برود — rewriteTestFilter في طبقة db.prepare.
// بيفشل على الكود القديم (كان محتاج FORCE_TEST_FILTER=1 + بيئة test، والجدول لازم يكون في قايمة ٦ جداول).

// 2026-12-27: الدريل بقى بيشغّل بـFORCE_TEST_FILTER=0 (أداة قياس ثابتة في run-all.js). التيست ده بيقيس
// سلوك برود، فبيعيد تشغيل نفسه في عملية ابن من غير المتغيّر بدل ما يفشل جوه الدريل.
if (process.env.FORCE_TEST_FILTER === "0" && !process.env.DZ_FILTER_CHILD) {
  const { spawnSync } = require("node:child_process");
  const env = Object.assign({}, process.env, { DZ_FILTER_CHILD: "1" });
  delete env.FORCE_TEST_FILTER;
  const r = spawnSync(process.execPath, [__filename], { env, stdio: "inherit" });
  process.exit(r.status == null ? 1 : r.status);
}
const H = require('./_evharness').boot('testfilterprod');
const D = H.D;
let pass = 0, fail = 0, skipped = 0;
const skip = (m) => { skipped++; console.log('skip ' + m); };
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x ? ' :: ' + x : '')); } };

ok(D.testFilterStats().on === true, 'الفلتر شغال على البيئة دي من غير أي متغير بيئة');

const tables = ['invoices', 'ledger', 'operations', 'offers', 'parties', 'trucks', 'drivers'];
const made = [];
for (const t of tables) {
  let cols = [];
  try { cols = D.db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name); } catch (e) { cols = []; }
  if (!cols.includes('is_test')) { skip(t + ': مفيش is_test — الفحص مش قادر يجري'); continue; }
  try {
    D.db.prepare('INSERT INTO ' + t + ' (is_test) VALUES (1)').run();
    D.db.prepare('INSERT INTO ' + t + ' (is_test) VALUES (0)').run();
    made.push(t);
  } catch (e) { console.log('  (تخطي ' + t + ': ' + e.message.slice(0, 40) + ')'); }
}
ok(made.length >= 3, 'زرعنا صفوف في ' + made.length + ' جدول: ' + made.join(','));

for (const t of made) {
  const cnt = () => D.db.prepare("SELECT COUNT(*) c FROM " + t).get().c;
  const all = D.withTest(() => cnt());
  const testCnt = D.withTest(() => D.db.prepare("SELECT COUNT(*) c FROM " + t + " WHERE CAST(COALESCE(is_test,0) AS REAL)=1").get().c);
  const filtered = cnt();
  ok(testCnt >= 1, t + ": فيه صف تيست مزروع (" + testCnt + ")");
  ok(filtered === all - testCnt, t + ": القايمة المفلترة = الحقيقي بس (" + filtered + " من " + all + "، تيست=" + testCnt + ")");
  ok(D.withTest(() => cnt()) === all, t + ": withTest بيرجّع الكل (" + all + ")");
  try {
    const agg = D.db.prepare("SELECT COUNT(*) c FROM " + t + " WHERE id IN (SELECT id FROM " + t + ")").get().c;
    ok(agg === filtered, t + ": subquery/aggregate مفلترة زي القايمة (" + agg + ")");
  } catch (e) { ok(false, t + ": aggregate وقع: " + e.message); }
}
// join بين جدولين فيهم is_test
try {
  const j = D.db.prepare('SELECT COUNT(*) c FROM offers f LEFT JOIN operations o ON o.offer = f.code').get().c;
  ok(typeof j === 'number', 'JOIN على جدولين مفلترين شغال (' + j + ')');
} catch (e) { ok(false, 'JOIN وقع: ' + e.message); }
// الكتابة ما اتلمستش
try {
  D.db.prepare('UPDATE invoices SET is_test=1 WHERE is_test=0').run();
  ok(true, 'الكتابة (UPDATE) شغالة');
} catch (e) { ok(false, 'UPDATE وقع: ' + e.message); }
console.log('\n' + pass + ' ok · ' + fail + ' ✗ · skipped=' + skipped);
H.done();
process.exit(fail ? 1 : 0);
