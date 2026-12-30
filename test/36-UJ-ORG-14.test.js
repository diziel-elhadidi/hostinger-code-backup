// test/36-UJ-ORG-14.test.js — UJ-ORG-14 (٣٠ ديسمبر ٢٠٢٦): العمولة والتكلفة والهامش مخفية عن السيلز
// قرار محمد 313142125: يتخفي عن السيلز commission · commission_amt · ins_cost · ins_margin
// على صفوف النقلات، ويفضل ظاهر price · balance · overdue، ومفيش حجب على أي دور تاني.
// المسار الحقيقي: /api/operations (قايمة) و/api/parties/:code/overview — الاتنين بيعدّوا من نفس القاعدة (finvis).
const H = require('./_evharness').boot('org-14');
const D = require('../db');
const FV = require('../finvis');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const HID = ['commission', 'commission_amt', 'ins_cost', 'ins_margin'];
const rowOf = async (ck) => { const r = await H.call('GET', '/api/operations', { cookie: ck }); const rows = Array.isArray(r.json) ? r.json : (r.json && r.json.rows) || []; return { status: r.status, row: rows[0] || {}, rows }; };

(async () => {
  try {
    const sales = H.user('s14', 'sales', { employee: 'E-14' });
    const admin = H.user('a14', 'admin');
    const exec = H.user('x14', 'executive');
    const fin = H.user('f14', 'fin_mgr');
    H.ins('parties', { code: 'P-14', name: 'عميل ١٤', type: 'عميل مباشر', sales_emp: 'E-14', credit_limit: 50000 });
    H.ins('offers', { code: 'OF-14', date: '2026-12-30', client: 'P-14', price: 20000, status: 'تم الاتفاق', sales_emp: 'E-14' });
    // نقلة فيها الأربعة: عمولة ٧٠٠ + تأمين بيع ٥٠٠ وتكلفة ٣٠٠ ⇒ هامش ٢٠٠
    H.ins('operations', { code: 'OP-14', date: '2026-12-30', client: 'P-14', offer: 'OF-14', status: 'قيد التنفيذ', approval: 'معتمد',
      commission: 700, ins_price: 500, ins_cost: 300, client_price: 20000 });

    // ١) القاعدة نفسها (مصدر واحد)
    ok('١) القاعدة: السيلز بس، والأربعة بس', JSON.stringify(FV.hiddenFor({ role: 'sales' })) === JSON.stringify(HID), FV.hiddenFor({ role: 'sales' }));
    ok('٢) مفيش حجب على الأدمن/التنفيذي/المدير المالي/المحاسب', ['admin', 'executive', 'fin_mgr', 'accountant'].every((r) => FV.hiddenFor({ role: r }).length === 0), ['admin', 'executive', 'fin_mgr', 'accountant'].map((r) => FV.hiddenFor({ role: r }).length));
    ok('٣) الرصيد والمتأخرات مش في قايمة الحجب', !HID.some((k) => FV.KEEP_FOR_SALES.indexOf(k) >= 0), FV.KEEP_FOR_SALES);

    // ٢) صف النقلة: السيلز مايشوفش الأربعة
    const s = await rowOf(H.sess(sales));
    ok('٤) السيلز شايف النقلة (الفيكستشر سليم)', s.status === 200 && s.row.code === 'OP-14', s.status + ' ' + s.row.code);
    ok('٥) مفيش commission على صف السيلز', !('commission' in s.row), Object.keys(s.row).filter((k) => /commission/.test(k)));
    ok('٦) مفيش commission_amt على صف السيلز', !('commission_amt' in s.row), Object.keys(s.row).filter((k) => /commission_amt/.test(k)));
    ok('٧) مفيش ins_cost على صف السيلز', !('ins_cost' in s.row), 'ins_cost' in s.row);
    ok('٨) مفيش ins_margin على صف السيلز', !('ins_margin' in s.row), 'ins_margin' in s.row);

    // ٣) ويفضل ظاهر: سعر العميل + الرصيد والمتأخرات
    ok('٩) سعر العميل لسه ظاهر للسيلز', 'price' in s.row || 'client_price' in s.row, Object.keys(s.row).filter((k) => /price/.test(k)));
    const ov = await H.call('GET', '/api/parties/P-14/overview', { cookie: H.sess(sales) });
    ok('١٠) الرصيد والمتأخرات لسه ظاهرين للسيلز', ov.status === 200 && ('balance' in (ov.json || {}) || 'overdue' in (ov.json || {})), ov.status + ' ' + Object.keys(ov.json || {}).filter((k) => /balance|overdue/.test(k)).join(','));

    // ٤) ومفيش حجب على حد تاني
    for (const [n, id] of [['الأدمن', admin], ['التنفيذي', exec]]) {
      const r = await rowOf(H.sess(id));
      ok('١١) ' + n + ' لسه شايف الأربعة', r.status === 200 && HID.every((k) => k in r.row), r.status + ' ' + HID.filter((k) => !(k in r.row)).join(','));
    }

    // ٥) الكارت/التفاصيل من نفس المصدر
    const det = await H.call('GET', '/api/operations/OP-14', { cookie: H.sess(sales) });
    // المدير المالي مالوش قراءة على كيان النقلات أصلًا (403) — القاعدة نفسها بتقول إنه مش محجوب عنه (فحص ٢)
    const finRow = await rowOf(H.sess(fin));
    ok('١١-ب) المدير المالي ممنوع من كيان النقلات قبل وبعد (مش من شغلنا)', finRow.status === 403, finRow.status);
    ok('١٢) التفاصيل برضه من غير الأربعة', det.status === 200 && !HID.some((k) => k in (det.json || {})), HID.filter((k) => k in (det.json || {})));

    console.log('\n36-UJ-ORG-14: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done(null, { pass, fail: fails.length });
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(null, { pass, fail: fails.length }); } catch (x) { } }
})();
