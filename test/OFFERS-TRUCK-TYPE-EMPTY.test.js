'use strict';
// OFFERS-TRUCK-TYPE-EMPTY — نوع العربية الفاضي «حالة» مش خطأ: التسعير يمشي بتحذير وطلب التحديد (قرار محمد ١ يناير ٢٠٢٧)
//   node test/OFFERS-TRUCK-TYPE-EMPTY.test.js
const path = require('node:path');
const ROOT = path.join(__dirname, '..');
const H = require('./_evharness').boot('ttempty');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x === undefined ? '' : ' — ' + JSON.stringify(x))); } };
const PR = require(path.join(ROOT, 'pricing.js'));
const cfg = PR.get ? PR.get() : PR.defaults();
const base = { from: 'القاهرة', to: 'أسيوط', tons: 20, km: 400 };
let r1 = null, e1 = null;
try { r1 = PR.quote(cfg, Object.assign({}, base, { truck_type: '' })); } catch (e) { e1 = e; }
ok(!e1, '١) نوع فاضي مابيرفضش التسعير', e1 && e1.message);
ok(r1 && r1.price > 0, '٢) والسعر بيتحسب', r1 && r1.price);
ok(r1 && r1.need_truck_type === true, '٣) النتيجة بتطلب تحديد النوع', r1 && r1.need_truck_type);
ok(r1 && /نوع العربية مش محدد/.test(String(r1.warning || '')), '٤) وفيها تحذير مكتوب', r1 && r1.warning);
let e2 = null;
try { PR.quote(cfg, Object.assign({}, base, { truck_type: 'نوع مش موجود خالص ١٢٣' })); } catch (e) { e2 = e; }
ok(!!e2, '٥) النوع المكتوب وغير المسعّر لسه بيترفض', e2 && String(e2.message).slice(0, 50));
const r3 = (() => { try { return PR.quote(cfg, Object.assign({}, base, { truck_type: 'تريلا' })); } catch (e) { return null; } })();
ok(r3 && !r3.need_truck_type, '٦) النوع المسعّر مابيطلبش تحديد', r3 && r3.need_truck_type);
console.log('RESULT OFFERS-TRUCK-TYPE-EMPTY pass=' + pass + ' fail=' + fail);
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
