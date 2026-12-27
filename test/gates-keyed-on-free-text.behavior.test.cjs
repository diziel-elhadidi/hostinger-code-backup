'use strict';
// ============================================================================
// GATES-KEYED-ON-FREE-TEXT — البوابات بتقارن معنى الحالة مش تهجئتها
//   العيب: البوابات كانت بتقارن النص بالحرف ('منتهي' · 'عام' · 'ملغاة')، فأي كتابة
//   تانية لنفس المعنى ('منتهية' · 'expired' · 'General') بتعدّي البوابة — عربية
//   ترخيصها منتهي بتتسند، ومورد مش شركة نقل بيتحسب شركة نقل.
//   القياس سلوكي: نتيجة البوابة نفسها على نفس البيانات بتهجئات مختلفة.
//   الإصلاح: 73bf51e0 · الأب: 73bf51e0^
//   node test/gates-keyed-on-free-text.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('gateskeys-');
const LG = require('../licgate');
let pass = 0, fail = 0;
const CODE = 'GATES-KEYED-ON-FREE-TEXT';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 220) : '')); } };
const comp = (truckStatus, supplierClass) => ({
  maps: {
    trk: new Map([['TR-G1', { code: 'TR-G1', license_status: truckStatus, supplier: 'SP-G1' }]]),
    par: new Map([['SP-G1', { code: 'SP-G1', supplier_class: supplierClass, status: 'نشط' }]]),
  },
});
try {
  // ١) ترخيص «منتهية» — نفس معنى «منتهي»
  let r = LG.gate({ code: 'TR-G1' }, comp('منتهية', 'عام'));
  ok('ترخيص «منتهية» بيتمسك كمنتهي', !!(r && r.why && r.why.some((w) => /منتهي/.test(w))), r && r.why);
  ok('والبوابة بترفض الإسناد', !!(r && r.ok === false), r && r.ok);
  // ٢) ترخيص «expired» — إنجليزي
  r = LG.gate({ code: 'TR-G1' }, comp('expired', 'عام'));
  ok('ترخيص «expired» بيتمسك كمنتهي', !!(r && r.why && r.why.some((w) => /منتهي/.test(w))), r && r.why);
  // ٣) مورد مش شركة نقل بكتابة مختلفة («General») — مفيش فحص ترخيص عليه
  r = LG.gate({ code: 'TR-G1' }, comp('ساري', 'General'));
  ok('مورد «General» بيتعامل كغير شركة نقل', !!(r && r.ok === true), r && r.why);
  // ٤) الحالة الطبيعية لسه شغالة
  r = LG.gate({ code: 'TR-G1' }, comp('ساري', 'عام'));
  ok('ترخيص ساري وشركة نقل = البوابة مفتوحة', !!(r && r.ok === true), r && r.why);
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
