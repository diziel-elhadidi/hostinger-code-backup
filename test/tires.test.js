'use strict';
// ============================================================================
// بند: إدارة عمر الإطارات — tires.js
//   node test/tires.test.js
//   بيثبت: التركيب والخلع، عمر الإطار بالكيلومترات، تكلفة الكيلومتر،
//   تنبيه قبل الخلخلة، ورفض تركيب نفس الإطار مرتين.
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tires-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
db.exec(`
CREATE TABLE fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, truck TEXT, liters REAL, total REAL, odometer REAL);
`);
db.prepare('INSERT INTO fuel_fills(code,date,truck,liters,total,odometer) VALUES(?,?,?,?,?,?)').run('F1', '2026-12-20', 'T-1', 200, 4000, 250000);

const TR = require('../tires').setDb({ db, now: () => '2026-12-21T09:00:00Z', audit: () => {}, getSettings: () => ({}), noTest: () => '' });

// ---- ١) تركيب ----
const a = TR.install({ serial: 'SN-001', size: '315/80R22.5', brand: 'ميشلان', truck: 'T-1', position: 'أمامي يمين', odo: 240000, cost: 12000, expected_km: 60000 }, { username: 'ops1' });
ok(a.ok && /^TIR-/.test(a.code), 'الإطار اتركب وله كود', a.code);
let threw = null; try { TR.install({ serial: 'SN-001', truck: 'T-2', odo: 1000 }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /مركّب بالفعل/.test(threw.message), 'نفس الإطار مايتركبش مرتين');
threw = null; try { TR.install({ serial: 'SN-002', truck: 'T-1', odo: 0 }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /قراءة العداد/.test(threw.message), 'تركيب من غير قراءة عداد بيترفض');

// ---- ٢) العداد الحالي من تعبئات السولار ----
const odo = TR.truckOdo('T-1');
eq(odo.odo, 250000, 'العداد الحالي جاي من آخر تعبئة سولار');
const live = TR.list({ truck: 'T-1' }).find(t => t.serial === 'SN-001');
eq(live.used_km, 10000, 'العمر المستهلك = ٢٥٠ ألف − ٢٤٠ ألف = ١٠ آلاف كم');
eq(live.remaining_km, 50000, 'الباقي من العمر المتوقع ٥٠ ألف كم');
eq(live.used_pct, 16.7, 'نسبة الاستهلاك ١٦٫٧٪');
eq(live.cost_per_km, 1.2, 'تكلفة الكيلومتر = ١٢٠٠٠ ÷ ١٠٠٠٠ = ١٫٢');

// ---- ٣) التنبيه قبل الخلخلة ----
const al0 = TR.alerts({});
eq(al0.count, 0, 'لسه بعيد عن الخلخلة — مفيش تنبيه');
const al1 = TR.alerts({ warn_km: 60000 });
eq(al1.count, 1, 'بحد ٦٠ ألف كم (الباقي ٥٠ ألف) الإطار دخل التنبيه');
eq(al1.rows[0].serial, 'SN-001', 'التنبيه على الإطار الصح');

// ---- ٤) عربية من غير قراءة عداد: مفيش رقم مخترع ----
TR.install({ serial: 'SN-003', truck: 'T-9', odo: 5000, cost: 8000, expected_km: 50000 }, { username: 'ops1' });
const unknown = TR.alerts({});
ok(unknown.unknown.some(x => x.serial === 'SN-003' && /مفيش قراءة عدّاد/.test(x.why)), 'إطار على عربية من غير عداد بيتقال عليه كده صراحة');

// ---- ٥) الخلع: العمر النهائي وتكلفة الكيلومتر ----
const rm = TR.remove({ serial: 'SN-001', odo: 295000, reason: 'تلف' }, { username: 'ops1' });
eq(rm.km, 55000, 'عمر الإطار الفعلي = ٥٥ ألف كم');
eq(rm.state, 'تالف', 'سبب التلف بيحوّل حالته لتالف');
eq(rm.cost_per_km, 0.2182, 'تكلفة الكيلومتر الفعلية = ١٢٠٠٠ ÷ ٥٥٠٠٠ ≈ ٠٫٢٢');
threw = null; try { TR.remove({ serial: 'SN-001', odo: 300000 }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /مش في الخدمة/.test(threw.message), 'خلع إطار مخلوع بالفعل بيترفض');
threw = null; try { TR.remove({ serial: 'SN-003', odo: 1000 }, { username: 'ops1' }); } catch (e) { threw = e; }
ok(threw && /أقل من عداد التركيب/.test(threw.message), 'عداد الخلع أقل من التركيب بيترفض');

// ---- ٦) نفس الإطار يرجع للخدمة بعد الخلع ----
const again = TR.install({ serial: 'SN-001', truck: 'T-1', odo: 295000, cost: 12000, expected_km: 60000 }, { username: 'ops1' });
ok(again.ok, 'الإطار المخلوع ينفع يتركب تاني (سجل جديد)');

// ---- ٧) الملخص ----
const s = TR.summary();
ok(s.total_tires >= 3, 'الملخص فيه كل الإطارات');
const t1 = s.trucks.find(g => g.truck === 'T-1');
ok(t1 && t1.in_service >= 1, 'T-1 عندها إطار في الخدمة');

console.log(fails ? '\nFAIL ' + fails : '\nOK — إدارة عمر الإطارات سليمة');
process.exit(fails ? 1 : 0);
