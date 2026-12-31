'use strict';
// test/dwell-fee-invoice.test.cjs — DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد عبر main).
// أربع حالات: مقفول = صفر سطور عطلة · مفتوح = سطر واحد بقيمة أيام × سعر يوم العقد · مفيش سطرين أبدًا ·
// مفتاح الفتح للمالك/المفوّض بالاسم بس (الأدمن لأ) وكل تغيير ليه سطر تدقيق.
const H = require('./_ujops');
const { D } = H.boot('dwellinv');
const t = H.harness();
const _ok0 = t.ok.bind(t); t.ok = (c, l, x) => _ok0(c, 'DWELL-FEE-NOT-INVOICED: ' + l, x);
const s = H.seed(D);
const K = require('../compute');
const IV = require('../invoices');
const DW = require('../dwell');
DW.ensure();

// عطلة حقيقية من علامات السواق: ٢٤ ساعة انتظار على التحميل (سماح ٦) = ١٨ ساعة بلوكات = يوم واحد
D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?')
  .run(JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, load_done: { at: '2026-12-21T00:00:00Z' } } }), s.op);
const raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op);
// قرار محمد ٢٨ ديسمبر (285264637): مفيش بلوك مجاني — السماح الافتراضي صفر، والبلوك ٦ ساعات.
// قبل القرار كان السماح ٦ ساعات افتراضي، فالتيست ده كان متوقع ١٨ ساعة. القاعدة اتغيرت والرقم اتظبط.
const dwl = DW.invoiceLines(raw);
const dwLines = (x) => (x.lines || []).filter((l) => l.kind === 'dwell');
const billedHours = dwLines(dwl).reduce((a, l) => a + (+l.billed_hours || 0), 0);
t.ok(billedHours === 24, 'الافتراضي (سماح صفر): ٢٤ ساعة انتظار = ٢٤ ساعة محسوبة', billedHours);
t.ok(dwLines(dwl).reduce((a, l) => a + (+l.blocks || 0), 0) === 4, '٢٤ ساعة = ٤ بلوكات (٦ ساعات للبلوك)', JSON.stringify(dwLines(dwl).map((l) => l.blocks)));
// ولما المكان/الإعداد يكتب سماح صريح ٦ ساعات، الحساب بيرجع ١٨
D.setSetting('det_free_hours_load', '6');
const dwl6 = DW.invoiceLines(D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op));
const billed6 = dwLines(dwl6).reduce((a, l) => a + (+l.billed_hours || 0), 0);
t.ok(billed6 === 18, 'سماح صريح ٦ ساعات: ٢٤ انتظار − ٦ = ١٨ ساعة بلوكات', billed6);
t.ok(dwLines(dwl6).reduce((a, l) => a + (+l.blocks || 0), 0) === 3, '١٨ ساعة = ٣ بلوكات', JSON.stringify(dwLines(dwl6).map((l) => l.blocks)));
D.setSetting('det_free_hours_load', '0');

// c_det عمود محسوب مش مخزّن — بنحطه على صف الحساب زي ما compute بيرجّعه
// client_price في compute بيضم c_det جوّاه (compute.js:379) — بنحاكي ده: ١٠٠ نولون + ٧٠٠ عطلة
const _base = K.computeAll().maps.ops.get(s.op);
// فيكستشر: نظام جديد + مبلغ عطلة معتمد (قرار محمد ٢٥ ديسمبر)
D.db.prepare("UPDATE operations SET dwell_system='dwell_fee', dwell_fee_review=?, dwell_fee_approved_egp=? WHERE code=?").run(DW.FEE_OK, 700, s.op);
const _b2 = K.computeAll().maps.ops.get(s.op);
const op = Object.assign({}, _b2, { dwell_system: 'dwell_fee', c_det: 700, c_det_rate: 700, client_price: Number(_b2.client_price || 0) + 700 });
const dwellLines = (r) => (r.lines || []).filter((l) => /عطلة/.test(String(l.description || '')));

