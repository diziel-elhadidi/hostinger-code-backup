'use strict';
// ============================================================================
// test/shortage-credit-note.test.js — SHORTAGE-CREDIT-NOTE
//   قرار محمد ٢٥ ديسمبر ٢٠٢٦ (عبر main):
//     • الفاتورة بتفضل زي ما اتعملت — مفيش تعديل عليها، لا إجمالي ولا ضريبة.
//     • العجز بيطلع إشعار دائن منفصل مربوط بالفاتورة والنقلة، وقيمته = قيمة العجز بالظبط.
//     • قيد الإشعار: مدين إيراد النقل / دائن العميل. وقيد الفاتورة الأصلي زي ما هو، والاتنين متوازنين.
//     • رصيد العميل بينزل بالعجز.
//   مثال محمد: نقلة ١٠٬٠٠٠ · ضريبة ١٤٪ · عجز ٥٠٠ ⇒ رصيد العميل ١٠٬٩٠٠.
//   التشغيل: node test/shortage-credit-note.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('shortcn');
const D = H.D;
const ok = H.ok;
const ROOT = path.join(__dirname, '..');
const IN = require(path.join(ROOT, 'invoices'));
const J = require(path.join(ROOT, 'journal'));
const CN = require(path.join(ROOT, 'creditnotes'));

const now = D.now();
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const money = (x) => r2(x).toFixed(2);

try { D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); } catch (e) { }
D.setSetting('vat_rate', 0.14);
D.setSetting('vat_base_by_service', { trip_lump: 'total' });
// الرسوم الإدارية ٣٪ بتتضاف على النولون — بنطفيها في التيست عشان المثال يطلع بأرقام محمد بالحرف (١٠٬٠٠٠ + ١٤٪)
D.setSetting('pricing', { sales_layer: { admin_pct: 0 } });
// DEF-167 (٣١ ديسمبر ٢٠٢٦): مفتاح الإداري القديم (pricing.sales_layer.admin_pct) مابقاش هو المصدر —
// المصدر دلوقتي admin_fee_pct (adminfee.feeOf). من غيره الإداري ٣٪ بيتحسب والاختبار بيفشل على الأرقام مش على المنطق.
D.setSetting('admin_fee_pct', 0);
// DEF-167: حجز التأمين (insurance_reserve_pct) بقى بيخصم من الإيراد كسطر لوحده — بنطفيه هنا
// عشان الفحص يقيس أثر إشعار العجز على الإيراد بس (الفرق كان ١٬٣٠٠ = حجز تأمين، مش عجز).
D.setSetting('insurance_reserve_pct', 0);
D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered',?)").run(JSON.stringify('true'));
D.bump();

const acc = H.user('acc-short', 'accountant');
const cookie = H.sess(acc);
CN.ensure();

