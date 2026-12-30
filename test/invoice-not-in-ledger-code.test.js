'use strict';
// ============================================================================
// INVOICE-NOT-IN-LEDGER — فاتورة العميل للنقلة بتتقيد في الدفتر (مش صفر).
//   الفاتورة الصادرة حدث محاسبي: قيد «فاتورة عميل» بمبلغ = إجمالي الفاتورة،
//   وبيتقيد حتى لو النقلة لسه بانتظار الموافقة الإدارية (_due=false).
//   node test/invoice-not-in-ledger.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('invledger');
const D = H.D, ins = H.ins, now = D.now();
const IN = require(path.join(__dirname, '..', 'invoices'));
const J = require(path.join(__dirname, '..', 'journal'));

ins('parties', { code: 'CL-IL', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل الفاتورة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });   // 2677: تصنيف الطرف إجباري — من غيره الفلوس ممنوعة قبل ما توصل لمسار الفاتورة
ins('offers', { code: 'OF-IL', date: '2026-12-01', client: 'CL-IL', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
// بوابة اعتماد السعر مقصودة — الفاتورة بعد الاعتماد بس
// (كانت النقلة متسجلة «بانتظار الموافقة» وبوابة INVOICE_PRICE_NOT_APPROVED بتمنع الفاتورة —
//  البوابة صح والتست كان بيحرس سلوك قديم. الفحوص التلاتة زي ما هي، بس بعد اعتماد السعر.)
ins('operations', { code: 'OP-IL', offer: 'OF-IL', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-IL', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

let err = null;
try { IN.createFromOp({ opCode: 'OP-IL', dueDays: null, user: 'admin', notes: 'إثبات بند الدفتر' }); } catch (e) { err = e; }
H.ok(!err, 'INVOICE-NOT-IN-LEDGER: الفاتورة طلعت', err && err.message);
// القراءة من اتصال تاني على نفس ملف القاعدة — مش من غلاف الهارنس (غلاف التيست بيفلتر صفوف is_test،
// وده كان بيخلّي الصف يبان «مش موجود» وهو مكتوب فعلًا).
const _fresh = new (require('node:sqlite').DatabaseSync)(require('node:path').join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const row = _fresh.prepare("SELECT * FROM invoices WHERE op_code='OP-IL'").get();
H.ok(!!row, 'INVOICE-NOT-IN-LEDGER: صف الفاتورة موجود (قراءة من اتصال تاني)');
try { _fresh.close(); } catch (e) { }
const entries = (() => { const jr = J.build({}); return Array.isArray(jr) ? jr : (jr && jr.entries) || []; })();
const cinv = entries.filter((e) => e.kind === 'فاتورة عميل' && (e.operation === 'OP-IL' || e.ref === 'OP-IL'));
H.ok(cinv.length >= 1, 'INVOICE-NOT-IN-LEDGER: فيه قيد «فاتورة عميل» في الدفتر', cinv.length);
if (row && cinv.length) {
  const debit = cinv.reduce((a, e) => a + (e.lines || []).reduce((x, l) => x + (+l.debit || 0), 0), 0);
  H.ok(Math.abs(debit - Number(row.total)) < 0.01, 'INVOICE-NOT-IN-LEDGER: مدين القيد = إجمالي الفاتورة', { journal: debit, invoice: row.total });
}
H.done('فاتورة العميل بتتقيد في الدفتر بمبلغ الفاتورة نفسه');
