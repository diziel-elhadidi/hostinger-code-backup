'use strict';
// ============================================================================
// test/vat-no-hidden-anywhere.test.js
// بند VAT-NO-HIDDEN-ANYWHERE — «ممنوع مبلغ ضريبة مخفي في الإجمالي — بوليصة وفاتورة ودفتر.
// يا السطر والمبلغ مع بعض، يا مفيش الاتنين».
//
// التلات مسارات:
//   ١) البوليصة: إجمالي مطبوع فيه ضريبة وسطرها مش موجود = ممنوع.
//   ٢) الفاتورة: total = subtotal + vat_amount دايمًا، ولو الضريبة أكبر من صفر السطر مطبوع.
//   ٣) الدفتر: كل قيد متوازن، وأي ضريبة على العميل ليها سطر على حساب الضريبة (مش مدفونة في الإيراد).
//
// التشغيل: node test/vat-no-hidden-anywhere.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('vathidden');
const D = H.D;
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(JSON.stringify(x)).slice(0, 220) : '')); } else console.log('✓ ' + l); };

const now = D.now();
const ROOT = path.join(__dirname, '..');
const IN = require(path.join(ROOT, 'invoices'));
const J = require(path.join(ROOT, 'journal'));
const B = require(path.join(ROOT, 'bol'));
const VG = require(path.join(ROOT, 'vatguard'));

try { D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); } catch (e) {}
D.setSetting('vat_rate', 0.14);
D.setSetting('vat_base_by_service', { trip_lump: 'total' });
D.bump();
const setSwitch = (v) => { if (v == null) D.db.prepare("DELETE FROM settings WHERE k='vat_registered'").run(); else D.db.prepare("INSERT OR REPLACE INTO settings(k,v) VALUES('vat_registered',?)").run(JSON.stringify(v)); D.bump(); };

