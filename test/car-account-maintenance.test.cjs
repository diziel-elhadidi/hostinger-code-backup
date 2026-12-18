'use strict';
// test/car-account-maintenance.test.cjs — بند 512: قسم صيانة جوه حساب كل مالك وكل وكيل، سجل منفصل لكل عربية
//   اللي بيتأكد: «صيانة» بند مصروف جاهز، وكل عربية ليها سجلها لوحدها (مش سجل واحد مخلوط)،
//   وحساب الطرف مايشوفش عربيات مش بتاعته. على قاعدة حقيقية، مش محاكاة.
const path = require('node:path');
const fs = require('node:fs');

const DIR = path.join(__dirname, '..', '.testdata512');
fs.rmSync(DIR, { recursive: true, force: true });
fs.mkdirSync(DIR, { recursive: true });
process.env.DATA_DIR = DIR;
process.env.NODE_ENV = 'test';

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
// الجداول دي بتتعمل في التشغيل العادي من appapi.js — على قاعدة فاضية بنعملها هنا
D.db.exec('CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT)');
const CA = require('../caracct');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const today = new Date().toISOString().slice(0, 10);
const bad = (m) => Object.assign(new Error(m), { status: 400 });
const nf = (m) => Object.assign(new Error(m), { status: 404 });

const SP = D.insert('parties', { code: 'SP-512', name: 'مالك عربيات', type: 'مورد', supplier_class: 'فرد', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
const A = D.insert('trucks', { code: 'TR-512A', head_plate: 'ن ق ل 5121', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, status: 'متاحة', approval: 'معتمد', head_exp: '2027-01-01', insurance_exp: '2027-01-01', is_test: 0 }, 'test');
const B = D.insert('trucks', { code: 'TR-512B', head_plate: 'ن ق ل 5122', type: 'تريلا ستارة', body_type: 'ستائر', tons: 30, supplier: SP, status: 'متاحة', approval: 'معتمد', head_exp: '2027-01-01', insurance_exp: '2027-01-01', is_test: 0 }, 'test');
const OTHER = D.insert('parties', { code: 'SP-513', name: 'طرف تاني', type: 'مورد', supplier_class: 'فرد', status: 'نشط', approval: 'معتمد', is_test: 0 }, 'test');
D.bump();

t('512: «صيانة» بند مصروف جاهز في حساب العربية', () => {
  const cats = CA.cats('expense');
  if (!cats.includes('صيانة')) throw new Error('صيانة مش في البنود: ' + JSON.stringify(cats));
});

t('512: قيد صيانة على عربية A ما يظهرش في سجل عربية B', () => {
  CA.add({ side: 'owner', code: SP, body: { truck: A, kind: 'expense', category: 'صيانة', amount: 1500, date: today }, bad, nf });
  CA.add({ side: 'owner', code: SP, body: { truck: B, kind: 'expense', category: 'صيانة', amount: 500, date: today }, bad, nf });
  const la = CA.list({ side: 'owner', code: SP, truck: A, from: '2000-01-01', to: '2099-12-31' });
  const lb = CA.list({ side: 'owner', code: SP, truck: B, from: '2000-01-01', to: '2099-12-31' });
  if (!la || la.length !== 1) throw new Error('سجل A فيه ' + (la ? la.length : 'null') + ' قيد');
  if (!lb || lb.length !== 1) throw new Error('سجل B فيه ' + (lb ? lb.length : 'null') + ' قيد');
  if (+la[0].amount !== 1500 || +lb[0].amount !== 500) throw new Error('القيود اتلخبطت بين العربيتين');
});

t('512: ملخص كل عربية بيحسب صيانتها لوحدها', () => {
  const sa = CA.summary({ side: 'owner', code: SP, truck: A, from: '2000-01-01', to: '2099-12-31' });
  const rowA = (sa.trucks || []).find((x) => x.truck === A);
  if (!rowA) throw new Error('عربية A مش في الملخص');
  if (+rowA.expenses.total !== 1500) throw new Error('مصروف A = ' + rowA.expenses.total + ' بدل 1500');
  const sb = CA.summary({ side: 'owner', code: SP, truck: B, from: '2000-01-01', to: '2099-12-31' });
  const rowB = (sb.trucks || []).find((x) => x.truck === B);
  if (+rowB.expenses.total !== 500) throw new Error('مصروف B = ' + rowB.expenses.total + ' بدل 500');
});

t('512: طرف تاني ما يقدرش يسجّل صيانة على عربية مش بتاعته', () => {
  let err = null;
  try { CA.add({ side: 'owner', code: OTHER, body: { truck: A, kind: 'expense', category: 'صيانة', amount: 100, date: today }, bad, nf }); } catch (e) { err = e; }
  if (!err) throw new Error('اتقبل قيد على عربية مش على حسابه');
  if (err.status !== 404) throw new Error('كود الغلط ' + err.status);
});

console.log('\n' + pass + ' نجح · ' + fail + ' فشل');
try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) {}
process.exit(fail ? 1 : 0);
