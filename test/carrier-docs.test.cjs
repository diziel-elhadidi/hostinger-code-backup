'use strict';
// test/carrier-docs.test.cjs — بند 526: التزام الناقل بالمستندات (رخصة النقل البري + رخصة الشاحنة + رخصة السائق)
//   اللي بيتأكد هنا: البوابة اللي بتقفل النقلة (licgate.check) هي نفسها اللي بتحكم على الناقل في
//   الترشيح (recommend) والنشر للموردين (quotes.candidates) والسوق المفتوح (joinMarket) — مش بس عند فتح النقلة.
//   بيشتغل على قاعدة فاضية في .testdata526 جوّه الشجرة، مش على test ولا prod.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata526');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

// حارس البيئة بيرفض أي مجلد بيانات بره test/prod — بنستبدله هنا عشان القاعدة المؤقتة (نفس أسلوب money-gates).
let egPath = null; try { egPath = require.resolve('../envguard'); } catch (e) { egPath = null; }
if (egPath) require.cache[egPath] = {
  id: egPath, filename: egPath, loaded: true,
  exports: {
    ROOTS: {}, TEST_ALLOW_ENV: 'DZ_ENVGUARD_TEST_ALLOW',
    assertBoot: () => {}, assertNotProdWrite: () => {}, drillActive: () => false,
    testAllowOn: () => false, isDrillDir: () => false, envOfPath: () => 'test',
    envOfCode: () => 'test', stampOf: () => 'test', check: () => ({ ok: true, problems: [] }), copyCheck: () => ({ ok: true }),
  },
};

const D = require('../db');
const CG = require('../cargo');
const K = require('../compute');
const RC = require('../recommend');
const QT = require('../quotes');
const LG = require('../licgate');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const plus = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const U = { role: 'admin', username: 'tester', name: 'tester' };

CG.seedIfEmpty();

