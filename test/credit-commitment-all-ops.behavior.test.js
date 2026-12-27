'use strict';
// ============================================================================
// test/credit-commitment-all-ops.behavior.test.js — CREDIT-COMMITMENT-ALL-OPS
//   العيب: الالتزام الائتماني كان بيعدّ الرصيد + أوامر الشغل بس. النقلة اللي اتلتزم بيها
//   فعلًا ولسه مستنية الموافقة الإدارية (compute بيصفّر cinv) مكانتش بتتعدّ ⇒
//   سقف الائتمان بيسمح بعرض جديد والعميل ملتزم أصلًا بأضعاف السقف.
//   الإصلاح `0afbec5a`: holdValue بيعد كل النقلات غير الملغاة.
// ============================================================================
const H = require('./_evharness').boot('creditcommit');
const D = H.D;
const CG = require('../credit-gate');

H.ins('parties', { code: 'C1', type: 'عميل مباشر', name: 'عميل تجريبي', phone: '01001112223', status: 'نشط', approval: 'معتمد', client_class: 'فرد', credit_limit: 10000, credit_days: 0 });
// عرض جديد لسه من غير سعر (الطلب اللي بيتقيّم)
H.ins('offers', { code: 'OF-NEW', client: 'C1', date: '2026-12-20', from_place: 'القاهرة', to_place: 'الإسكندرية', status: 'مقبول', state: 'مقبول', pay_terms: 'آجل' });
// التزام قديم: نقلة اتعملت للعميل بلا موافقة إدارية (cinv لسه صفر ⇒ مابتدخلش balance)
H.ins('offers', { code: 'OF-OLD', client: 'C1', date: '2026-12-01', from_place: 'القاهرة', to_place: 'أسوان', status: 'مقبول', state: 'مقبول' });
H.ins('operations', { code: 'OP-OLD', offer: 'OF-OLD', client: 'C1', date: '2026-12-02', status: 'تم التحميل', c_rate: 40000, tons: 1, price: 40000, calc: 'بالوزن (طن)' });

const ev = CG.check('OF-NEW');
H.ok(!!ev, 'CREDIT-COMMITMENT: بوابة الائتمان رجّعت نتيجة', !!ev);
const open = Number(ev && (ev.open != null ? ev.open : ev.committed));
H.ok(open >= 40000, 'CREDIT-COMMITMENT: الالتزام بيعد النقلة غير المعتمدة (٤٠٫٠٠٠)', open);
H.ok(ev && ev.over === true, 'CREDIT-COMMITMENT: العميل فوق سقفه (١٠٫٠٠٠) فالنتيجة over', ev && { over: ev.over, limit: ev.limit, open: ev.open, code: ev.code });

H.done('CREDIT-COMMITMENT-ALL-OPS');
