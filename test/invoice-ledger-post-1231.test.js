'use strict';
// test/invoice-ledger-post-1231.test.js — INVOICE-ISSUE-NOT-POSTED-TO-LEDGER (٣١ ديسمبر ٢٠٢٦)
// العيب المقيس على برود: `invoices` ٣ صفوف (50,898.15) و`ledger` مفيهوش الفاتورتين ⇒ كشف العميل «إجمالي الفواتير 0».
// القرار: الإصدار بيرحّل قيد «فاتورة عميل» في جدول `ledger` جوّه نفس المعاملة، بمفتاح منع تكرار على رقم الفاتورة.
// الاختبار بينفّذ createFromOp فعلًا ويقرا الجدول من اتصال تاني (مش بيقارن نص كود).
//   node test/invoice-ledger-post-1231.test.js
const path = require('node:path');
const H = require('./_evharness').boot('invledgerpost');
const D = H.D, ins = H.ins, now = D.now();
const IN = require(path.join(__dirname, '..', 'invoices'));
const K = require(path.join(__dirname, '..', 'compute'));

ins('parties', { code: 'CL-LP', type: 'عميل مباشر', client_class: 'شركة', name: 'عميل الترحيل', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
ins('offers', { code: 'OF-LP', date: '2026-12-01', client: 'CL-LP', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
ins('operations', { code: 'OP-LP', offer: 'OF-LP', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-LP', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
try { D.bump(); } catch (e) { }

let err = null;
try { IN.createFromOp({ opCode: 'OP-LP', dueDays: null, user: 'admin', notes: 'اختبار الترحيل' }); } catch (e) { err = e; }
H.ok(!err, 'الفاتورة طلعت', err && err.message);

const fresh = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const inv = fresh.prepare("SELECT * FROM invoices WHERE op_code='OP-LP'").get();
const lg = fresh.prepare("SELECT * FROM ledger WHERE type='فاتورة عميل' AND doc_no=?").all(inv && inv.invoice_no);
try { fresh.close(); } catch (e) { }

H.ok(!!inv, 'صف الفاتورة موجود');
H.ok(lg.length === 1, 'قيد «فاتورة عميل» اترحّل في جدول ledger مرة واحدة', lg.length);
H.ok(lg[0] && Math.abs((+lg[0].net || 0) - (+inv.subtotal || 0)) < 0.005, 'قيد الدفتر = قبل الضريبة في الفاتورة', lg[0] && [lg[0].net, inv.subtotal]);
H.ok(lg[0] && lg[0].party === 'CL-LP', 'القيد مربوط بالعميل الصح', lg[0] && lg[0].party);
H.ok(lg[0] && lg[0].operation === 'OP-LP', 'القيد مربوط بالنقلة', lg[0] && lg[0].operation);
H.ok(lg[0] && Math.abs((+lg[0].vat_rate || 0) - (+inv.vat_rate || 0)) < 0.0001, 'نسبة الضريبة على القيد زي الفاتورة', lg[0] && [lg[0].vat_rate, inv.vat_rate]);

// الشاشة بتقرا الدفتر — لازم العميل يشوف فاتورته
const c = K.computeAll();
const rows = ((c && c.R && c.R.ledger) || []).filter((r) => r.party === 'CL-LP' && r.type === 'فاتورة عميل');
H.ok(rows.length === 1, 'computeAll شايف قيد الفاتورة (ده اللي كشف العميل بيقراه)', rows.length);
H.ok(rows[0] && Math.abs((+rows[0].net || 0) - (+inv.subtotal || 0)) < 0.005, 'المبلغ اللي الشاشة هتعرضه = قبل الضريبة', rows[0] && rows[0].net);

// إعادة الإصدار ممنوعة ومابتكررش القيد
let err2 = null;
try { IN.createFromOp({ opCode: 'OP-LP', dueDays: null, user: 'admin' }); } catch (e) { err2 = e; }
H.ok(!!err2, 'إصدار تاني لنفس النقلة مرفوض', err2 && err2.message);
const fresh2 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const n2 = fresh2.prepare("SELECT count(*) c FROM ledger WHERE type='فاتورة عميل' AND doc_no=?").get(inv && inv.invoice_no);
try { fresh2.close(); } catch (e) { }
H.ok(n2 && +n2.c === 1, 'مفيش قيد مكرر بعد محاولة الإصدار التانية', n2 && n2.c);
H.done();