// ---------- الفيكستشر: عميل + عرض + نقلة ١٠٬٠٠٠ + عجز معتمد ٥٠٠ ----------
H.ins('parties', { code: 'CL-S1', type: 'عميل مباشر', name: 'عميل العجز', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-S1', date: '2026-12-01', client: 'CL-S1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
const mkOp = (code) => { H.ins('operations', { code, offer: 'OF-S1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', on_time: 'نعم', truck: 'TR-S1', tons: 20, qty_plan: 1, c_rate: 10000, c_calc: 'بالنقلة (مبلغ مقطوع)', c_vat: 'نعم', c_cur: 'جنيه', s_cur: 'جنيه', approval: 'معتمد', is_test: 0, created_at: now }); D.bump(); };
const mkShort = (code, op, amt) => { H.ins('shortages', { code, date: '2026-12-03', operation: op, details: 'عجز وزن بين التحميل والتفريغ', c_amount: amt, s_amount: null, status: 'معتمد', decided_by: 'acc-short', decided_at: '2026-12-03', created_at: now }); D.bump(); };
const invOf = (op) => D.db.prepare('SELECT * FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(op);
const cnsOf = (op) => D.db.prepare("SELECT * FROM credit_notes WHERE op_code=? ORDER BY id").all(op);

const mkPod = (op) => { H.ins('attachments', { entity: 'operations', ref_code: op, kind: 'إثبات تسليم (POD)', name: 'pod-' + op + '.jpg', stored: 'pod-' + op + '.jpg', mime: 'image/jpeg', size: 1, created_at: now }); D.bump(); };

mkOp('OP-S1');
mkPod('OP-S1');                       // تسليم بإثبات — عشان قيد الاعتراف بالإيراد يطلع زي الواقع
mkShort('SH-S1', 'OP-S1', 500);      // العجز معتمد قبل الفاتورة

// ---------- ١) إصدار الفاتورة ----------
let inv = null, invErr = null;
try { IN.createFromOp({ opCode: 'OP-S1', dueDays: null, user: 'acc-short', notes: 'shortage cn' }); } catch (e) { invErr = e; }
inv = invOf('OP-S1');
ok(!!inv, '(١) الفاتورة طلعت', invErr && invErr.message);
ok(!!inv && money(inv.subtotal) === '10000.00' && money(inv.vat_amount) === '1400.00' && money(inv.total) === '11400.00',
  '(١) الفاتورة: ١٠٬٠٠٠ + ضريبة ١٬٤٠٠ = ١١٬٤٠٠ — العجز مش مخصوم منها',
  inv && { sub: money(inv.subtotal), vat: money(inv.vat_amount), total: money(inv.total) });

// ---------- ٢) الإشعار الدائن: مستند منفصل بقيمة العجز ----------
let cn = cnsOf('OP-S1')[0];
ok(!!cn, '(٢) إشعار دائن اتعمل على النقلة');
ok(!!cn && money(cn.subtotal) === '500.00' && money(cn.vat_amount) === '70.00' && money(cn.total) === '570.00',
  '(٢) الإشعار = العجز ٥٠٠ + ضريبة ١٤٪ = ٥٧٠ (الفاتورة عليها ضريبة ⇒ الإشعار بنفس النسبة)',
  cn && { sub: money(cn.subtotal), vat: money(cn.vat_amount), total: money(cn.total) });
ok(!!cn && cn.invoice_no === inv.invoice_no && cn.op_code === 'OP-S1', '(٢) الإشعار مربوط بالفاتورة والنقلة', cn && { inv: cn.invoice_no, op: cn.op_code });
ok(!!cn && cn.party === 'CL-S1' && cn.status === 'صادرة' && cn.source === 'shortage', '(٢) الإشعار على العميل الصحيح ومصدره عجز', cn && { p: cn.party, s: cn.status, src: cn.source });

// إعادة النداء مابتكررش الإشعار ومابتلمسش الفاتورة
// (على شجرة الأب الدالة مش موجودة أصلاً — بنسجلها فحص فاشل بدل ما التيست يقع)
const callShortage = (op, label) => {
  if (typeof CN.shortageFor !== 'function') { ok(false, label + ' — creditnotes.shortageFor مش موجودة في الشجرة دي'); return; }
  CN.shortageFor(op, { username: 'acc-short' });
};
callShortage('OP-S1', '(٢) إعادة الحساب');
const inv2 = invOf('OP-S1');
ok(cnsOf('OP-S1').length === 1, '(٢) إعادة الحساب ماعملتش إشعار تاني — إشعار واحد لكل نقلة', cnsOf('OP-S1').length);
ok(money(inv2.total) === money(inv.total) && money(inv2.vat_amount) === money(inv.vat_amount) && money(inv2.subtotal) === money(inv.subtotal),
  '(١) والفاتورة بعد الإشعار زي ما هي بالحرف — نفس الإجمالي ونفس الضريبة',
  { before: [money(inv.subtotal), money(inv.vat_amount), money(inv.total)], after: [money(inv2.subtotal), money(inv2.vat_amount), money(inv2.total)] });

// ---------- ٣) الدفتر: قيدين، كل واحد متوازن، وقيد الفاتورة زي ما هو ----------
const cnCode = cn ? cn.code : '(مفيش إشعار)';
const entries = J.build({});
const invEntries = entries.filter((e) => e.operation === 'OP-S1' && e.kind === 'فاتورة عميل');
const cnEntries = entries.filter((e) => e.credit_note === cnCode);
ok(invEntries.length === 1, '(٣) قيد واحد للفاتورة', invEntries.length);
ok(cnEntries.length === 1, '(٣) قيد واحد للإشعار', cnEntries.length);

const lineOf = (e, pred) => (e && e.lines || []).filter(pred).reduce((a, l) => a + r2(l.debit) - r2(l.credit), 0);
const bal = (e) => r2((e && e.lines || []).reduce((a, l) => a + r2(l.debit), 0) - (e && e.lines || []).reduce((a, l) => a + r2(l.credit), 0));

const invE = invEntries[0], cnE = cnEntries[0];
ok(!!invE && money(lineOf(invE, (l) => l.party === 'CL-S1')) === '11400.00', '(٣) قيد الفاتورة: العميل مدين ١١٬٤٠٠ زي ما هو', invE && money(lineOf(invE, (l) => l.party === 'CL-S1')));
ok(!!invE && money(-lineOf(invE, (l) => l.group === J.ACC.wo)) === '10000.00' && money(-lineOf(invE, (l) => l.group === J.ACC.vat)) === '1400.00',
  '(٣) وقيد الفاتورة: إيراد مؤجل ١٠٬٠٠٠ + ضريبة ١٬٤٠٠ — مفيش خصم عجز جوّاه', invE && { wo: money(-lineOf(invE, (l) => l.group === J.ACC.wo)), vat: money(-lineOf(invE, (l) => l.group === J.ACC.vat)) });
ok(!!cnE && money(lineOf(cnE, (l) => l.group === J.ACC.rev)) === '500.00', '(٣) قيد الإشعار: إيراد النقل مدين ٥٠٠', cnE && money(lineOf(cnE, (l) => l.group === J.ACC.rev)));
ok(!!cnE && money(-lineOf(cnE, (l) => l.party === 'CL-S1')) === '570.00', '(٣) وقيد الإشعار: العميل دائن ٥٧٠ (العجز + ضريبته)', cnE && money(-lineOf(cnE, (l) => l.party === 'CL-S1')));
ok(!!cnE && money(lineOf(cnE, (l) => l.group === J.ACC.vat)) === '70.00', '(٣) وضريبة الإشعار ٧٠ مدينة على حساب الضريبة — مش مدفونة في الإيراد', cnE && money(lineOf(cnE, (l) => l.group === J.ACC.vat)));
ok(money(bal(invE)) === '0.00' && money(bal(cnE)) === '0.00', '(٣) القيدين متوازنين', { inv: money(bal(invE)), cn: money(bal(cnE)) });
const totD = r2(entries.reduce((a, e) => a + e.lines.reduce((x, l) => x + r2(l.debit), 0), 0));
const totC = r2(entries.reduce((a, e) => a + e.lines.reduce((x, l) => x + r2(l.credit), 0), 0));
ok(Math.abs(totD - totC) < 0.01, '(٣) اليومية كلها متوازنة', { d: totD, c: totC });

// ---------- ٤) رصيد العميل ----------
const custBal = (party) => r2(entries.reduce((a, e) => a + e.lines.filter((l) => l.party === party).reduce((x, l) => x + r2(l.debit) - r2(l.credit), 0), 0));
ok(money(custBal('CL-S1')) === '10830.00', '(٤) رصيد العميل ١٠٬٨٣٠ — نزل بالعجز وضريبته (١١٬٤٠٠ − ٥٧٠)', money(custBal('CL-S1')));
// DEF-167: سطر «تأمين محجوز» بقى بيتخصم من نفس مجموعة الإيراد (قاعدة لاحقة للتيست ده) —
// الفحص عن أثر إشعار العجز، فبنستثني حجز التأمين صراحةً بدل ما نغيّر الرقم.
// DEF-167: قيد «تأمين محجوز» (٣١ ديسمبر) بيمس إيرادات النقل كـpass-through لمستحق شركات التأمين.
// الفحص هنا عن أثر إشعار العجز على الإيراد، فبنستثني قيد التأمين (اللي فيه سطر مستحق لشركات التأمين).
const _isInsHold = (e) => e.lines.some((l) => l.group === J.ACC.ins_pay);
const netRev = (es) => r2(es.filter((e) => !_isInsHold(e)).reduce((a, e) => a + e.lines.filter((l) => l.group === J.ACC.rev).reduce((x, l) => x + r2(l.credit) - r2(l.debit), 0), 0));
ok(money(netRev(entries)) === '9500.00', '(٤) وإيراد النقل الصافي ٩٬٥٠٠ (١٠٬٠٠٠ − ٥٠٠) — الإشعار خصم من الإيراد مرة واحدة', money(netRev(entries)));

// ---------- ٥) عجز اتقرر بعد ما الفاتورة طلعت: الإشعار بيطلع وقت القرار ----------
mkOp('OP-S2');
mkPod('OP-S2');
let e2 = null;
try { IN.createFromOp({ opCode: 'OP-S2', dueDays: null, user: 'acc-short', notes: 'no shortage yet' }); } catch (e) { e2 = e; }
const invB = invOf('OP-S2');
ok(!!invB && money(invB.total) === '11400.00', '(٥) فاتورة النقلة التانية طلعت من غير عجز', e2 && e2.message);
ok(cnsOf('OP-S2').length === 0, '(٥) ومن غير إشعار — مفيش عجز لسه');
mkShort('SH-S2', 'OP-S2', 500);
callShortage('OP-S2', '(٥) إشعار العجز المتأخر');
const cnB = cnsOf('OP-S2')[0];
ok(!!cnB && money(cnB.subtotal) === '500.00' && money(cnB.total) === '570.00' && cnB.invoice_no === invB.invoice_no, '(٥) العجز اللي اتقرر بعدين طلع له إشعار بنفس الربط ونفس نسبة ضريبة الفاتورة', cnB && { t: money(cnB.total), inv: cnB.invoice_no });
const invB2 = invOf('OP-S2') || {};
ok(money(invB2.total) === '11400.00' && money(invB2.vat_amount) === '1400.00', '(٥) والفاتورة برضه مااتغيرتش', [money(invB2.subtotal), money(invB2.vat_amount), money(invB2.total)]);
const entries2 = J.build({});
const bal2 = (es) => r2(es.reduce((a, e) => a + e.lines.filter((l) => l.party === 'CL-S1').reduce((x, l) => x + r2(l.debit) - r2(l.credit), 0), 0));
ok(money(bal2(entries2)) === '21660.00', '(٥) ورصيد العميل على النقلتين = ١٠٬٨٣٠ × ٢ — كل عجز نزّل رصيده لوحده', money(bal2(entries2)));


// ---------- ٦) إشعار واحد لكل نقلة بالمبلغ الصح لما العجز يتغيّر ----------
// العجز بعد القرار مابيتعدلش في مكانه (moneyguard: «التصحيح بقرار إلغاء بسبب لا بتعديل الصف»).
// فالتغيير الحقيقي = بند عجز تاني بيتقرر، أو بند بيتلغى والباقي لسه معتمد. في الحالتين لازم يفضل
// إشعار واحد **سارية** بالمبلغ الصح — مش إشعارين ولا مبلغ قديم.
mkOp('OP-S3');
mkPod('OP-S3');
try { IN.createFromOp({ opCode: 'OP-S3', dueDays: null, user: 'acc-short', notes: 'multi shortage' }); } catch (e) { }
mkShort('SH-S3a', 'OP-S3', 500);
callShortage('OP-S3', '(٦) مزامنة إشعار العجز');
const activeCN = (op) => D.db.prepare("SELECT code, subtotal, status FROM credit_notes WHERE op_code=? AND COALESCE(status,'')<>'ملغاة' ORDER BY id").all(op);
const allCN = (op) => D.db.prepare('SELECT code, subtotal, status FROM credit_notes WHERE op_code=? ORDER BY id').all(op);
const custBalOf = (op, party) => r2(J.build({}).reduce((a, e) => a + (e.operation === op ? e.lines.filter((l) => l.party === party).reduce((x, l) => x + r2(l.debit) - r2(l.credit), 0) : 0), 0));
ok(activeCN('OP-S3').length === 1 && money(activeCN('OP-S3')[0].subtotal) === '500.00', '(٦) بعد أول بند عجز: إشعار ساري واحد بـ٥٠٠', JSON.stringify(activeCN('OP-S3')));

mkShort('SH-S3b', 'OP-S3', 300);
callShortage('OP-S3', '(٦) مزامنة إشعار العجز');
const act2 = activeCN('OP-S3');
ok(act2.length === 1, '(٦) بند عجز تاني (٣٠٠) → إشعار ساري واحد بس، مش اتنين', JSON.stringify(allCN('OP-S3')));
ok(act2.length === 1 && money(act2[0].subtotal) === '800.00', '(٦) والمبلغ بقى ٨٠٠ (٥٠٠ + ٣٠٠)', act2[0] && money(act2[0].subtotal));
ok(allCN('OP-S3').length === 2 && allCN('OP-S3').filter((x) => x.status === 'ملغاة').length === 1, '(٦) القديم اتلغى بالتصحيح (مفيش تعديل على مستند مرقّم)', JSON.stringify(allCN('OP-S3')));
ok(money(custBalOf('OP-S3', 'CL-S1')) === '10488.00', '(٦) ورصيد العميل ١٠٬٤٨٨ (١١٬٤٠٠ − ٩١٢ = ٨٠٠ + ١٤٪)', money(custBalOf('OP-S3', 'CL-S1')));
{ const cnE2 = J.build({}).filter((e) => e.operation === 'OP-S3' && e.kind === 'إشعار دائن');
  ok(cnE2.length === 1, '(٦) وفي الدفتر قيد إشعار واحد بس للنقلة', cnE2.length); }

// البند التاني اتلغى: الباقي المعتمد ٥٠٠ → الإشعار يرجع ٥٠٠، مش يتلغى بالكامل
D.db.prepare("UPDATE shortages SET status='ملغى' WHERE code='SH-S3b'").run(); D.bump();
const voidShort = (op, why, label) => { if (typeof CN.voidShortageFor !== 'function') { ok(false, label + ' — creditnotes.voidShortageFor مش موجودة في الشجرة دي'); return; } CN.voidShortageFor(op, why, { username: 'acc-short' }); };
voidShort('OP-S3', 'البند التاني اتلغى', '(٦) إلغاء بند عجز');
const act3 = activeCN('OP-S3');
ok(act3.length === 1 && money(act3[0].subtotal) === '500.00', '(٦) بند اتلغى والباقي ٥٠٠ → إشعار ساري واحد بـ٥٠٠', JSON.stringify(act3));
ok(money(custBalOf('OP-S3', 'CL-S1')) === '10830.00', '(٦) ورصيد العميل رجع ١٠٬٨٣٠', money(custBalOf('OP-S3', 'CL-S1')));

// كل بنود العجز اتلغت: مفيش عجز ⇒ مفيش إشعار ساري، والرصيد يرجع كامل
D.db.prepare("UPDATE shortages SET status='ملغى' WHERE operation='OP-S3'").run(); D.bump();
voidShort('OP-S3', 'كل بنود العجز اتلغت', '(٦) إلغاء كل بنود العجز');
ok(activeCN('OP-S3').length === 0, '(٦) مفيش عجز معتمد → مفيش إشعار ساري', JSON.stringify(activeCN('OP-S3')));
ok(money(custBalOf('OP-S3', 'CL-S1')) === '11400.00', '(٦) ورصيد العميل رجع ١١٬٤٠٠ كامل', money(custBalOf('OP-S3', 'CL-S1')));
{ const cnE3 = J.build({}).filter((e) => e.operation === 'OP-S3' && e.kind === 'إشعار دائن');
  ok(cnE3.length === 0, '(٦) ومفيش قيد إشعار في الدفتر خالص', cnE3.length); }


// ---------- ٧) فاتورة بلا ضريبة ⇒ الإشعار بلا ضريبة (قرار محمد: الحالتين في التيست) ----------
D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); D.bump();
mkOp('OP-S4');
D.db.prepare("UPDATE operations SET c_vat='لا' WHERE code='OP-S4'").run(); D.bump();   // نقلة بلا ضريبة
mkPod('OP-S4');
mkShort('SH-S4', 'OP-S4', 500);
let e4 = null;
try { IN.createFromOp({ opCode: 'OP-S4', dueDays: null, user: 'acc-short', notes: 'no vat' }); } catch (e) { e4 = e; }
const inv4 = invOf('OP-S4') || {};
const cn4 = cnsOf('OP-S4')[0];
ok(money(inv4.vat_amount) === '0.00' && money(inv4.total) === '10000.00', '(٧) الفاتورة بلا ضريبة: ١٠٬٠٠٠', [money(inv4.subtotal), money(inv4.vat_amount), money(inv4.total)]);
ok(!!cn4 && money(cn4.subtotal) === '500.00' && money(cn4.vat_amount) === '0.00' && money(cn4.total) === '500.00', '(٧) والإشعار بلا ضريبة: ٥٠٠', cn4 && [money(cn4.subtotal), money(cn4.vat_amount), money(cn4.total)]);
const bal4 = r2(J.build({}).reduce((a, e) => a + (e.operation === 'OP-S4' ? e.lines.filter((l) => l.party === 'CL-S1').reduce((x, l) => x + r2(l.debit) - r2(l.credit), 0) : 0), 0));
ok(money(bal4) === '9500.00', '(٧) ورصيد العميل ٩٬٥٠٠ (١٠٬٠٠٠ − ٥٠٠)', money(bal4));

H.done('SHORTAGE-CREDIT-NOTE');
