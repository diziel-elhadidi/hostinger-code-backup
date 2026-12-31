'use strict';
// OVERLOAD-DECREE-907 — بند: «حساب الحمولة الزائدة مش متوافق مع قرار ٩٠٧/٢٠٢٦ — شرائح جديدة
// بدل ٣٥ ج/طن ثابت، ومنع كوبري فوق ٢٥٪، ونولون مكافئ للطن عند تغيير الحمولة».
// المطلوب: الحساب ماشي على شرائح القرار ومعلَّم استرشادي زي قرار محمد ٢٩ ديسمبر.
const N = require('./_named')('OVERLOAD-DECREE-907');
const H = require('./_evharness').boot('decree907');
const AL = require('../axleload');
(() => {
  const d = AL.decree();
  const br = d.brackets || [];
  N.ok(br.length === 3, 'الشرائح تلاتة (مش شريحة واحدة ٣٥ ج/طن)', JSON.stringify(br));
  N.ok(br[0] && br[0].egp_per_ton === 35 && br[1] && br[1].egp_per_ton === 50 && br[2] && br[2].egp_per_ton === 100, 'أسعار الشرائح ٣٥ / ٥٠ / ١٠٠', JSON.stringify(br.map((b) => b.egp_per_ton)));
  N.ok(Number(d.bridge_ban_pct) === 25, 'منع الكوبري فوق ٢٥٪', String(d.bridge_ban_pct));
  N.ok(d.ton_equivalent === true, 'النولون المكافئ للطن مفعّل', String(d.ton_equivalent));
  N.ok(d.advisory === true, 'الحساب استرشادي (مش بيحمّل مبلغ ملزم لوحده)', String(d.advisory));
  N.done();
})();
