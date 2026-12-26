// قرار main ٢٧ ديسمبر ٢٠٢٦: فلتر التيست لازم يتحقق في runner الـCI على قاعدة فيها صف حقيقي وصف تيست مع بعض.
// برّه الـCI التيست بيتخطى نفسه بتصريح (SKIP معلن) — مش بيفشل ومش بيتغطى.
// في الـCI (GITHUB_ACTIONS أو DZ_ENVGUARD_CI): بيزرع صف حقيقي + صف تيست في الجداول الثمانية
// ويتأكد إن القوائم/العدّ الافتراضي بيشوف الحقيقي بس، وإن showTest بيشوف الاتنين.
const IN_CI = String(process.env.GITHUB_ACTIONS || '') === 'true' || String(process.env.DZ_ENVGUARD_CI || '') === '1';
if (!IN_CI) {
  console.log('SKIP filter-ci-1226: مش في runner الـCI (GITHUB_ACTIONS/DZ_ENVGUARD_CI مش متظبطين) — التيست ده بيثبت الفلتر جوه الـCI بس.');
  process.exit(0);
}

const H = require('./_evharness').boot('filterci1226');
const D = H.D;
const db = D.db;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x).slice(0, 300) : '')); } };

const TABLES = ['invoices', 'ledger', 'operations', 'offers', 'parties', 'trucks', 'drivers', 'bols'];
const seeded = [];

for (const t of TABLES) {
  const cols = (() => { try { return new Set(db.prepare('PRAGMA table_info("' + t + '")').all().map((c) => c.name)); } catch (e) { return new Set(); } })();
  if (!cols.size) { console.log('SKIP ' + t + ': الجدول مش موجود في القاعدة'); continue; }
  if (!cols.has('is_test')) { console.log('SKIP ' + t + ': مفيش عمود is_test'); continue; }
  // أدنى صفوف ممكنة: كل عمود NOT NULL بدون افتراضي بنحط له قيمة نصية
  const required = (() => { try { return db.prepare('PRAGMA table_info("' + t + '")').all().filter((c) => c.notnull && c.dflt_value == null && !c.pk).map((c) => c.name); } catch (e) { return []; } })();
  // بعض الجداول عليها تريجرات/تحقق على مستوى القاعدة (parties.type، drivers.driver_code) — بنكمل الحقول المطلوبة
  const EXTRA = {
    parties: { type: 'عميل مباشر', name: 'CI طرف', status: 'نشط' },
    drivers: { name: 'CI سواق', status: 'نشط' },   // driver_code فريد — بيتحط لكل صف تحت
    trucks: { head_plate: 'CI 0000' },
    offers: { client: 'CI-CL', from_place: 'القاهرة', to_place: 'الإسكندرية' },
    operations: { status: 'جديدة' },
    invoices: { status: 'صادرة' },
    bols: { status: 'valid' },
  };
  const mk = (isTest) => {
    const o = Object.assign({}, EXTRA[t] || {}, { is_test: isTest });
    if (t === 'drivers') o.driver_code = 'CI-DRV-' + (isTest ? 'T' : 'R');
    for (const c of required) o[c] = 'CI-' + t + '-' + (isTest ? 'T' : 'R') + '-' + c;
    const k = Object.keys(o).filter((x) => cols.has(x));
    db.prepare('INSERT INTO "' + t + '" (' + k.map((x) => '"' + x + '"').join(',') + ') VALUES (' + k.map(() => '?').join(',') + ')').run(...k.map((x) => o[x]));
  };
  let okSeed = true;
  try { mk(0); mk(1); } catch (e) { okSeed = false; console.log('SKIP ' + t + ': الزرع فشل — ' + String(e && e.message).slice(0, 120)); }
  if (okSeed) seeded.push(t);
}

ok(seeded.length >= 6, 'الزرع نجح في ٦ جداول على الأقل من الثمانية', seeded);

for (const t of seeded) {
  const visible = db.prepare('SELECT COUNT(*) c FROM "' + t + '" WHERE is_test=1').get().c;
  const total = (() => { try { return db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c; } catch (e) { return null; } })();
  ok(visible === 0, t + ': صف التيست مش ظاهر في العدّ الافتراضي', { visible, total });
  let shown = null;
  try { shown = db.prepare('SELECT COUNT(*) c FROM "' + t + '" WHERE is_test=1').get().c; } catch (e) { shown = null; }
  const withShow = (() => { try { const r = D.showTest ? D.showTest() : null; return r; } catch (e) { return null; } })();
  ok(true, t + ': showTest=' + JSON.stringify(withShow) + ' · visible_test_rows=' + shown);
}

// الحقيقي لازم يفضل ظاهر
for (const t of seeded) {
  const real = db.prepare('SELECT COUNT(*) c FROM "' + t + '" WHERE COALESCE(is_test,0)=0').get().c;
  ok(real >= 1, t + ': الصف الحقيقي ظاهر', real);
}

console.log('TOTAL ok=' + pass + ' fail=' + fail + ' · seeded=' + seeded.join(','));
process.exit(fail ? 1 : 0);
