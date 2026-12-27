'use strict';
// ============================================================================
// test/negative-take-silent-skip.money.behavior.test.js
// NEGATIVE-TAKE-SILENT-SKIP — لما توزيع النقلة يترفض، النقلة لازم تبان معلّمة بالسبب
//
// العيب على 6466f44b: `compute.js:462-463` بينادي `pricelayer.splitPrice` وبيستخدم النتيجة
// بس لو `_sp.ok`، كله جوه `try { } catch (e) { }` فاضي. لما التوزيع يترفض (نصيب ديزل سالب)
// النقلة بتفضل من غير `truck_take` و`dizel_take` و`s_inv_base` و`s_vat_amt`، ومفيش أي علامة.
//
// الفيكستشر: نقلة بنسب على مستوى النقلة (`op_split`) بتخلي نصيب ديزل سالب
// (إداري ١٪ + عمولة ١٪ − وكيل ٢٠٪)، وسعر عميل ٢٠٠٠٠.
//
//   (أ) النقلة عليها علامة رفض + كود NEGATIVE_TAKE + سبب مكتوب
//   (ب) مفيش نصيب ديزل سالب معروض على النقلة
// ============================================================================
const H = require('./_evharness').boot('negtake-silent');
const D = H.D;
const now = D.now();

H.ins('parties', { code: 'CL-S2', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل سالب', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-S2', date: '2026-12-01', client: 'CL-S2', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 20000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
H.ins('operations', {
  code: 'OP-S2', offer: 'OF-S2', client: 'CL-S2', status: 'جاري التنفيذ', start_date: '2026-12-02',
  tons: 20, c_rate: 1000, c_cur: 'جنيه', calc: 'بالوزن (طن)', approval: 'معتمد', created_at: now, is_test: 0,
});
// نسب النقلة: بتخلي نصيب ديزل سالب
try {
  D.db.prepare("INSERT OR REPLACE INTO op_split(operation, admin_fee_pct, diesel_margin_pct, agent_commission_pct, reason, set_by, set_at) VALUES(?,?,?,?,?,?,?)")
    .run('OP-S2', 0.01, 0.01, 0.20, 'فيكستشر تيست', 'test', now);
} catch (e) { console.log('WARN op_split insert: ' + (e && e.message)); }

// فيكستشر متأكد
H.ok(D.db.prepare("SELECT COUNT(*) n FROM operations WHERE code='OP-S2'").get().n === 1, 'فيكستشر: النقلة موجودة');
H.ok(D.db.prepare("SELECT COUNT(*) n FROM op_split WHERE operation='OP-S2'").get().n === 1, 'فيكستشر: نسب النقلة مسجلة (op_split)');

const K = require('../compute');
const comp = K.computeAll();
const o = comp.maps.ops.get('OP-S2');
H.ok(!!o, 'فيكستشر: النقلة داخلة الحساب', !!o);

// (أ) علامة الرفض
const flagged = !!(o && (o.split_blocked || o.split_code));
const reason = o && String(o.split_reason || '');
H.ok(flagged, '(أ) النقلة عليها علامة إن توزيعها مرفوض', o && JSON.stringify({ split_blocked: o.split_blocked, split_code: o.split_code, split_reason: reason, dizel_take: o.dizel_take }).slice(0, 240));
H.ok(o && String(o.split_code || '') === 'NEGATIVE_TAKE', '(أ) كود الرفض NEGATIVE_TAKE', o && String(o.split_code || ''));
H.ok(/نصيب ديزل/.test(reason), '(أ) السبب مكتوب وفيه «نصيب ديزل»', reason.slice(0, 160));

// (ب) مفيش نصيب سالب معروض
const dt = o && o.dizel_take;
H.ok(dt == null || Number(dt) >= 0, '(ب) مفيش نصيب ديزل سالب معروض على النقلة', String(dt));

H.done();
