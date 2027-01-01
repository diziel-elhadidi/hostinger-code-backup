'use strict';
// test/dwell-line-unavailable.test.js — DWELL-LINE-UNAVAILABLE (٢٥ ديسمبر ٢٠٢٦ — قرار main).
// العيب: dwellInvoiceLine كان بيرجّع null لما dwell.invoiceLines يقع، فالسطر بيدخل linesFor كأن النقلة مفيهاش عطلة
// والفاتورة تطلع بمبلغ أقل من المستحق على مستند رايح للعميل.
// القرار: فشل حساب العطلة يمنع إصدار الفاتورة بسبب واضح (٤٠٠ DWELL_LINE_UNAVAILABLE)، مش يسقّط السطر.
// المدخل الحقيقي: النقلة من القاعدة (computeAll) ← linesFor، زي createFromOp/createDraftFromOp بالحرف.
//   node test/dwell-line-unavailable.test.js
const H = require('./_ujops');
const { D } = H.boot('dwellline');
const t = H.harness();
const s = H.seed(D);
const K = require('../compute');
const IV = require('../invoices');
const DW = require('../dwell');

// ١) العمود dwell_system بيتضاف بالـALTER من dwell.ensure() — لازم قبل أي إدخال، وإلا القيمة بتتسقط في السكوت
DW.ensure();
const cols = D.db.prepare('PRAGMA table_info(operations)').all().map((r) => r.name);
t.ok(cols.includes('dwell_system'), 'عمود dwell_system موجود على operations بعد ensure()', '');
// ٢) المفتاح مفتوح قبل الإدخال
D.setSetting('dwell_fee_invoice', 'on');
t.ok(IV.dwellInvoiceOn() === true, 'المفتاح dwell_fee_invoice مفتوح قبل الإدخال', '');

// ٣) نقلة حقيقية: نظام عطلة جديد + علامات سواق = ٢٤ ساعة انتظار على التحميل (سماح ٦) = ١٨ ساعة = يوم واحد
D.db.prepare('UPDATE operations SET dwell_system=?, c_det_rate=? WHERE code=?').run('dwell_fee', 700, s.op);
// ١ يناير ٢٠٢٧: مبلغ العطلة مايدخلش الفاتورة غير بعد اعتماد الأدمن (قرار محمد ٢٥ ديسمبر) — الفيكستشر لازم يعتمد زي dwell-fee-invoice
D.db.prepare("UPDATE operations SET dwell_fee_review=?, dwell_fee_approved_egp=? WHERE code=?").run(DW.FEE_OK, 700, s.op);
D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?')
  .run(JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, load_done: { at: '2026-12-21T00:00:00Z' } } }), s.op);
const raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op);
t.ok(raw.dwell_system === 'dwell_fee', 'dwell_system اتكتب على الصف فعلًا (مش اتسقط)', raw.dwell_system);
t.ok(DW.invoiceLines(raw).lines.filter((l) => l.kind === 'dwell').length === 1, 'dwell.invoiceLines بيرجّع سطر عطلة على الصف', '');

const o = K.computeAll().maps.ops.get(s.op);
t.ok(o && o.dwell_system === 'dwell_fee', 'النقلة المحسوبة (نفس اللي createFromOp بياخده) شايلة dwell_system', o && o.dwell_system);

// ---------- ٤) الاتجاه السليم: السطر موجود في الفاتورة ----------
const good = IV.linesFor(o);
// ١ يناير ٢٠٢٧: نظام العطلة الحالي بيحاسب بلوكات (unit='بلوك') مش أيام — الفحص بيدوّر على سطر العطلة نفسه
const dwellLine = (good.lines || []).filter((l) => /عطلة/.test(String(l.description)));
t.ok(dwellLine.length === 1, 'القراءة السليمة ⇒ سطر العطلة موجود في الفاتورة', JSON.stringify(good.lines));
t.ok(dwellLine[0] && dwellLine[0].line_total === 700, 'وقيمته ٧٠٠ (يوم × سعر يوم العقد)', dwellLine[0] && dwellLine[0].line_total);

// ---------- ٥) حقن فشل حساب العطلة ----------
// ١ يناير ٢٠٢٧: نقطة النداء الفعلية من invoices.js هي dwell.feeInvoiceLine (بعد بوابة الاعتماد) — الحقن عليها
const origIL = DW.feeInvoiceLine;
DW.feeInvoiceLine = () => { throw new Error('DWELL_CALC_BOOM (محقون في التيست)'); };
let thrown = null, silent = null;
try { silent = IV.linesFor(o); } catch (e) { thrown = e; } finally { DW.feeInvoiceLine = origIL; }

t.ok(silent === null, 'فشل حساب العطلة مارجّعش فاتورة ناقصة في السكوت', JSON.stringify(silent && silent.lines));
t.ok(thrown !== null, 'فشل حساب العطلة بيرمي خطأ (مش null صامت)', '');
t.ok(!!thrown && thrown.status === 400, 'الخطأ ٤٠٠ (مش ٥٠٠)', thrown && thrown.status);
t.ok(!!thrown && thrown.code === 'DWELL_LINE_UNAVAILABLE', 'الكود DWELL_LINE_UNAVAILABLE', thrown && thrown.code);
t.ok(!!thrown && /عطلة/.test(thrown.message) && /أقل من المستحق/.test(thrown.message), 'الرسالة بتقول السبب: سطر العطلة ما اتحسبش والفاتورة مش تطلع بمبلغ أقل من المستحق', thrown && thrown.message);

// ---------- ٦) الراوت بيوصّل الكود للعميل (مش ٥٠٠ مبهم) ----------
t.ok(/code: e\.invoice_no \? 'INVOICE_EXISTS' : \(e\.code \|\| undefined\)/.test(H.read('invoices.js')), 'راوت الإصدار بيرجّع e.code في الرد', '');

// ---------- ٧) بعد الرجوع: السطر رجع مكانه (الفشل هو اللي منع، مش التغيير) ----------
const again = IV.linesFor(o);
t.ok((again.lines || []).filter((l) => /عطلة/.test(String(l.description))).length === 1, 'بعد شيل الحقن: سطر العطلة رجع زي ما كان', JSON.stringify(again.lines));
t.done();
