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
// ---------- السيناريو المركّب: عطلة معتمدة جوّه الفاتورة والقيد ----------
const DW = require(path.join(__dirname, '..', 'dwell'));
DW.ensure();
D.setSetting('dwell_fee_invoice', 'on');
ins('operations', { code: 'OP-LPD', offer: 'OF-LP', status: 'تحت التشغيل', start_date: '2026-12-02', truck: 'TR-LP', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0 });
D.db.prepare('UPDATE operations SET dwell_system=?, c_det_rate=? WHERE code=?').run('dwell_fee', 700, 'OP-LPD');
D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?')
  .run(JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, load_done: { at: '2026-12-21T00:00:00Z' } } }), 'OP-LPD');
DW.approveFee({ op: 'OP-LPD', egp: 700, user: { username: 'test-dwell' } });
try { D.bump(); } catch (e) { }
let err3 = null;
try { IN.createFromOp({ opCode: 'OP-LPD', dueDays: null, user: 'admin', notes: 'عطلة معتمدة' }); } catch (e) { err3 = e; }
H.ok(!err3, 'الفاتورة بالعطلة طلعت', err3 && err3.message);
const f3 = new (require('node:sqlite').DatabaseSync)(path.join(process.env.DATA_DIR, 'app.db'), { readOnly: true });
const inv3 = f3.prepare("SELECT * FROM invoices WHERE op_code='OP-LPD'").get();
const lines3 = f3.prepare("SELECT * FROM invoice_lines WHERE invoice_no=?").all(inv3 && inv3.invoice_no);
const lg3 = f3.prepare("SELECT * FROM ledger WHERE type='فاتورة عميل' AND doc_no=?").all(inv3 && inv3.invoice_no);
try { f3.close(); } catch (e) { }
const dwellLine = (lines3 || []).filter((l) => /عطلة/.test(String(l.description)));
H.ok(dwellLine.length === 1, 'سطر العطلة جوّه الفاتورة', dwellLine.length);
H.ok(dwellLine[0] && Math.abs((+dwellLine[0].line_total || 0) - 700) < 0.005, 'قيمة سطر العطلة ٧٠٠', dwellLine[0] && dwellLine[0].line_total);
const sumLines = (lines3 || []).reduce((a, l) => a + (+l.line_total || 0), 0);
H.ok(inv3 && Math.abs(sumLines - (+inv3.subtotal || 0)) < 0.005, 'مجموع السطور (بالعطلة) = قبل الضريبة', [sumLines, inv3 && inv3.subtotal]);
H.ok(lg3.length === 1, 'قيد الدفتر اترحّل مرة واحدة مع العطلة', lg3.length);
H.ok(lg3[0] && Math.abs((+lg3[0].net || 0) - (+inv3.subtotal || 0)) < 0.005, 'القيد = الإجمالي قبل الضريبة (شامل العطلة)', lg3[0] && [lg3[0].net, inv3.subtotal]);

H.done();