// ناقلين: واحد رخصة نقله سارية وواحد منتهية
// 2026-12-27 (دفعة IT): D.insert بيتجاهل code اللي في الكائن وبيرجّع كود من عنده (nextCode) —
// فبناخد الكود اللي رجع في متغير ونستخدمه في كل استعلام بعد كده، وبنأكد إن الصف موجود قبل أي قياس.
const SP1 = D.insert('parties', { name: 'ناقل سليم', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-1', transport_license_exp: plus(200), status: 'نشط', approval: 'معتمد' }, 'test');
const SP2 = D.insert('parties', { name: 'ناقل منتهي', type: 'مورد', supplier_class: 'عام', transport_license: 'TL-2', transport_license_exp: plus(-10), status: 'نشط', approval: 'معتمد' }, 'test');
const CD = D.insert('parties', { name: 'عميل تجريبي', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد' }, 'test');

let _plate = 0;
const truck = (supp, tons) => { _plate += 1; return D.insert('trucks', { head_plate: 'ن ق ل ' + String(900 + _plate), type: 'تريلا ستارة', body_type: 'ستائر', tons, supplier: supp, status: 'متاحة', approval: 'معتمد', head_exp: plus(300), insurance_exp: plus(300) }, 'test'); };
const TR1 = truck(SP1, 30);
const TR2 = truck(SP2, 30);

const DR1 = D.insert('drivers', { name: 'سواق سليم', license_no: 'L1', license_exp: plus(300), status: 'نشط', approval: 'معتمد' }, 'test');
const DR2 = D.insert('drivers', { name: 'سواق سليم ٢', license_no: 'L2', license_exp: plus(300), status: 'نشط', approval: 'معتمد' }, 'test');
D.db.prepare("INSERT INTO driver_links(driver,truck,status) VALUES(?,?,?)").run(DR1, TR1, 'active');
D.db.prepare("INSERT INTO driver_links(driver,truck,status) VALUES(?,?,?)").run(DR2, TR2, 'active');
D.bump();

// فحص الفيكستشر: الصفوف اللي بيدوّر عليها التيست موجودة فعلًا (بالكود اللي D.insert رجّعه)
const _rows = (sql, ...a) => D.db.prepare(sql).get(...a).c;
t('526: الفيكستشر — الناقلين موجودين في parties بالكود المرجّع', () => {
  if (_rows('SELECT count(*) c FROM parties WHERE code=?', SP1) !== 1) throw new Error('الناقل السليم مش موجود بكوده ' + SP1);
  if (_rows('SELECT count(*) c FROM parties WHERE code=?', SP2) !== 1) throw new Error('الناقل المنتهي مش موجود بكوده ' + SP2);
  if (_rows('SELECT count(*) c FROM parties WHERE code=?', CD) !== 1) throw new Error('العميل مش موجود بكوده ' + CD);
});
t('526: الفيكستشر — العربيتين والسواقين وروابطهم موجودين', () => {
  if (_rows('SELECT count(*) c FROM trucks WHERE code=?', TR1) !== 1) throw new Error('العربية السليمة مش موجودة ' + TR1);
  if (_rows('SELECT count(*) c FROM trucks WHERE code=?', TR2) !== 1) throw new Error('عربية الناقل المنتهي مش موجودة ' + TR2);
  if (_rows('SELECT count(*) c FROM drivers WHERE code=?', DR1) !== 1) throw new Error('السواق السليم مش موجود ' + DR1);
  if (_rows('SELECT count(*) c FROM drivers WHERE code=?', DR2) !== 1) throw new Error('السواق التاني مش موجود ' + DR2);
  if (_rows('SELECT count(*) c FROM driver_links WHERE driver=? AND truck=?', DR1, TR1) !== 1) throw new Error('ربط السواق السليم بالعربية مش موجود');
  if (_rows('SELECT count(*) c FROM driver_links WHERE driver=? AND truck=?', DR2, TR2) !== 1) throw new Error('ربط السواق التاني بالعربية مش موجود');
});

// ===== ١) البوابة نفسها: رخصة الشاحنة والسائق سارية، والناقل منتهي =====
t('526: licgate بيمنع النقلة على عربية ناقل رخصة نقله منتهية', () => {
  const r = LG.check({ truck: TR2, driver: DR2 });
  if (r.ok) throw new Error('البوابة عدّت نقلة على ناقل رخصة نقله منتهية');
  if (!r.issues.some((i) => i.kind === 'carrier')) throw new Error('مفيش مشكلة carrier في النتيجة: ' + JSON.stringify(r.issues));
});
t('526: licgate بيعدّي عربية ناقل رخصة نقله سارية', () => {
  const r = LG.check({ truck: TR1, driver: DR1 });
  if (!r.ok) throw new Error('اتقفلت غلط: ' + r.issues.map((i) => i.msg).join(' · '));
});

// ===== ٢) الترشيح: عربية الناقل المنتهي ما تظهرش =====
t('526: الترشيح بيرشّح عربية الناقل السليم بس', () => {
  const r = RC.recommend({ cargo: 'GENERAL', tons: 10 });
  if (r.error) throw new Error(r.error);
  const codes = r.rows.map((x) => x.truck);
  if (!codes.includes(TR1)) throw new Error('عربية الناقل السليم مش في الترشيح: ' + JSON.stringify(codes));
  if (codes.includes(TR2)) throw new Error('عربية الناقل المنتهي ظهرت في الترشيح');
});
t('526: الترشيح بيقول السبب لما الناقل المنتهي هو الوحيد', () => {
  D.update('trucks', TR1, { tons: 5 }, 'test'); D.bump();   // عربية الناقل السليم ما بقتش تسد ١٠ طن
  try {
    const r = RC.recommend({ cargo: 'GENERAL', tons: 10 });
    if (!/رخصة نقله البري منتهية/.test(String(r.none || ''))) throw new Error('سبب المنع مش مكتوب: ' + r.none);
  } finally { D.update('trucks', TR1, { tons: 30 }, 'test'); D.bump(); }
});

// ===== ٣) النشر للموردين: الناقل المنتهي ما ينشرش عليه =====
const OFFER = D.insert('offers', { code: 'ORD-T526', date: plus(0), client: CD, from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'GENERAL', tons: 10, trucks_needed: 1, status: 'جديد', approval: 'معتمد' }, 'test');
D.bump();
console.log('كود الطلب اللي اتولد: ' + OFFER);

t('526: قايمة المرشحين بتعلّم الناقل المنتهي وتستبعده من النشر', () => {
  const c = QT.candidates(OFFER, U, (m) => { throw new Error(m); }, (m) => { throw new Error(m); });
  const s1 = c.suppliers.find((x) => x.code === SP1), s2 = c.suppliers.find((x) => x.code === SP2);
  if (!s1 || s1.carrier_blocked) throw new Error('الناقل السليم اتعلّم غلط');
  if (!s2) throw new Error('الناقل المنتهي مش في القايمة أصلاً (محتاجينه ظاهر بالسبب)');
  if (!s2.carrier_blocked) throw new Error('الناقل المنتهي مش معلّم blocked');
  if (!/منتهية/.test(String(s2.carrier_why || ''))) throw new Error('سبب المنع مش مكتوب: ' + s2.carrier_why);
  if (c.publishable !== 1) throw new Error('publishable المفروض ١، طلع ' + c.publishable);
});

// ===== ٤) السوق المفتوح: الناقل المنتهي ما ياخدش طلبات =====
D.db.prepare("UPDATE offers SET market='نعم' WHERE code=?").run(OFFER);
D.bump();
t('526: السوق المفتوح ما بيفتحش طلب لناقل رخصة نقله منتهية', () => {
  const c = K.computeAll();
  QT.forSupplier(c, SP1);
  QT.forSupplier(c, SP2);
  const n1 = D.db.prepare('SELECT count(*) c FROM supplier_quotes WHERE supplier=?').get(SP1).c;
  const n2 = D.db.prepare('SELECT count(*) c FROM supplier_quotes WHERE supplier=?').get(SP2).c;
  if (!n1) throw new Error('الناقل السليم ما اتفتحلوش طلب');
  if (n2) throw new Error('الناقل المنتهي اتفتحله ' + n2 + ' طلب');
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
