'use strict';
// _crseed.js — بذرة مشتركة لتيستات «الآجل المطلوب» (credit-requested).
// كل تيست بيعمل boot لوحده (عزل كامل)، والبذرة دي بتزرع نفس الصفوف الحقيقية في كل مرة:
//   C1 عميل موثوق (سجل تجاري + بطاقة ضريبية + ٣ نقلات اتدفعت في ميعادها) · C2 عميل مش موثق
//   S1 مورد مفعّل «بيقبل تأخير الفلوس» · S2 مورد من غير الفلتر
//   ٣ نقلات نوفمبر مدفوعة في ميعادها (أهلية) + ٣ نقلات ديسمبر مش مدفوعة (مستخلص)
// مفيش أي رقم في التيستات نفسها غير مدخلات السيناريو — الأرقام الحاكمة من الإعدادات.
function seed(H) {
  const db = H.db;
  const adm = H.user('adm-cr', 'admin');
  const exec = H.user('exec-cr', 'executive');
  const sup1 = H.user('sup-1', 'agent', { party: 'S1' });
  const sup2 = H.user('sup-2', 'agent', { party: 'S2' });
  const cli1 = H.user('cli-1', 'portal', { party: 'C1' });
  const cli2 = H.user('cli-2', 'portal', { party: 'C2' });
  try { require('../itperms').grant('owner-cr', 'adm-cr', 'settings', 30); } catch (e) { console.log('grant: ' + e.message); }

  H.ins('parties', { code: 'C1', name: 'عميل موثوق', type: 'عميل مباشر', status: 'نشط', commercial_reg: 'CR-111', tax_no: 'TAX-111', credit_limit: 0, is_test: 1 });
  H.ins('parties', { code: 'C2', name: 'عميل مش موثق', type: 'عميل مباشر', status: 'نشط', credit_limit: 0, is_test: 1 });
  H.ins('parties', { code: 'S1', name: 'مورد بيقبل تأخير', type: 'مورد', status: 'نشط', is_test: 1 });
  H.ins('parties', { code: 'S2', name: 'مورد مش بيقبل', type: 'مورد', status: 'نشط', is_test: 1 });

  const trip = (op, of, d, client, paidOn, due) => {
    H.ins('offers', { code: of, client: client, status: 'مقبول', created_at: d + 'T09:00:00Z', is_test: 1 });
    H.ins('operations', { code: op, offer: of, status: 'مقفلة مالياً', delivery_date: d, c_rate: 10000, tons: 10, is_test: 1 });
    H.ins('invoices', { invoice_no: 'INV-' + op, party_code: client, op_code: op, issue_date: d, created_at: d + 'T10:00:00Z', due_date: due, total: 100000, status: 'صادرة', is_test: 1 });
    if (paidOn) H.ins('payment_receipts', { receipt_no: 'RCP-' + op, client_id: client, amount: 100000, method: 'كاش', received_at: paidOn, status: 'approved', operation: op, is_test: 1 });
  };
  // نوفمبر: ٣ نقلات اتدفعت في ميعادها
  trip('OP-N1', 'OF-N1', '2026-11-11', 'C1', '2026-11-16', '2026-11-21');
  trip('OP-N2', 'OF-N2', '2026-11-12', 'C1', '2026-11-17', '2026-11-22');
  trip('OP-N3', 'OF-N3', '2026-11-13', 'C1', '2026-11-18', '2026-11-23');
  // ديسمبر: ٣ نقلات مش مدفوعة (مستخلص)
  trip('OP-D1', 'OF-D1', '2026-12-05', 'C1', null, null);
  trip('OP-D2', 'OF-D2', '2026-12-06', 'C1', null, null);
  trip('OP-D3', 'OF-D3', '2026-12-07', 'C1', null, null);

  return {
    adm, exec, sup1, sup2, cli1, cli2, db,
    ck: { adm: H.sess(adm), exec: H.sess(exec), s1: H.sess(sup1), s2: H.sess(sup2), c1: H.sess(cli1), c2: H.sess(cli2) },
  };
}

// اعتماد الحد الائتماني للعميل (صف «الأوامر» + العمود H) — مسار المنتج نفسه
async function approveLimit(H, ctx, client, amount, row) {
  return H.call('POST', '/api/credit-requested/limits', { cookie: ctx.ck.adm, body: { client: client, amount: amount, sheet_row: row || 'أوامر!A412', by: 'محمد' } });
}
// تفعيل فلتر المورد — من حسابه هو
async function supplierPref(H, ctx, cookie, accepts) {
  return H.call('POST', '/api/credit-requested/supplier-pref', { cookie: cookie, body: { accepts_delay: accepts } });
}
module.exports = { seed, approveLimit, supplierPref };
