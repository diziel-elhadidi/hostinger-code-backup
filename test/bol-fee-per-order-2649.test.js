'use strict';
// ============================================================================
// BOL-FEE-PER-ORDER-OVERRIDE (بند 2649) — تعديل مصاريف البوالص لكل طلب فوق الإعداد الافتراضي
//
// الرسم الافتراضي من الإعدادات (`paper_bol_fee`، ٢٥٠) — وتجاوز النقلة بيغلب.
// **صفر/فاضي = الإعداد العام، مش مجانًا.** التجاوز داخلي ومبيظهرش في أي رد للعميل.
//
// التست ده **تكاملي**: بيبني نقلة كاملة ويصدر فاتورة فعلية بـ`createFromOp`، ويقيس
// سطر «رسم بوليصة ورقية» في الفاتورة الناتجة — مش بيعيد بناء التعبير.
//
// التشغيل: node test/bol-fee-per-order-2649.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('bolfee2649');
const D = H.D;
let fails = 0;
const ok = (l, c, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('ok ' + l); };

const now = D.now();
D.setSetting('paper_bol_fee', 250, 'system');
H.ins('parties', { code: 'CL-BF', type: 'عميل مباشر', name: 'عميل رسم بوليصة', status: 'نشط', approval: 'معتمد', credit_limit: 100000, created_at: now });
H.ins('offers', { code: 'OF-BF', date: '2026-12-01', client: 'CL-BF', from_place: 'القاهرة', to_place: 'أسيوط', status: 'جديد', price: 10000, tons: 20, pay_terms: 'on_delivery', approval: 'معتمد', created_at: now });
const baseOp = { offer: 'OF-BF', status: 'تحت التشغيل', start_date: '2026-12-02', tons: 20, c_rate: 10000, calc: 'بالنقلة (مبلغ مقطوع)', c_cur: 'جنيه', approval: 'معتمد', need_waybill: 'نعم', paper_waybill_status: 'مطلوبة' };
H.ins('operations', Object.assign({ code: 'OP-BF-DEF' }, baseOp));
H.ins('operations', Object.assign({ code: 'OP-BF-OVR', paper_bol_fee_override: 400 }, baseOp));
H.ins('operations', Object.assign({ code: 'OP-BF-ZERO', paper_bol_fee_override: 0 }, baseOp));
H.ins('operations', Object.assign({ code: 'OP-BF-NOPAPER' }, Object.assign({}, baseOp, { need_waybill: 'لا' }), { paper_bol_fee_override: 400 }));
try { D.bump(); } catch (e) { }

const IN = require(path.join(__dirname, '..', 'invoices'));
const feeOf = (opCode) => {
  let e = null, inv = null;
  try { inv = IN.createFromOp({ opCode: opCode, dueDays: null, user: 'admin', notes: 'bol-fee-2649' }); } catch (err) { e = err; }
  if (e) return { error: e.message, status: e.status };
  const row = D.db.prepare('SELECT invoice_no, subtotal FROM invoices WHERE op_code=? ORDER BY id DESC LIMIT 1').get(opCode);
  if (!row) return { error: 'NO_INVOICE' };
  const lines = D.db.prepare('SELECT description, line_total FROM invoice_lines WHERE invoice_no=? ORDER BY line_no').all(row.invoice_no);
  const line = lines.find((l) => String(l.description || '').indexOf('رسم بوليصة') >= 0);
  return { fee: line ? Number(line.line_total) : 0, has: !!line, subtotal: Number(row.subtotal) };
};

console.log('== 2649: فاتورة كاملة — افتراضي ==');
let a = feeOf('OP-BF-DEF');
ok('2649 من غير تجاوز ⇒ سطر الرسم = الإعداد العام (٢٥٠)', a.fee === 250, JSON.stringify(a));

console.log('== 2649: فاتورة كاملة — تجاوز ==');
let b = feeOf('OP-BF-OVR');
ok('2649 تجاوز ٤٠٠ ⇒ سطر الرسم = ٤٠٠', b.fee === 400, JSON.stringify(b));
ok('2649 التجاوز بيدخل إجمالي الفاتورة', b.subtotal - a.subtotal === 150, JSON.stringify({ def: a.subtotal, ovr: b.subtotal }));

console.log('== 2649: فاتورة كاملة — صفر = الإعداد العام ==');
let c = feeOf('OP-BF-ZERO');
ok('2649 تجاوز صفر ⇒ سطر الرسم = الإعداد العام (٢٥٠) مش صفر', c.fee === 250, JSON.stringify(c));
ok('2649 تجاوز صفر ⇒ نفس إجمالي الافتراضي', c.subtotal === a.subtotal, JSON.stringify({ zero: c.subtotal, def: a.subtotal }));

console.log('== 2649: مفيش بوليصة ورقية ==');
let d = feeOf('OP-BF-NOPAPER');
ok('2649 نقلة من غير بوليصة ورقية ⇒ مفيش سطر رسم ولا مبلغ', d.has === false && d.fee === 0, JSON.stringify(d));

console.log('== 2649: العمود والمسار ==');
const SRV = require('node:fs').readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
ok('2649 مسار التشغيل موجود ومحمي بالمالك/المالية', /bol-fee/.test(SRV) && /تعديل رسم البوليصة للمالك أو المالية/.test(SRV));
ok('2649 المسار بيسجّل تدقيق بالقيمة القديمة والجديدة والسبب', /bol_fee_override', 'operations'/.test(SRV) && /before: before, after: after, reason:/.test(SRV));
ok('2649 تجاوز موجب من غير سبب مرفوض', /اكتب سبب تجاوز رسم البوليصة/.test(SRV));

console.log('\nالنتيجة: ' + (fails ? 'FAILED ' + fails : 'ALL PASS'));
process.exit(fails ? 1 : 0);
