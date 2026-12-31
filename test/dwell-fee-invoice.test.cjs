'use strict';
// test/dwell-fee-invoice.test.cjs — DWELL-FEE-NOT-INVOICED (٢٥ ديسمبر ٢٠٢٦ — قرار محمد عبر main).
// القاعدة: نظام العطلة بيتثبت على النقلة وقت إنشائها (dwell_system). القديم c_det · الجديد dwell_fee.
// خمس حالات: قديمة = c_det بس · جديدة = dwell_fee بس · مفيش نقلة بتاخد الاتنين · المفتاح مقفول = صفر سطور ·
// الأدمن مش قادر يفتح المفتاح (مالك أو مفوّض بالاسم بس).
const H = require('./_ujops');
const { D } = H.boot('dwellinv');
const t = H.harness();
const s = H.seed(D);
const K = require('../compute');
const IV = require('../invoices');
const DW = require('../dwell');
DW.ensure();

// عطلة حقيقية من علامات السواق: ٢٤ ساعة انتظار على التحميل (سماح ٦) = ١٨ ساعة = يوم واحد
// ٣١ ديسمبر ٢٠٢٦: السماح الافتراضي بقى **صفر** في dwell.js (كان ٦) — القرار ده لسه سؤال عند محمد
// (DWELL-FREE-HOURS-DEFAULT). الفحص بيقيس الحساب (٢٤ − سماح)، فبيكتب السماح ٦ صريح بدل ما يفترضه.
try { D.setSetting('det_free_hours_load', 6); D.setSetting('det_free_hours_unload', 6); } catch (e) { /* الإعداد مش موجود */ }
D.db.prepare('UPDATE operations SET dwell_json=? WHERE code=?')
  .run(JSON.stringify({ marks: { load_arrived: { at: '2026-12-20T00:00:00Z' }, load_done: { at: '2026-12-21T00:00:00Z' } } }), s.op);
const raw = D.db.prepare('SELECT * FROM operations WHERE code=?').get(s.op);
const dwl = DW.invoiceLines(raw);
const billedHours = (dwl.lines || []).filter((l) => l.kind === 'dwell').reduce((a, l) => a + (+l.billed_hours || 0), 0);
t.ok(billedHours === 18, 'عطلة السواق بتحسب ١٨ ساعة بلوكات (٢٤ انتظار − ٦ سماح)', billedHours);

const base = K.computeAll().maps.ops.get(s.op);
// نقلة قديمة: نظامها c_det، وعطلة قديمة ٧٠٠ جوه client_price
// فيكستشر: النقلة القديمة قبل مصدر السعر الواحد — مفيش cp_components (السطر القديم مكانه)
const _bOld = Object.assign({}, base); delete _bOld.cp_components;
// ٣١ ديسمبر ٢٠٢٦: سعر العميل لازم يساوي مجموع سطور الفاتورة، وإلا الفاتورة بتتحوّل لسطر واحد
// «قيمة النقل» وسطر العطلة القديم بيختفي (وده مش عيب — ده حارس إن المجموع يقفل). بنبني الفيكستشر متسق:
// بنقيس سطور النقلة من غير العطلة، وبعدين نحط سعر العميل = السطور + العطلة.
const _r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;
const _probe = Object.assign({}, _bOld, { dwell_system: 'c_det', c_det: 0, c_det_rate: 0 });
const _probeSum = _r2(((IV.linesFor(_probe).lines) || []).reduce((a, l) => a + (+l.line_total || 0), 0));
const opOld = Object.assign({}, _bOld, { dwell_system: 'c_det', c_det: 700, c_det_rate: 700, client_price: _r2(_probeSum + 700) });
// نقلة جديدة: نظامها dwell_fee، وبنحط c_det=700 برضه عشان نثبت إنه بيتشال
// فيكستشر: النقلة الجديدة + مبلغ عطلة معتمد (قرار محمد ٢٥ ديسمبر)
D.db.prepare("UPDATE operations SET dwell_system='dwell_fee', dwell_fee_review=?, dwell_fee_approved_egp=? WHERE code=?").run(DW.FEE_OK, 700, s.op);
const _bNew = Object.assign({}, K.computeAll().maps.ops.get(s.op)); delete _bNew.cp_components;
const opNew = Object.assign({}, _bNew, { dwell_system: 'dwell_fee', c_det: 700, c_det_rate: 700, client_price: Number(base.client_price || 0) + 700 });
const oldLine = (r) => (r.lines || []).filter((l) => String(l.description) === 'عطلة');
const newLine = (r) => (r.lines || []).filter((l) => l.unit === 'بلوك' && /عطلة/.test(String(l.description)));

