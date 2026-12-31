'use strict';
// test/3293-truck-count-single-source.named.test.cjs — 3293 TRUCK-COUNT-3-SOURCES
//   العيب: «كام عربية عندنا؟» كان بيتحسب في ٤ أماكن بقواعد مختلفة، فالشاشات بتطلع أرقام مختلفة.
//   اللي بيتأكد هنا (كود حقيقي على قاعدة حقيقية): كل المستهلكين بيرجّعوا نفس الرقم من fleetcount.
const H = require('./_evharness').boot('truckcount');
const D = require('../db');

// ٥ عربيات في الجدول (واحدة في الصيانة) + نقلة على عربية مش مسجلة + نقلة ملغاة على عربية مش مسجلة تانية
const T = (code, st) => H.ins('trucks', { code, head_plate: 'لوحة ' + code, status: st || 'متاحة', approval: 'معتمد', supplier: null });
T('TR-1'); T('TR-2'); T('TR-3'); T('TR-4'); T('TR-5', 'في صيانة');
H.ins('parties', { code: 'CD-3293', name: 'عميل 3293', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000003293' });
H.ins('offers', { code: 'OF-3293', client: 'CD-3293', status: 'مؤكد', date: '2026-12-20', from_place: 'القاهرة', to_place: 'الإسكندرية' });
H.ins('operations', { code: 'OP-3293-A', status: 'في الطريق', offer: 'OF-3293', truck: 'TR-9-GHOST', start_date: '2026-12-20', approval: 'معتمد' });
H.ins('operations', { code: 'OP-3293-B', status: 'ملغاة', offer: 'OF-3293', truck: 'TR-8-GHOST', start_date: '2026-12-21', approval: 'معتمد' });

const FC = require('../fleetcount');
const c = FC.counts(D.db);

H.ok('3293 · عدد الأسطول = صفوف جدول الشاحنات (٥)', c.total === 5, 'total=' + c.total);
H.ok('3293 · عربية على نقلة سارية ومش في الجدول = ١ (مش أسطول)', c.unknown_on_trips === 1, 'unknown=' + c.unknown_on_trips);
H.ok('3293 · العربية الشبح اللي على نقلة ملغاة مش بتتحسب', c.fleet_and_unknown === 6, 'fleet_and_unknown=' + c.fleet_and_unknown);

// ١) شاشة الطاقة
const CAP = require('../capacity');
const cap = CAP.routes('2026-12');
H.ok('3293 · شاشة الطاقة: trucks_total من نفس المصدر (٥)', Number(cap.trucks_total) === 5, 'trucks_total=' + cap.trucks_total);

// ٢) مؤشرات الأداء (استخدام العربيات)
const KPI = require('../kpi');
const kp = KPI.utilization([], '2026-12-01', '2026-12-31');
H.ok('3293 · شاشة المؤشرات: trucks من نفس المصدر (٥)', Number(kp.trucks) === 5, 'trucks=' + kp.trucks);
H.ok('3293 · شاشة المؤشرات: trucks_unknown = ١', Number(kp.trucks_unknown) === 1, 'unknown=' + kp.trucks_unknown);

// ٣) عدّاد بوابة البوليصة
const BOL = require('../bol');
const gs = BOL.gateStatus();
H.ok('3293 · عدّاد بوابة البوليصة: trucks_total من نفس المصدر (٥)', Number(gs.trucks_total) === 5, 'trucks_total=' + gs.trucks_total);

// ٤) الثلاثة متطابقين — ده جوهر البند
H.ok('3293 · الشاشات التلاتة بتقول نفس الرقم', Number(cap.trucks_total) === Number(kp.trucks) && Number(kp.trucks) === Number(gs.trucks_total), 'capacity=' + cap.trucks_total + ' · kpi=' + kp.trucks + ' · bol=' + gs.trucks_total);

H.done();
