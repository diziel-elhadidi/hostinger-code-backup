'use strict';
// MONEY-PATH-NO-CANCEL-FILTER — تقارير الفلوس كانت بتجمع client_price للنقلات الملغاة.
const DIR = require('./_drill').mk('p03cancel-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03cancel');
const D = H.D;
const A = require('../analysis');

const base = { _due: true, _fx: false, deal: 'direct', start_date: '2026-12-20', crem: 0 };
const ops = [
  Object.assign({ code: 'OP-LIVE', status: 'تم التسليم', client_price: 1000, supplier_price: 700 }, base),
  Object.assign({ code: 'OP-CANC', status: 'ملغاة', client_price: 5000, supplier_price: 4000 }, base),
];
const live = A.liveTrips(ops);
H.ok(live.length === 1 && live[0].code === 'OP-LIVE', 'MONEY-PATH-NO-CANCEL-FILTER: النقلة الملغاة مستبعدة من النقلات الحية', live.map((o) => o.code).join(','));
const rev = live.reduce((a, o) => a + o.client_price, 0);
H.ok(rev === 1000, 'MONEY-PATH-NO-CANCEL-FILTER: الإيراد المحسوب ١٠٠٠ مش ٦٠٠٠ (الملغاة مش إيراد)', String(rev));
H.done();
