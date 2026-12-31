'use strict';
// test/p02-OPS-OFFER-STATUS-CONFLICT.test.js — OPS-OFFER-STATUS-CONFLICT
//   العيب: تنبيه «العرض ليس في حالة تم الاتفاق» كان بيطلع كاذب على نقلات عرضها «تم الاتفاق».
//   التيست بيشغّل computeAll الحقيقي على قاعدة حقيقية ويقارن التنبيه في الحالتين.
const H = require('./_evharness').boot('p02-offerflag');

(async () => {
  H.ins('parties', { code: 'CD-F1', name: 'عميل', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-OK', date: '2026-12-01', client: 'CD-F1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'تم الاتفاق', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-PEND', date: '2026-12-01', client: 'CD-F1', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'قيد التسعير', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-OK', offer: 'OF-OK', status: 'جاري التنفيذ', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-PEND', offer: 'OF-PEND', status: 'جاري التنفيذ', approval: 'معتمد' });

  const K = require('../compute');
  const c = K.computeAll();
  const byCode = {};
  for (const o of (c.R.operations || [])) byCode[o.code] = o;
  const ok = byCode['OP-OK'] || {};
  const pend = byCode['OP-PEND'] || {};

  H.ok(!!ok.code && !!pend.code, '١) النقلتين اتحسبوا', Object.keys(byCode).slice(0, 5));
  H.ok(!/ليس في حالة تم الاتفاق/.test(String(ok.flag || '')), '٢) عرض «تم الاتفاق» مابيطلعش عليه تنبيه كاذب', ok.flag);
  H.ok(/ليس في حالة تم الاتفاق/.test(String(pend.flag || '')), '٣) عرض مش «تم الاتفاق» لسه بيتنبّه عليه', pend.flag);

  H.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
