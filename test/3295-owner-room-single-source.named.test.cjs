'use strict';
// test/3295-owner-room-single-source.named.test.cjs — 3295 P26-NO-SINGLE-SOURCE
//   غرفة المالك كانت بتحسب أرقامها من مسار (owner-room-kpis) واللوحة من مسار تاني (kpi.js) —
//   نفس السؤال بإجابتين. التيست ده بيقيس الاتنين على نفس القاعدة ويقارن.
const H = require('./_evharness').boot('oroom3295');
const D = require('../db');

// نفس البيانات عند الاتنين: نقلتان مسلّمتان في ديسمبر + مصروف معتمد
H.ins('parties', { code: 'CD-3295', name: 'عميل 3295', type: 'عميل', status: 'نشط', approval: 'معتمد', phone: '01000003295' });
H.ins('offers', { code: 'OF-3295', client: 'CD-3295', status: 'مؤكد', date: '2026-12-02', from_place: 'القاهرة', to_place: 'الإسكندرية' });
for (const [c, d] of [['OP-3295-A', '2026-12-02'], ['OP-3295-B', '2026-12-09']]) {
  H.ins('operations', { code: c, status: 'تم التسليم', offer: 'OF-3295', start_date: d, delivery_date: d, approval: 'معتمد', c_cur: 'EGP', s_cur: 'EGP', tons: 20, c_rate: 1000, s_rate: 700 });
}
H.ins('expenses', { code: 'EX-3295', date: '2026-12-10', category: 'وقود', amount: 300, method: 'نقدي', details: 'ديزل', status: 'معتمد', dept: 'operations' });

const OD = require('../ownerdash');
const K = require('../kpi');

const room = OD.kpis();
const roomRows = (room && room.rows) || {};
const dash = K.summary('2026-12');
console.log('DBG room keys', Object.keys(roomRows).join(','));
console.log('DBG room month', roomRows.month, '| dash month', dash.month);

H.ok('3295 · غرفة المالك بترجّع أرقام متاحة', room && room.available === true && !!room.rows, JSON.stringify({ available: room && room.available }));
H.ok('3295 · الغرفة واللوحة على نفس الشهر', String(roomRows.month || '').slice(0, 7) === String(dash.month || '').slice(0, 7), 'room=' + roomRows.month + ' · dash=' + dash.month);

// المقارنة على الرقم المشترك فعلًا: هامش الشهر
const rm = roomRows.margin_month || {};
H.ok('3295 · هامش الشهر في الغرفة = نفس رقم لوحة المؤشرات (صافي)', Number(rm.value) === Number(dash.margin_net) && Number(rm.net) === Number(dash.margin_net), 'room=' + rm.value + ' · dash_net=' + dash.margin_net);
H.ok('3295 · الغرفة بتعرض الإجمالي والصافي مع بعض', rm.gross != null && rm.net != null && Number(rm.gross) >= Number(rm.net), JSON.stringify({ gross: rm.gross, net: rm.net }));

// ومصدر الرقم مكتوب معاه
H.ok('3295 · الغرفة بتقول مصدر الرقم', !!(room.source_code || (room.rows && room.rows.source)), JSON.stringify({ source: room.source_code }));

H.done();
