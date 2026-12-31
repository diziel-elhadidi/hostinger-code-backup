'use strict';
// ============================================================================
// test/tariff-range-not-persisted.test.js — بند TARIFF-RANGE-NOT-PERSISTED
//   الشكوى: «النطاق الاسترشادي (أدنى −١٥٪ وأعلى +١٥٪) مش بيتخزن على الخطة المحفوظة».
//   التيست بيشغّل موديول الخطط الحقيقي (transportplans.create) على قاعدة SQLite:
//   بيحسب التسعير التقديري، يحفظ الخطة، ويقراها تاني — ويتأكد إن indicative_min/indicative_max
//   متخزنين على الصف ومتسجلين في الـview، وإن التعديل مش بيمسحهم.
// التشغيل: node test/tariff-range-not-persisted.test.js
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('ok ' + l); } };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tariff-range-'));
const db = new DatabaseSync(path.join(dir, 'app.db'));
const audits = [];
const TP = require('../transportplans').create({
  db, now: () => '2026-12-31T19:00:00Z', audit: (by, a, e, id, d) => audits.push({ by, a, e, id, d }),
  settings: () => ({}), saveSetting: () => { }, insertOffer: () => 'OFFER-TEST'
});
TP.ensure();

// ١) التسعير التقديري بيرجّع نطاق استرشادي
const est = TP.estimate({ from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا ستارة' });
ok(est && est.price != null, 'التسعير التقديري بيرجّع سعر', est && est.price);
ok(est.indicative_min != null && est.indicative_max != null, 'ومعه نطاق استرشادي (أدنى/أعلى)', est && [est.indicative_min, est.indicative_max]);
ok(Number(est.indicative_min) < Number(est.indicative_max), 'الأدنى أقل من الأعلى');

// ٢) الحفظ بيخزّن النطاق على الصف
const plan = TP.create('CD-001', { name: 'خط شهري', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, truck_type: 'تريلا ستارة', cargo: 'جاف', frequency: TP.FREQ[0] }, 'sales1');
ok(plan && plan.id, 'الخطة اتحفظت وليها id', plan && plan.id);
const row = db.prepare('SELECT est_price, indicative_min, indicative_max FROM transport_plans WHERE id=?').get(plan.id);
ok(row && row.indicative_min != null && row.indicative_max != null, 'النطاق الاسترشادي متخزن على الصف نفسه (مش محسوب وقت العرض بس)', row);
ok(Number(row.indicative_min) < Number(row.indicative_max), 'والنطاق متسجل بترتيب صح');

// ٣) القراءة بترجّع النطاق
const view = TP.get('CD-001', plan.id);
ok(view && view.indicative_min != null && view.indicative_max != null, 'القراءة بترجّع النطاق', view && [view.indicative_min, view.indicative_max]);
eq(Number(view.indicative_min), Number(row.indicative_min), 'ونفس قيمة الأدنى المخزنة');

// ٤) التعديل مش بيمسح النطاق
TP.update('CD-001', plan.id, { tons: 25 }, 'sales1');
const row2 = db.prepare('SELECT indicative_min, indicative_max FROM transport_plans WHERE id=?').get(plan.id);
ok(row2 && row2.indicative_min != null && row2.indicative_max != null, 'التعديل مش بيمسح النطاق', row2);

// ٥) القايمة بترجّع النطاق كذلك
const lst = TP.list('CD-001');
const one = (lst.rows || lst || []).find(r => String(r.id) === String(plan.id));
ok(!!one && one.indicative_min != null, 'القايمة بترجّع النطاق كمان', one && one.indicative_min);

console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
console.log('COUNTER ok=' + pass + ' bad=' + fail);
process.exit(fail ? 1 : 0);