// ١) المفتاح مقفول (الافتراضي) = صفر سطور عطلة، والوعاء مشلول منه c_det
const off = IV.linesFor(op);
t.ok(dwellLines(off).length === 0, 'المفتاح مقفول: صفر سطور عطلة في الفاتورة', JSON.stringify(dwellLines(off)));
t.ok(off.subtotal < Number(op.client_price), 'المفتاح مقفول: إجمالي الفاتورة أقل من client_price بمقدار العطلة القديمة (اتشالت)', JSON.stringify({ subtotal: off.subtotal, price: op.client_price }));
t.ok(off.subtotal > 0, 'الوعاء بعد شيل العطلة القديمة فضل موجب (مفيش سالب)', off.subtotal);

// ٢) المفتاح مفتوح = سطر واحد بس بقيمة يوم × سعر يوم العقد
D.setSetting('dwell_fee_invoice', 'on');
const on = IV.linesFor(op);
const dl = dwellLines(on);
t.ok(dl.length === 1, 'المفتاح مفتوح: سطر عطلة واحد بس', dl.length);
t.ok(!!dl[0] && dl[0].line_total === 700 && dl[0].unit === 'بلوك', 'السطر بإجمالي المبلغ المعتمد ٧٠٠ (بلوكات)', JSON.stringify(dl[0]));
t.ok(!!dl[0] && /مبلغ معتمد/.test(String(dl[0].description)) && /700/.test(String(dl[0].description)), 'وصف السطر بيقول المبلغ المعتمد (مش ضربة حساب)', dl[0] && dl[0].description);
t.ok(Math.abs((on.subtotal - off.subtotal) - 700) < 0.01, 'الفرق بين المفتاح المفتوح والمقفول = سطر العطلة بالظبط (٧٠٠)', JSON.stringify({ off: off.subtotal, on: on.subtotal }));

// ٣) مفيش حالة سطرين
t.ok(dwellLines(off).length <= 1 && dwellLines(on).length <= 1, 'مفيش أي حالة يطلع فيها أكتر من سطر عطلة', JSON.stringify({ off: dwellLines(off).length, on: dwellLines(on).length }));

// ٤) نقلة من غير عطلة: المفتاح مفتوح برضه = صفر سطور
const op2 = H.code(D.insert('operations', { offer: s.offer, truck: s.truck, driver: s.driver, status: 'جاري التنفيذ', start_date: '2026-12-20', c_rate: 100, s_rate: 80, c_cur: 'جنيه', s_cur: 'جنيه', has_custody: 'لا' }, 'test'));
t.ok(dwellLines(IV.linesFor(Object.assign({}, K.computeAll().maps.ops.get(op2), { c_det: 0 }))).length === 0, 'نقلة بدون عطلة: مفيش سطر عطلة حتى لو المفتاح مفتوح', '');

// ٥) صلاحية المفتاح: مالك أو مفوّض بالاسم — الأدمن لأ (قاعدة أمر-٢٧٧)
const CAP = 'settings:dwell_fee_invoice';
const adm = { id: 1, username: 'admin1', role: 'admin' };
// المالك في النظام = أدمن + اسمه في قايمة المالكين (backupx.ownerNames) — الفحص هنا إن الراوت بيستخدم isOwner مش الدور
const srvOwner = /_isOwner = require\('\.\/itperms'\)\.isOwner\(u\)/.test(H.read('server.js'));
t.ok(srvOwner, 'مسار المالك في الراوت بيستخدم isOwner (مش الدور)', '');
t.ok(require('../caps').can(adm, CAP) === false, 'الأدمن لوحده مش قادر يفتح المفتاح', '');
require('../caps').grant({ subject: 'fin1', cap: CAP, by: 'owner1', note: 'اختبار تفويض بالاسم' });
t.ok(require('../caps').can({ id: 3, username: 'fin1', role: 'accountant' }, CAP) === true, 'شخص مفوّض بالاسم بيقدر يفتح المفتاح', '');
const srv = H.read('server.js');
t.ok(/'dwell_fee_invoice' in b[\s\S]{0,900}caps'\)\.can\(u, _CAP_DW\)/.test(srv), 'الراوت بيستخدم منحة صريحة (caps.can) مش الدور', '');
t.ok(/dwell_fee_invoice_set'[\s\S]{0,300}before: _was2, after: _v2, at:/.test(srv), 'كل فتح/قفل بيتسجل بالاسم والوقت', '');
D.setSetting('dwell_fee_invoice', 'off');
t.done();