H.ins('parties', { code: 'CL-H1', type: 'عميل مباشر', name: 'عميل إخفاء', status: 'نشط', approval: 'معتمد', credit_limit: 500000, created_at: now });
H.ins('offers', { code: 'OF-H1', date: '2026-12-01', client: 'CL-H1', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 0, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
const mkOp = (code, vat) => { const r = { code, offer: 'OF-H1', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', truck: 'TR-H1', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: now, approval: 'معتمد', is_test: 0, c_cur: 'جنيه', s_cur: 'جنيه' }; if (vat !== undefined) r.c_vat = vat; H.ins('operations', r); return r; };
mkOp('OP-H1', 'نعم');
mkOp('OP-H2');            // مفيش اختيار ⇒ الافتراضي مقفول

// ---------- ١) البوليصة ----------
const EXTRA = { trucks: { code: 'TR-H1', type: 'تريلا', head_plate: 'س ن ص 555', head_exp: '2027-06-01' }, drivers: { code: 'DR-H1', name: 'سواق' }, parties: { code: 'CL-H1', name: 'عميل إخفاء' } };
const TRIP = { code: 'OP-H0', status: 'تم التسليم', start_date: '2026-12-02', delivery_date: '2026-12-04', on_time: 'نعم', client: 'CL-H1', supplier: 'SUP-H1', truck: 'TR-H1', driver: 'DR-H1', qty_plan: 20, tons: 20, c_rate: 10000, s_rate: 8000, c_cur: 'جنيه', s_cur: 'جنيه', c_calc: 'بالنقلة (مبلغ مقطوع)', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'بضائع عامة', client_name: 'عميل إخفاء', supplier_name: 'مورد' };
const bolOf = (trip) => { const snap = B.buildSnapshot(trip, EXTRA); const html = B.printHtml({ snapshot: JSON.stringify(snap), verify_code: 'CCCC-0002', bol_no: 'DZL-2026-0092', signatures: [] }, 'client', {}); return { money: snap.money || {}, html }; };

setSwitch(null);
let r = bolOf(Object.assign({}, TRIP, { c_vat_amt: 2800, cinv: 202800 }));
ok(r.money.client_total === r.money.client_prevat, '(١) السويتش مقفول + cinv فيه ضريبة ⇒ الإجمالي المطبوع مش فيه ضريبة', { total: r.money.client_total, prevat: r.money.client_prevat });
ok(!/ضريبة القيمة المضافة/.test(r.html), '(١) ومفيش سطر ضريبة — السطر والمبلغ مش موجودين مع بعض');
ok(!/202,800|202800/.test(r.html), '(١) والإجمالي اللي فيه الضريبة مش مطبوع في أي مكان');

setSwitch('true');
r = bolOf(Object.assign({}, TRIP, { c_vat: 'نعم', c_vat_amt: 2800, cinv: 202800 }));
ok(r.money.client_total === Math.round((r.money.client_prevat + 2800) * 100) / 100, '(١) والسويتش مفتوح ⇒ الإجمالي فيه الضريبة', { total: r.money.client_total, prevat: r.money.client_prevat });
ok(/ضريبة القيمة المضافة/.test(r.html) && /2,800\.00/.test(r.html), '(١) وسطر الضريبة مطبوع بمبلغه — الاتنين مع بعض');
setSwitch(null);

// ---------- ٢) الفاتورة ----------
const mkInv = (code) => { try { IN.createFromOp({ opCode: code, dueDays: null, user: 'admin', notes: 'hidden-vat' }); } catch (e) { return { err: e }; } return { row: H.db.prepare('SELECT * FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(code) }; };
const a = mkInv('OP-H1');   // البوليصة مفتوحة
const b = mkInv('OP-H2');   // الافتراضي مقفول
ok(!!a.row && !!b.row, '(٢) الفاتورتين طلعوا', [a.err && a.err.message, b.err && b.err.message]);
const allInv = H.db.prepare('SELECT * FROM invoices').all();
let invBad = 0;
for (const iv of allInv) {
  if (Math.abs(Number(iv.total) - (Number(iv.subtotal) + Number(iv.vat_amount))) > 0.01) invBad++;
}
ok(invBad === 0, '(٢) كل فاتورة: الإجمالي = قبل الضريبة + الضريبة بالحرف — مفيش إجمالي فيه ضريبة من غير سطرها', { invoices: allInv.length, bad: invBad });
ok(a.row && Number(a.row.vat_amount) > 0, '(٢) فاتورة البوليصة المفتوحة عليها ضريبة', a.row && a.row.vat_amount);
// (طباعة الفاتورة نفسها بتتفحص تحت في الجزء اللي بيستنى الـAPI)
ok(b.row && Number(b.row.vat_amount) === 0, '(٢) وفاتورة البوليصة المقفولة من غير ضريبة', b.row && b.row.vat_amount);

// الحارس نفسه: إجمالي فيه ضريبة والسطر مش موجود = مرفوض
let thrown = null;
try { VG.assertTotal({ base: 10000, vat: 1400, total: 11400, on: false, where: 'فاتورة' }); } catch (e) { thrown = e; }
ok(!!thrown && thrown.code === 'VAT_HIDDEN', '(٢) الحارس بيرفض كتابة فاتورة إجماليها فيه ضريبة والسطر مش معاها', thrown && thrown.code);
const okOne = VG.assertTotal({ base: 10000, vat: 1400, total: 11400, on: true, where: 'فاتورة' });
ok(okOne.ok, '(٢) وبيقبل الحالة السليمة: السطر والمبلغ مع بعض');

// ---------- ٣) الدفتر ----------
const entries = J.build({});
let unbalanced = [];
for (const e of entries) {
  const d = (e.lines || []).reduce((x, l) => x + (Number(l.debit) || 0), 0);
  const c = (e.lines || []).reduce((x, l) => x + (Number(l.credit) || 0), 0);
  if (Math.abs(d - c) > 0.01) unbalanced.push({ ref: e.ref, kind: e.kind, debit: Math.round(d * 100) / 100, credit: Math.round(c * 100) / 100 });
}
ok(unbalanced.length === 0, '(٣) كل قيود الدفتر متوازنة — الضريبة مش مدفونة في الإيراد', unbalanced.slice(0, 3));
ok((entries.vat_violations || []).length === 0, '(٣) ومفيش أي مخالفة ضريبة/توازن في الدفتر', (entries.vat_violations || []).length);
const vatLines = entries.filter((e) => (e.lines || []).some((l) => l.group === 'ضريبة القيمة المضافة' && Number(l.credit) > 0));
ok(vatLines.length >= 1, '(٣) والضريبة المؤكدة ليها سطر على حساب الضريبة في الدفتر', vatLines.length);
const opEntry = entries.filter((e) => e.kind === 'فاتورة عميل' && e.ref === 'OP-H1');
const opVat = opEntry.reduce((x, e) => x + (e.lines || []).filter((l) => l.group === 'ضريبة القيمة المضافة').reduce((y, l) => y + (Number(l.credit) || 0), 0), 0);
ok(opVat > 0, '(٣) وقيد البوليصة المفتوحة فيه ضريبتها على حساب الضريبة', opVat);
let strictThrew = null;
try { J.build({ strict: true }); } catch (e) { strictThrew = e; }
ok(!strictThrew, '(٣) والوضع الصارم مش بيرمي — يعني مفيش قيد مخالف أصلًا', strictThrew && strictThrew.message);

// ---------- طباعة الفاتورة نفسها: السطر بيطلع في الورقة ----------
(async () => {
  const uid = H.user('acc-print', 'admin');
  const cookie = H.sess(uid);
  const pr = await H.call('GET', '/api/invoices/' + encodeURIComponent(a.row.invoice_no) + '/print', { cookie });
  ok(pr && pr.status === 200 && /ضريبة القيمة المضافة/.test(String(pr.body)), '(٢) وسطر الضريبة مطبوع في ورقة الفاتورة نفسها', pr && pr.status);
  console.log('\nVAT-NO-HIDDEN-ANYWHERE: ' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
  try { H.done(); } catch (e) {}
  process.exit(fails ? 1 : 0);
})();
