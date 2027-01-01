'use strict';
// ============================================================================
// بند: تقرير انحراف استهلاك السولار — fueldev.js
//   node test/fueldev.test.js
//   بيثبت: لتر/١٠٠كم لكل عربية صح، المرجع (مسجل / وسيط الأسطول)، نسبة الانحراف،
//   التنبيه عند الحد، والاستعلام واحد بـGROUP BY (مش حلقة على العربيات).
// ============================================================================
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fueldev-'));
const real = new DatabaseSync(path.join(dir, 'app.db'));
real.exec(`
CREATE TABLE fuel_fills (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, date TEXT, truck TEXT, liters REAL, price REAL, total REAL, odometer REAL, is_test INTEGER DEFAULT 0);
CREATE TABLE fuel_cards (id INTEGER PRIMARY KEY AUTOINCREMENT, truck TEXT, tank_l REAL, l_per_100 REAL);
`);
const fill = (truck, date, liters, odo, total) => real.prepare('INSERT INTO fuel_fills(code,date,truck,liters,price,total,odometer) VALUES(?,?,?,?,?,?,?)').run(truck + date, date, truck, liters, total / liters, total, odo);
// T-1: ١٠٠٠ كم و ٤٠٠ لتر = ٤٠ لتر/١٠٠ — ومسجل لها مرجع ٣٠ (انحراف +٣٣٫٣٪)
fill('T-1', '2026-12-01', 200, 100000, 4000);
fill('T-1', '2026-12-20', 200, 101000, 4000);
real.prepare('INSERT INTO fuel_cards(truck,tank_l,l_per_100) VALUES(?,?,?)').run('T-1', 400, 30);
// T-2: ١٠٠٠ كم و ٣٠٠ لتر = ٣٠ لتر/١٠٠ — مفيش مرجع مسجل
fill('T-2', '2026-12-01', 150, 200000, 3000);
fill('T-2', '2026-12-20', 150, 201000, 3000);
// T-3: ٢٠٠٠ كم و ٥٠٠ لتر = ٢٥ لتر/١٠٠
fill('T-3', '2026-12-01', 250, 300000, 5000);
fill('T-3', '2026-12-20', 250, 302000, 5000);
// T-4: تعبئة واحدة بس (مفيش مدى عداد) — مايتحسبش
fill('T-4', '2026-12-10', 100, 400000, 2000);

// عدّاد الاستعلامات: نثبت إن التقرير كله استعلام واحد
let selects = 0;
const wrapped = {
  prepare: (sql) => { if (/^\s*(SELECT|WITH)/i.test(sql) && /FROM fuel_fills/i.test(sql)) selects++; return real.prepare(sql); },
  exec: (sql) => real.exec(sql)
};
const FD = require('../fueldev').setDb({ db: wrapped, now: () => '2026-12-21T00:00:00Z', audit: () => {}, getSettings: () => ({}), noTest: () => '' });

const rep = FD.report({ from: '2026-12-01', to: '2026-12-20' });
eq(selects, 1, 'التقرير كله استعلام واحد على fuel_fills (مش استعلام لكل عربية)');
eq(rep.trucks, 3, '٣ عربيات عندها مدى عداد في الفترة (الرابعة تعبئة واحدة فمااتحسبتش)');
const t1 = rep.rows.find(r => r.truck === 'T-1');
eq(t1.km, 1000, 'T-1 مشيت ١٠٠٠ كم');
eq(t1.l_per_100, 40, 'T-1 استهلاكها ٤٠ لتر/١٠٠كم');
eq(t1.baseline, 30, 'مرجعها من الكارت المسجل (٣٠)');
eq(t1.baseline_src, 'card', 'مصدر المرجع: كارت العربية');
eq(t1.deviation_pct, 33.3, 'الانحراف +٣٣٫٣٪');
ok(t1.over_threshold, 'T-1 عدّت حد ١٥٪ فطلع لها تنبيه');

const t2 = rep.rows.find(r => r.truck === 'T-2');
eq(t2.baseline_src, 'fleet_median', 'T-2 مفيش لها مرجع مسجل فبتاخد وسيط الأسطول');
eq(t2.baseline, 30, 'وسيط الأسطول = ٣٠ (وسيط ٢٥ و٣٠ و٤٠)');
eq(t2.deviation_pct, 0, 'T-2 على الوسيط = انحراف صفر');
ok(!t2.over_threshold, 'T-2 مش متجاوزة');

const t3 = rep.rows.find(r => r.truck === 'T-3');
eq(t3.l_per_100, 25, 'T-3 استهلاكها ٢٥ لتر/١٠٠كم');
eq(t3.deviation_pct, -16.7, 'T-3 أقل من الوسيط ١٦٫٧٪ (انحراف سالب = أحسن)');
ok(!t3.over_threshold, 'الأقل من المعدل مش تنبيه');

eq(rep.alerts.length, 1, 'تنبيه واحد بس في الفترة');
eq(rep.alerts[0].truck, 'T-1', 'التنبيه على العربية اللي عدّت الحد');

// حد مختلف: ٤٠٪ — T-1 تبقى جوه الحد
const strict = FD.report({ from: '2026-12-01', to: '2026-12-20', threshold: 40 });
eq(strict.alerts.length, 0, 'بحد ٤٠٪ مفيش تنبيه');

// حفظ التنبيهات: مرة واحدة لكل عربية/فترة
const saved = FD.saveAlerts({ from: '2026-12-01', to: '2026-12-20' });
eq(saved.saved, 1, 'التنبيه اتحفظ');
const again = FD.saveAlerts({ from: '2026-12-01', to: '2026-12-20' });
eq(again.saved, 1, 'إعادة الحفظ بتحدّث نفس التنبيه');
eq(real.prepare('SELECT COUNT(*) c FROM fuel_dev_alerts').get().c, 1, 'مفيش تكرار في جدول التنبيهات');

// فترة مفيش فيها بيانات: مفيش تقرير ولا أرقام
const empty = FD.report({ from: '2026-11-01', to: '2026-11-05' });
eq(empty.trucks, 0, 'فترة فاضية = صفر عربيات');
ok(/مفيش عربية/.test(empty.note || ''), 'وبيقول صراحة إن مفيش تقرير', empty.note);

console.log(fails ? '\nFAIL ' + fails : '\nOK — تقرير انحراف السولار سليم');
process.exit(fails ? 1 : 0);