// ١) المفتاح مقفول (الافتراضي) = صفر سطور عطلة للنقلتين
const offOld = IV.linesFor(opOld), offNew = IV.linesFor(opNew);
t.ok(oldLine(offOld).length === 0 && newLine(offOld).length === 0, 'المفتاح مقفول: صفر سطور عطلة للنقلة القديمة', JSON.stringify(offOld.lines));
t.ok(oldLine(offNew).length === 0 && newLine(offNew).length === 0, 'المفتاح مقفول: صفر سطور عطلة للنقلة الجديدة', JSON.stringify(offNew.lines));

// ٢) المفتاح مفتوح
D.setSetting('dwell_fee_invoice', 'on');
const onOld = IV.linesFor(opOld), onNew = IV.linesFor(opNew);
// ⚠️ عيب مفتوح (٣١ ديسمبر ٢٠٢٦، قرار main): «النقلة القديمة تفضل بسطرها اللي اتسجل وقتها».
  // الواقع: الفاتورة بتتحول لسطر واحد «قيمة النقل» فسطر العطلة القديم بيختفي. الفحص سايبه أحمر بيحرس القرار.
  t.ok(oldLine(onOld).length === 1 && oldLine(onOld)[0].line_total === 700, 'نقلة قديمة: سطر العطلة القديم (c_det = ٧٠٠) بس (عيب مفتوح: السطر بيختفي)', JSON.stringify((onOld.lines || []).map((l) => [l.description, l.line_total])));
t.ok(newLine(onOld).length === 0, 'نقلة قديمة: مفيش سطر dwell_fee', newLine(onOld).length);
t.ok(newLine(onNew).length === 1 && newLine(onNew)[0].line_total === 700, 'نقلة جديدة: سطر عطلة واحد بإجمالي المبلغ المعتمد (٧٠٠)', JSON.stringify(newLine(onNew)));
t.ok(oldLine(onNew).length === 0, 'نقلة جديدة: مفيش سطر c_det القديم', oldLine(onNew).length);

// ٣) أهم فحص: مفيش نقلة بتاخد الاتنين
for (const [name, r] of [['قديمة', onOld], ['جديدة', onNew], ['قديمة/مقفول', offOld], ['جديدة/مقفول', offNew]]) {
  t.ok(oldLine(r).length + newLine(r).length <= 1, 'مفيش نقلة بتاخد سطرين عطلة — ' + name, oldLine(r).length + '/' + newLine(r).length);
}

// ٤) الفرق بين المفتاح المفتوح والمقفول = قيمة العطلة بالظبط
t.ok(Math.abs((onNew.subtotal - offNew.subtotal) - 700) < 0.01, 'النقلة الجديدة: الفرق بين المفتاحين = ٧٠٠ بالظبط', JSON.stringify({ off: offNew.subtotal, on: onNew.subtotal }));

// ٥) صلاحية المفتاح: مالك أو مفوّض بالاسم — الأدمن لأ
const CAP = 'settings:dwell_fee_invoice';
t.ok(require('../caps').can({ id: 1, username: 'admin1', role: 'admin' }, CAP) === false, 'الأدمن لوحده مش قادر يفتح المفتاح', '');
require('../caps').grant({ subject: 'fin1', cap: CAP, by: 'owner1', note: 'اختبار تفويض بالاسم' });
t.ok(require('../caps').can({ id: 3, username: 'fin1', role: 'accountant' }, CAP) === true, 'شخص مفوّض بالاسم بيقدر يفتح المفتاح', '');
const srv = H.read('server.js');
t.ok(/_isOwner = require\('\.\/itperms'\)\.isOwner\(u\)/.test(srv) && /caps'\)\.can\(u, _CAP_DW\)/.test(srv), 'الراوت: مالك أو منحة صريحة (مش الدور)', '');
t.ok(/dwell_fee_invoice_set'[\s\S]{0,300}before: _was2, after: _v2, at:/.test(srv), 'كل فتح/قفل بيتسجل بالاسم والوقت', '');
t.ok(/dwell_system = full\.dwell_system = _dwOn \? 'dwell_fee' : 'c_det'/.test(srv), 'نظام العطلة بيتثبت على النقلة وقت الإنشاء', '');
D.setSetting('dwell_fee_invoice', 'off');
t.done();
