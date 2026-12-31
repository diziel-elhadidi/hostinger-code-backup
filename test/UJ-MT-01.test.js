'use strict';
// UJ-MT-01 «حالة الشاحنة» — المطلوب: حالة صيانة العربية بتتحسب من عدّاد الكيلومترات وسجل الصيانة،
// وبترجّع أقرب استحقاق لكل بند (زيت/فرامل/إطارات) — مش قيمة ثابتة.
const N = require('./_named')('UJ-MT-01');
const H = require('./_evharness').boot('mt01');
const MT = require('../truckmaint');
(() => {
  const truck = N.codeOf(H.D.insert('trucks', { head_plate: 'MT-01', type: 'تريلا', status: 'متاحة', approval: 'معتمد', head_exp: '2028-12-31', insurance_exp: '2028-12-31', is_test: 0 }, 'test'));
  const st = MT.status(truck);
  N.ok(!!st && typeof st === 'object', 'حالة الصيانة بترجع كائن للعربية', JSON.stringify(st).slice(0, 140));
  const hasItems = st && (Array.isArray(st.items) || Array.isArray(st.due) || st.next || st.odo != null);
  N.ok(!!hasItems, 'الحالة فيها بنود/استحقاقات أو عدّاد — مش كائن فاضي', JSON.stringify(st).slice(0, 160));
  const due = MT.dueList();
  N.ok(Array.isArray(due), 'قايمة المستحق من جدول الصيانة بترجع مصفوفة', Array.isArray(due) ? 'len=' + due.length : typeof due);
  N.done();
})();
