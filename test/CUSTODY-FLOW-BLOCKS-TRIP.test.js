'use strict';
// ============================================================================
// test/CUSTODY-FLOW-BLOCKS-TRIP.test.js — البند: CUSTODY-FLOW-BLOCKS-TRIP
//   العيب الأصلي: شرط «إقرار العميل» كان مستحيل بالإعداد الافتراضي ⇒ أي نقلة عليها عهدة بتقف.
//   الشرط دلوقتي: بالإعداد الافتراضي النقلة بتكمّل (الشرط ٥ متوقف مش مفعّل)، ولما المفتاح يتفتح
//   البوابة تقفل لحد ما الإقرار يتسجل، وتفتح بعده. (custodyflow.js:437-457)
//   node test/CUSTODY-FLOW-BLOCKS-TRIP.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('custblock');
const T = H.harness('CUSTODY-FLOW-BLOCKS-TRIP');
const CF = require('../custodyflow');

B.ins('operations', { code: 'OP-CB', client: 'CD-CB', truck: 'TR-CB', status: 'تم التحميل', start_date: '2026-12-29', c_rate: 600, s_rate: 500, qty_plan: 20, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'نعم' });
// سجل عهدة ساري + مكان ووقت (بيتاخدوا من مرحلة الوصول للتحميل أو يتكتبوا على السجل)
B.ins('custody', { operation: 'OP-CB', code: 'CU-CB', custody_place: 'مخزن القاهرة', custody_at: '2026-12-29T09:00:00Z', amount: 5000, currency: 'جنيه' });
B.ins('op_stage_events', { op: 'OP-CB', stage: 7, event_at: '2026-12-29T08:30:00Z', recorded_at: '2026-12-29T08:30:00Z', by_user: 'driver1', by_role: 'driver', approx: 0, void: 0 });

const set = (k, v) => { B.D.db.prepare('INSERT OR REPLACE INTO settings (k,v) VALUES (?,?)').run(k, JSON.stringify(v)); B.D.bump(); };

// (١) الافتراضي: شرط إقرار العميل موجود (قرار محمد: العهدة مقفولة لحد الإقرار) — بس **قابل للاستكمال**
let g = CF.gate('OP-CB');
T.ok(g.ok === false && (g.blocked || []).some((x) => /إقرار العميل/.test(x)), 'CUSTODY-FLOW-BLOCKS-TRIP: بالإعداد الافتراضي النقلة مقفولة لحد إقرار العميل (قرار مقصود)', JSON.stringify(g.blocked).slice(0, 200));
T.ok((g.conditions || []).some((x) => x.key === 'client_ack' && x.disabled !== true), 'CUSTODY-FLOW-BLOCKS-TRIP: شرط إقرار العميل مفعّل بالإعداد الافتراضي', JSON.stringify((g.conditions || [])[4] || {}).slice(0, 140));

// (٢) المسار الكامل بيتنفّذ: إقرار السواق + إقرار العميل الإلكتروني ⇒ البوابة تفتح (مش واقفة للأبد)
CF.recordDriverAck('OP-CB', { signer_name: 'سواق العهدة', by_user: 'driver1' });
g = CF.gate('OP-CB');
T.ok((g.blocked || []).every((x) => !/إقرار السواق/.test(x)), 'CUSTODY-FLOW-BLOCKS-TRIP: إقرار السواق شال شرطه', JSON.stringify(g.blocked).slice(0, 200));
CF.recordClientAck('OP-CB', { mode: 'electronic', signer_kind: 'client', signer_name: 'عميل العهدة', by_user: 'ops1' });
g = CF.gate('OP-CB');
T.ok(g.ok === true, 'CUSTODY-FLOW-BLOCKS-TRIP: بعد إقرار العميل الإلكتروني البوابة بتفتح — النقلة مش واقفة', JSON.stringify(g.blocked).slice(0, 200));

// (٣) وقفلها من الإعدادات: الشرط ٥ بيتوقف صريح
set('custody_client_ack_gate', 0);
const g2 = CF.gate('OP-CB');
const c5 = (g2.conditions || []).find((x) => x.key === 'client_ack') || {};
T.ok(c5.disabled === true && c5.ok === true, 'CUSTODY-FLOW-BLOCKS-TRIP: إطفاء المفتاح بيوقف الشرط صريح (disabled) مش يسيبه قافل', JSON.stringify(c5).slice(0, 140));
T.done();
