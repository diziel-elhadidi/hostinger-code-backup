'use strict';
// UJ-MT-02 — مصروف الصيانة على العربية: المصروف بيتسجل على العربية نفسها وبيبان في حسابها.
const H = require('./_ujops');
const { D } = H.boot('mt02');
const TM = require('../truckmaint');
const CA = require('../caracct');
const t = H.harness();

const s = H.seed(D);
D.db.exec('CREATE TABLE IF NOT EXISTS car_entries (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, category TEXT, amount REAL, date TEXT, note TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, void_reason TEXT, void_by TEXT, void_at TEXT)');
D.db.prepare('UPDATE trucks SET supplier=? WHERE code=?').run(s.supplier, s.truck); D.bump();
D.db.prepare("INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
  .run(s.truck, 'expense', 'صيانة', 1200, '2026-12-20', 'تغيير زيت وفلاتر', 'owner', s.supplier, D.now());
D.db.prepare("INSERT INTO car_entries(truck,kind,category,amount,date,note,by_kind,by_code,created_at) VALUES(?,?,?,?,?,?,?,?,?)")
  .run(s.truck, 'expense', 'وقود', 800, '2026-12-20', 'تعبئة', 'owner', s.supplier, D.now());

console.log('== فئة الصيانة على العربية ==');
t.ok('فئة «صيانة» من فئات مصروف العربية', /'صيانة'/.test(H.read('caracct.js')), JSON.stringify(CA.cats()));
D.db.exec('CREATE TABLE IF NOT EXISTS external_trips (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, kind TEXT, by_party TEXT, start_date TEXT, price REAL, status TEXT, created_at TEXT)');
D.db.exec('CREATE TABLE IF NOT EXISTS repair_payments (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, date TEXT, workshop TEXT, description TEXT, amount REAL, status TEXT, by_kind TEXT, by_code TEXT, created_at TEXT, void INTEGER DEFAULT 0, breakdown_id INTEGER)');
D.db.exec('CREATE TABLE IF NOT EXISTS truck_defects (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, date TEXT, cost REAL, void INTEGER DEFAULT 0)');
const sum = CA.summary({ side: 'owner', code: s.supplier, truck: s.truck });
const row = (sum && sum.trucks && sum.trucks[0]) || null;
t.ok('حساب العربية بيرجّع سطر للعربية', !!row && row.truck === s.truck);
t.ok('مصروف الصيانة داخل في حساب العربية', !!row && row.expenses.by_category['صيانة'] === 1200, JSON.stringify(row && row.expenses));
t.ok('وإجمالي المصروفات فيه الصيانة والوقود', !!row && row.expenses.total === 2000, String(row && row.expenses.total));
t.ok('المصروف ما بيتحسبش على نقلة — بيتحسب على العربية', !!row && row.expenses.repairs === 0);

console.log('== سجل الصيانة بالكيلومترات ==');
const iv = TM.intervals();
const kind = Object.keys(iv)[0];
const rec = TM.log({ truck: s.truck, kind: kind, at_km: 150000, at_date: '2026-12-20', cost: 1200, note: 'صيانة دورية' }, 'ops1');
const m = D.db.prepare('SELECT * FROM truck_maint WHERE id=?').get(rec.id);
t.ok('الصيانة اتسجلت على العربية بالعداد والتكلفة', !!m && m.truck === s.truck && +m.at_km === 150000 && +m.cost === 1200);
t.ok('الموعد الجاي بيتحسب من الدورية', +m.next_km === 150000 + +iv[kind], String(m.next_km));
const st = TM.status(s.truck);
t.ok('حالة الصيانة بترجّع البند بالتاريخ والعداد', (st.items || []).some((x) => x.kind === kind && +x.last_km === 150000));
let threw = null;
try { TM.log({ truck: s.truck, kind: kind, at_km: 100 }, 'ops1'); } catch (e) { threw = e; }
t.ok('عداد أقل من آخر صيانة مرفوض', !!threw && /أقل من آخر صيانة/.test(threw.message), threw && threw.message);

console.log('== الشاشات ==');
const meta = require('../meta');
t.ok('المصروف على العربية في شاشة حساب العربية', /car_entries|مصروف/.test(H.read('caracct.js')));
t.ok('مسارات سجل الصيانة موجودة', /truck-maint/.test(H.read('truckmaint.js')) && /maint-orders/.test(H.read('maintorders.js')));

t.done();
