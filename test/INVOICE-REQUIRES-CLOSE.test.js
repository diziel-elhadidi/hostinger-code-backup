'use strict';
// ============================================================================
// test/INVOICE-REQUIRES-CLOSE.test.js — ٢ يناير ٢٠٢٧
//   INVOICE-NO-CLOSE-CHECK: الفاتورة كانت بتطلع لنقلة لسه مفتوحة (INV-2027-000001 طلعت
//   والنقلة مش مقفولة). الشرط الجديد **جنب** شرط الموافقة الإدارية مش بدله:
//   سعر معتمد **و** closed_at متسجل.
//   التشغيل: node test/INVOICE-REQUIRES-CLOSE.test.js
// ============================================================================
const H = require('./_evharness').boot('invclose');
let pass = 0, fail = 0;
const t = (n, ok, x) => { ok ? (pass++, console.log('✓ ' + n)) : (fail++, console.log('✗ ' + n + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : ''))); };
const INV = require('../invoices');

H.ins('parties', { code: 'CL-INV', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', active: 1, client_class: 'شركة' });
H.ins('operations', { code: 'OP-INV-1', client: 'CL-INV', truck: 'TRK-I', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', approval: 'معتمد', c_rate: 1000, tons: 5, c_cur: 'EGP', price_mode: 'سعر مسند', client_ok: 'موافق' });
H.ins('operations', { code: 'OP-INV-2', client: 'CL-INV', truck: 'TRK-I', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', approval: 'معتمد', c_rate: 1000, tons: 5, c_cur: 'EGP', price_mode: 'سعر مسند', client_ok: 'موافق', closed_at: new Date().toISOString(), proof_doc_id: 1, proof_by_role: 'سواق' });

(async () => {
  // (أ) نقلة مفتوحة ⇒ رفض برسالة عربية واضحة
  let e1 = null; try { INV.createFromOp({ opCode: 'OP-INV-1', user: 'qa.inv' }); } catch (e) { e1 = e; }
  t('١) نقلة مفتوحة ⇒ الفاتورة مابتطلعش', !!e1 && e1.status === 400, e1 && { status: e1.status, msg: e1.message });
  t('٢) والرسالة بتقول لازم تقفل النقلة الأول', !!e1 && /لازم تقفل النقلة الأول/.test(String(e1.message || '')), e1 && e1.message);
  t('٣) والكود INVOICE_TRIP_NOT_CLOSED', !!e1 && e1.code === 'INVOICE_TRIP_NOT_CLOSED', e1 && e1.code);
  const n1 = H.db.prepare("SELECT COUNT(*) n FROM invoices WHERE op_code='OP-INV-1'").get().n;
  t('٤) ومفيش فاتورة اتكتبت', n1 === 0, n1);

  // (ب) نفس النقلة مقفولة ⇒ الشرط مش بيمنع
  let e2 = null, ok2 = null; try { ok2 = INV.createFromOp({ opCode: 'OP-INV-2', user: 'qa.inv' }); } catch (e) { e2 = e; }
  t('٥) نقلة مقفولة: الشرط الجديد مابيمنعش (لو اتمنعت فبسبب تاني مش القفل)', !e2 || e2.code !== 'INVOICE_TRIP_NOT_CLOSED', e2 && { code: e2.code, msg: String(e2.message || '').slice(0, 120) });

  // (ج) شرط الموافقة لسه شغال (الشرطين مع بعض مش واحد بدل التاني)
  H.ins('operations', { code: 'OP-INV-3', client: 'CL-INV', truck: 'TRK-I', status: 'تم التسليم', start_date: '2027-01-02', delivery_date: '2027-01-02', approval: 'بانتظار الموافقة', c_rate: 1000, tons: 5, c_cur: 'EGP', price_mode: 'سعر مسند', client_ok: 'موافق', closed_at: new Date().toISOString(), proof_doc_id: 1 });
  let e3 = null; try { INV.createFromOp({ opCode: 'OP-INV-3', user: 'qa.inv' }); } catch (e) { e3 = e; }
  t('٦) نقلة مقفولة بس سعرها مش معتمد ⇒ لسه مرفوضة بكود الموافقة', !!e3 && e3.code === 'INVOICE_PRICE_NOT_APPROVED', e3 && { code: e3.code, msg: String(e3.message || '').slice(0, 120) });

  console.log('\nINVOICE-REQUIRES-CLOSE: ' + pass + ' ✓ / ' + fail + ' ✗');
  H.done(null, { pass, fail });
})();
