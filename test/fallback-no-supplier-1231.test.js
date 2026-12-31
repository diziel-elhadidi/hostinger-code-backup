'use strict';
// ============================================================================
// test/fallback-no-supplier-1231.test.js — مسار احتياطي صريح: نقلة ملهاش سعر مورد مسجل
//   قرار محمد ٣١ ديسمبر ٢٠٢٦ (عبر main): «حوّله لمسار صريح بتحذير — بس متمنعش الحساب.
//   يتحسب زي ما هو، ويتكتب على النقلة والفاتورة إن ده مسار احتياطي، ويتسجل في تدقيق.
//   السكوت على مسار احتياطي هو اللي بيخلي رقم غلط يعدّي شهر.»
//
//   الفحص ده بيمشي على نقلة حقيقية من غير s_rate:
//     ١) الحساب ماوقفش والتقسيم طلع (نصيب المالك = ٨٠٪ من سعر العميل — المسار الاحتياطي)
//     ٢) تحذير FALLBACK_NO_SUPPLIER بيرجع من نفس الـAPI اللي الشاشة بتقراه، عربي وإنجليزي
//     ٣) الشاشة بترسمه (splitwarn-ui)
//     ٤) صف تدقيق split_no_supplier اتسجل مرة واحدة (مش كل فتحة)
//     ٥) الفاتورة شايلة الملاحظة (linesFor.notes + سجل الفاتورة)
//   التشغيل: node test/fallback-no-supplier-1231.test.js
// ============================================================================
const H = require('./_evharness').boot('fb1231' + Date.now());
const D = require('../db');
const K = require('../compute');
const TS = require('../tripsplit');
const IN = require('../invoices');
const W = require('../public/splitwarn-ui');
const r2 = (x) => Math.round((+x + Number.EPSILON) * 100) / 100;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };

const CODE = 'FB-NO-SUP-1';
// نقلة قديمة: عميل ٢٠٠٠ × ٣٠ طن = ٦٠٬٠٠٠ · مفيش سعر مورد (s_rate فاضي)
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,tons,c_cur,calc,qty_plan,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(CODE, 'تم التسليم', '2026-12-31', 2000, 30, 'جنيه', 'بالطن', 30, 0, 'لا', 'مقاول');
D.bump();
const op = K.computeAll().maps.ops.get(CODE);
ok(!!op, '١) النقلة اتحسبت من غير سعر مورد (الحساب ماوقفش)', CODE);
ok(!(Number(op.supplier_price) > 0), '١) فعلًا مفيش سعر مورد على النقلة', op.supplier_price);
ok(r2(op.client_price) === 60000, '١) سعر العميل ٦٠٬٠٠٠ زي ما هو', op.client_price);

// ٢) التحذير من نفس مسار الـAPI
const warns = TS.warningsOf(CODE);
const fb = warns.find((w) => w.code === 'FALLBACK_NO_SUPPLIER');
ok(!!fb, '٢) تحذير FALLBACK_NO_SUPPLIER بيرجع من warningsOf (نفس رد الـAPI)', warns.map((w) => w.code).join(','));
ok(!!fb && /سعر مورد/.test(fb.message) && /supplier price/i.test(fb.message_en || ''), '٢) التحذير عربي وإنجليزي ومكتوب فيه «سعر مورد»', fb && fb.message);
ok(!!fb && Number(fb.owner_take) > 0, '٢) التحذير شايل نصيب المالك الفعلي', fb && fb.owner_take);

// ٣) الشاشة بترسمه
const rows = W.render(warns);
const fbRow = rows.find((x) => x.code === 'FALLBACK_NO_SUPPLIER');
ok(!!fbRow && fbRow.icon === 'ⓘ' && /سعر مورد/.test(fbRow.text), '٣) شاشة التقسيم بترسم التحذير (splitwarn-ui)', fbRow && fbRow.text.slice(0, 60));
ok(!!fbRow && fbRow.blocking === false, '٣) التحذير مايمنعش — blocking=false', fbRow && fbRow.blocking);

// ٤) التدقيق — صف واحد، ومش بيتكرر
const cnt = () => (D.db.prepare("SELECT count(*) n FROM audit WHERE action='split_no_supplier' AND code=?").get(CODE) || {}).n;
const c1 = cnt();
TS.warningsOf(CODE); TS.warningsOf(CODE);
const c2 = cnt();
ok(c1 === 1, '٤) صف تدقيق split_no_supplier اتسجل', { before: c1 });
ok(c2 === c1, '٤) مش بيتكرر مع كل فتحة شاشة', { before: c1, after: c2 });
const aud = D.db.prepare("SELECT detail FROM audit WHERE action='split_no_supplier' AND code=? ORDER BY id DESC LIMIT 1").get(CODE);
ok(!!aud && /fallback_no_supplier/.test(String(aud.detail)), '٤) التفاصيل في التدقيق فيها نوع المسار', aud && aud.detail);

// ٥) الفاتورة
const inv = IN.linesFor(op);
ok(Array.isArray(inv.notes) && inv.notes.some((n) => /مسار احتياطي/.test(n) && /سعر مورد/.test(n)), '٥) الفاتورة شايلة ملاحظة المسار الاحتياطي', inv.notes);
ok(inv.subtotal > 0, '٥) والفاتورة اتحسبت عادي (مافيش منع)', inv.subtotal);

// ٦) نقلة **بسعر مورد** مالهاش التحذير — مفيش إزعاج كاذب
const OKCODE = 'FB-HAS-SUP-1';
D.db.prepare('INSERT OR REPLACE INTO operations(code,status,start_date,c_rate,s_rate,tons,c_cur,calc,qty_plan,ins_price,c_vat,c_class,is_test) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0)')
  .run(OKCODE, 'تم التسليم', '2026-12-31', 2050, 1650, 30, 'جنيه', 'بالطن', 30, 0, 'لا', 'مقاول');
D.bump();
K.computeAll();
const okWarns = TS.warningsOf(OKCODE);
ok(!okWarns.some((w) => w.code === 'FALLBACK_NO_SUPPLIER'), '٦) النقلة اللي فيها سعر مورد مالهاش التحذير', okWarns.map((w) => w.code).join(','));
const okInv = IN.linesFor(K.computeAll().maps.ops.get(OKCODE));
ok(!(okInv.notes || []).some((n) => /مسار احتياطي/.test(n)), '٦) وفاتورتها مفيهاش الملاحظة', okInv.notes);

console.log('\nFALLBACK-NO-SUPPLIER: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
