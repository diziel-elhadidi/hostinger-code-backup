'use strict';
// ============================================================================
// test/fix-truck-two-taxonomies.test.js — TRUCK-TWO-TAXONOMIES (٣١ ديسمبر ٢٠٢٦)
//   العيب: weigh.js كان فيه قايمة أنواع مكتوبة بالإيد (تريلا/جرار/جامبو) جنب تصنيف الكود
//   (meta.js lists.truck_types + truck_type_specs) ⇒ تصنيفين بيتفرّقوا مع أي تعديل.
//   الفحص: الأسماء بتيجي من تصنيف الكود — غيّر التصنيف يتغيّر السلوك، ومفيش نوع بره التصنيف بياخد رقم.
//   node test/fix-truck-two-taxonomies.test.js
// ============================================================================
const B = require('./_barrier').boot('two-taxonomies');
const T = require('./_barrier').harness('TRUCK-TWO-TAXONOMIES');
const W = require('../weigh');
const M = require('../meta');

const S1 = { lists: { truck_types: ['جامبو', 'تريلا', 'جرار'] } };
const r1 = W.legalLimit({ truck_type: 'تريلا' }, S1, M);
T.ok(r1.empty_kg === 22000 && r1.empty_source === 'default', '١ · تريلا (في التصنيف) ⇒ وزن فارغ افتراضي ٢٢٬٠٠٠', { empty: r1.empty_kg, src: r1.empty_source });
const r1b = W.legalLimit({ truck_type: 'جرار' }, S1, M);
T.ok(r1b.empty_kg === 22000 && r1b.empty_source === 'default', '١ · جرار (في التصنيف) ⇒ ٢٢٬٠٠٠', { empty: r1b.empty_kg, src: r1b.empty_source });
const r1c = W.legalLimit({ truck_type: 'جامبو' }, S1, M);
T.ok(r1c.empty_kg === 3000, '١ · جامبو ⇒ ٣٬٠٠٠ (من مواصفات النوع)', { empty: r1c.empty_kg, src: r1c.empty_source });

// (٢) التصنيف هو المصدر: شيل «تريلا» من تصنيف الكود ⇒ مابقاش ياخد الرقم الافتراضي
const S2 = { lists: { truck_types: ['جامبو'] } };
const r2 = W.legalLimit({ truck_type: 'تريلا' }, S2, M);
T.ok(r2.empty_kg == null, '٢ · تريلا بره التصنيف ⇒ مفيش وزن افتراضي (كان هياخده من القايمة المكتوبة بالإيد)', { empty: r2.empty_kg, src: r2.empty_source });

// (٣) قيمة مش نوع (جسم) ⇒ مفيش رقم مخترع
const r3 = W.legalLimit({ truck_type: 'ستارة' }, S1, M);
T.ok(r3.empty_kg == null, '٣ · «ستارة» جسم مش نوع ⇒ مفيش وزن افتراضي', { empty: r3.empty_kg, src: r3.empty_source });

// (٤) نوع جديد في التصنيف ومفيش له رقم مسجّل ⇒ مفيش رقم مخترع
const S3 = { lists: { truck_types: ['قلاب'] } };
const r4 = W.legalLimit({ truck_type: 'قلاب' }, S3, M);
T.ok(r4.empty_kg == null, '٤ · نوع في التصنيف من غير رقم ⇒ null (مش رقم مخترع)', { empty: r4.empty_kg, src: r4.empty_source });

// (٥) التصنيف الرسمي في الكود هو اللي فيه التلات أنواع
const _canon = (() => { try { return M.DEFAULT_LISTS.truck_types; } catch (e) { return null; } })()
  || (() => { try { return M.DEFAULT_SETTINGS.lists.truck_types; } catch (e) { return null; } })();
T.ok(Array.isArray(_canon) && _canon.join('|') === 'جامبو|تريلا|جرار',
  '٥ · تصنيف الكود = جامبو · تريلا · جرار (TRUCK-TYPE-BODY-CONFUSED)', _canon);
T.done();
