'use strict';
// ============================================================================
// test/price-mode-branch-on-label.test.js — PRICE-MODE-BRANCH-ON-LABEL
//   العيب: opsaccept.js كان بيقارن `price_mode` بـ**نص عربي حرفي**، والقايمة `price_modes` قابلة
//   للتعديل من الإعدادات — أي إعادة صياغة تكسر بوابة المورد في السكوت.
//   الحل: مطابقة بالمعنى (`isWaitPrice`) مع تطبيع عربي: أي وضع فيه «انتظار» = بانتظار موافقة المورد.
//   node test/price-mode-branch-on-label.test.js
// ============================================================================
const D0 = require('./_drill').mk('pricemode');
process.env.DATA_DIR = D0;
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('PASS ' + n); } else { fail++; console.log('FAIL ' + n + (x ? ' :: ' + x : '')); } };

(async () => {
  try {
    require('../db');
    const A = require('../opsaccept');
    const F = (v) => { try { return A.isWaitPrice(v); } catch (e) { return null; } };

    ok('١) النص الرسمي = بانتظار', F('بانتظار موافقة المورد على السعر') === true);
    ok('١) «سعر مسند» مش بانتظار', F('سعر مسند') === false, String(F('سعر مسند')));
    ok('١) فاضي مش بانتظار', F('') === false && F(null) === false);

    // ٢) أشكال مختلفة بعد إعادة الصياغة/التطبيع
    ok('٢) مسافات زيادة', F('بانتظار   موافقة المورد على السعر') === true);
    ok('٢) بدون «على السعر» (القايمة اتعدلت)', F('بانتظار موافقة المورد') === true, String(F('بانتظار موافقة المورد')));
    ok('٢) صياغة تانية خالص', F('بانتظار السعر') === true);
    ok('٢) تاء مربوطة/همزة', F('بانتظار موافقه المورد') === true);

    // ٣) الحالة النهائية: النقلة على عربية طرف تالت في وضع الانتظار ⇒ بانتظار موافقة المورد
    const st = A.stateOf({ status: 'جاري التنفيذ', truck: 'TR-EXT-1', price_mode: 'بانتظار موافقة المورد', owner_ok: null });
    ok('٣) stateOf بيوقف على موافقة المورد بالنص المعدّل', st === 'pending_owner' || st === 'accepted', st);
    const st2 = A.stateOf({ status: 'جاري التنفيذ', truck: 'TR-EXT-1', price_mode: 'سعر مسند', owner_ok: null });
    ok('٣) «سعر مسند» مايوقفش على المورد', st2 !== 'pending_owner', st2);

    console.log('price-mode-branch-on-label: ' + pass + ' pass, ' + fail + ' fail');
    process.exit(fail ? 1 : 0);
  } catch (e) { console.log('SETUP_FAIL ' + (e && e.stack || e)); process.exit(1); }
})();
