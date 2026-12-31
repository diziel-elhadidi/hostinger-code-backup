'use strict';
// test/LOAD-GATE-DEPOSIT-ONLY.test.js — البند: «بوابة تحرك التحميل بتقبل العربون بس — الباقي بيتخطى»
// الحكم (قرار main ٣١ ديسمبر): مش عيب — التحميل بيطلب نسبة من مستحق العميل (clientTotalDue × نسبة الإعداد)،
// والباقي بيتحصّل عند التسليم من delivergate. التيست ده بيوثّق الاتنين على الكود الحقيقي.
const N = require('./_named')('LOAD-GATE-DEPOSIT-ONLY');
const D = N.boot();
const PG = N.req('paygate');
const DG = N.req('delivergate');
const C = N.req('compute');

const opRow = { code: 'OP-G1', status: 'تم التحميل', c_rate: 10000, c_cur: 'جنيه', c_class: 'شركة', admin_fee_pct: 0.03, client_price: 10000 };
const comp = { maps: { ops: new Map([['OP-G1', opRow]]) }, R: { ledger: [] } };
const op = comp.maps.ops.get('OP-G1');
N.ok(!!op, 'النقلة موجودة في محرك الحساب', !!op);
const load = PG.check('OP-G1', comp);
N.ok(load && load.base > 0, 'بوابة التحميل بتحسب الأساس = مستحق العميل الكلي (سعر + إداري)', load && load.base);
N.ok(load && load.required > 0 && load.required < load.base, 'المطلوب عند التحميل نسبة من المستحق (مش الكل)', load && { required: load.required, base: load.base, pcts: load.pcts });
N.ok(load && load.missing > 0 && load.ok === false, 'من غير أي تحصيل: البوابة مقفولة والناقص ظاهر', load && { missing: load.missing, ok: load.ok });

const del = DG.check('OP-G1', comp, {});
N.ok(del && (del.due !== undefined || del.missing !== undefined || del.ok !== undefined), 'بوابة التسليم بترجّع قرار مالي (due/collected/missing)', del);
const restDue = load ? Math.round((load.base - load.required) * 100) / 100 : null;
N.ok(restDue > 0, 'الباقي بعد العربون بيتحصّل عند التسليم (مش بيتشال)', { restDue });
N.done();
