// test/37-UJ-ORG-14-1.test.js — UJ-ORG-14.1 (٣٠ ديسمبر ٢٠٢٦): هامش الوكيل والعمولة
// قرار محمد 313142125: نفس الأربعة (commission · commission_amt · ins_cost · ins_margin) مخفية عن السيلز
// على صفوف النقلات، ومفيش حجب على حد تاني. البند ١٤.١ بيضيف حاجتين: عرض الوكيل (الهامش على طلبه)
// ومسار الكتابة — السيلز مايعدّلش العمولة ولا تكلفة/هامش التأمين.
// القاعدة واحدة في finvis (مش شرط في كل شاشة).
const H = require('./_evharness').boot('org-141');
const D = require('../db');
const FV = require('../finvis');
let pass = 0; const fails = [];
const ok = (n, c, x) => { if (c) { pass++; } else { fails.push(n + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };
const HID = ['commission', 'commission_amt', 'ins_cost', 'ins_margin'];
const rowsOf = async (ck) => { const r = await H.call('GET', '/api/operations', { cookie: ck }); return { status: r.status, rows: Array.isArray(r.json) ? r.json : (r.json && r.json.rows) || [] }; };

(async () => {
  try {
    const sales = H.user('s141', 'sales', { employee: 'E-141' });
    const admin = H.user('a141', 'admin');
    // وكيل + عميل تابع له + عرض وكيل (agent_code/agent_pct) + النقلة
    H.ins('parties', { code: 'AG-141', name: 'وكيل ١٤١', type: 'مورد' });
    H.ins('parties', { code: 'P-141', name: 'عميل ١٤١', type: 'عميل مباشر', sales_emp: 'E-141', agent: 'AG-141' });
    H.ins('offers', { code: 'OF-141', date: '2026-12-30', client: 'P-141', price: 30000, status: 'تم الاتفاق', sales_emp: 'E-141' });
    D.db.prepare('UPDATE offers SET agent_code=?, agent_pct=? WHERE code=?').run('AG-141', 0.03, 'OF-141');
    H.ins('operations', { code: 'OP-141', date: '2026-12-30', client: 'P-141', offer: 'OF-141', status: 'قيد التنفيذ', approval: 'معتمد',
      commission: 900, ins_price: 600, ins_cost: 400 });

    // ١) عرض الوكيل: السيلز مايشوفش العمولة/التكلفة/الهامش على نقلة طلب الوكيل
    const s = await rowsOf(H.sess(sales));
    const sRow = s.rows.find((r) => r.code === 'OP-141') || {};
    ok('١) السيلز شايف نقلة طلب الوكيل', s.status === 200 && sRow.code === 'OP-141', s.status + ' ' + sRow.code);
    ok('٢) مفيش عمولة ولا تكلفة/هامش تأمين', !HID.some((k) => k in sRow), HID.filter((k) => k in sRow));
    ok('٣) سعر العميل لسه ظاهر', 'price' in sRow || 'client_price' in sRow, Object.keys(sRow).filter((k) => /price/.test(k)));
    const a = await rowsOf(H.sess(admin));
    const aRow = a.rows.find((r) => r.code === 'OP-141') || {};
    ok('٤) الأدمن شايف الأربعة على نفس النقلة', HID.every((k) => k in aRow), HID.filter((k) => !(k in aRow)));

    // ٢) مسار الكتابة: السيلز مايكتبش العمولة ولا تكلفة/هامش التأمين
    const w = await H.call('POST', '/api/operations', { cookie: H.sess(sales), body: { date: '2026-12-30', client: 'P-141', offer: 'OF-141', commission: 5000 } });
    // السيلز مالوش كتابة على كيان النقلات أصلًا (403 من الراوتر) — والحارس في finvis بيمنع الحقل نفسه
    // لو الكيان اتفتح له يوم من الأيام. الاتنين مقفولين، ومفيش مسار بيكتب عمولة من حساب سيلز.
    ok('٥) كتابة عمولة من السيلز ⇒ مرفوضة', (w.status === 403 || w.status === 400), w.status + ' ' + String(w.body).slice(0, 140));
    let wErr = null; try { FV.assertWritable({ role: 'sales' }, { commission: 1 }); } catch (e) { wErr = e; }
    ok('٥-ب) والحارس بيرفض الحقل بالكود', !!wErr && wErr.code === 'FIN_FIELD_SALES_DENIED', wErr && wErr.code);
    ok('٦) ومفيش صف اتعمل', Number(D.db.prepare("SELECT COUNT(*) c FROM operations").get().c) === 1, D.db.prepare("SELECT COUNT(*) c FROM operations").get().c);
    ok('٧) وقيمة العمولة الأصلية مااتغيرتش', Number(D.db.prepare("SELECT commission FROM operations WHERE code='OP-141'").get().commission) === 900, D.db.prepare("SELECT commission FROM operations WHERE code='OP-141'").get().commission);
    // نفس الحقل من الأدمن مش بيترفض بقاعدة السيلز (القاعدة مش بتقفل على حد تاني)
    let adminErr = null; try { FV.assertWritable({ role: 'admin' }, { commission: 1 }); } catch (e) { adminErr = e.message; }
    ok('٨) القاعدة مش بتقفل على الأدمن', adminErr === null, adminErr);

    // ٣) القاعدة نفسها: صف فيه رصيد + عمولة ⇒ الرصيد بيفضل والعمولة بتتشال (للسيلز بس)
    const m = FV.mask('parties', { balance: 1200, overdue: 300, commission: 50, ins_cost: 10 }, { role: 'sales' });
    ok('٩) الرصيد والمتأخرات بيفضلوا', m.balance === 1200 && m.overdue === 300, m);
    ok('١٠) والعمولة والتكلفة بيتشالوا', !('commission' in m) && !('ins_cost' in m), Object.keys(m));
    ok('١١) ونفس الصف للأدمن زي ما هو', FV.mask('parties', { balance: 1200, commission: 50 }, { role: 'admin' }).commission === 50, 'اتشالت');
    ok('١٢) المصفوفة بتوصف القاعدة من نفس المصدر', (() => { const x = FV.matrix(); return x.hide_from.length === 1 && x.hide_from[0].role === 'sales' && x.hide_from[0].keys.length === 4 && x.keep_visible.sales.indexOf('balance') >= 0; })(), FV.matrix());

    console.log('\n37-UJ-ORG-14-1: ' + pass + ' passed, ' + fails.length + ' failed');
    if (fails.length) { for (const f of fails.slice(0, 12)) console.log('x ' + f); process.exitCode = 1; }
    H.done(null, { pass, fail: fails.length });
  } catch (e) { console.log('ERR ' + (e && e.stack || e)); process.exitCode = 1; try { H.done(null, { pass, fail: fails.length }); } catch (x) { } }
})();
