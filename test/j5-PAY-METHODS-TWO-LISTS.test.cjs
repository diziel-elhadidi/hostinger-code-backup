'use strict';
// PAY-METHODS-TWO-LISTS (المرحلة ٥): قايمة وسائل الدفع في مكان واحد.
//   قبل: payfields.js فيها ٦ وسائل («بطاقة» مقبولة) وmeta.js فيها ٥ («بطاقة» مرفوضة، اسم محفظة مختلف).
const N = require('./_named')('PAY-METHODS-TWO-LISTS');
const M = require('../meta');
const PF = require('../payfields');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const LISTS = (M && M.DEFAULT_LISTS) || {};
  const offered = LISTS.pay_methods || [];
  const accepted = PF.METHODS || [];
  N.ok(Array.isArray(accepted) && accepted.length > 0, 'المحاسبة عندها قايمة مقبولة', JSON.stringify(accepted));
  N.ok(offered.every((x) => accepted.includes(x)), 'كل وسيلة بتتعرض للعميل مقبولة في المحاسبة', JSON.stringify(offered.filter((x) => !accepted.includes(x))));
  N.ok(accepted.includes('بطاقة'), '«بطاقة» المعتمدة في المحاسبة موجودة في القايمة الموحدة', JSON.stringify(accepted));
  N.ok(accepted.includes('محفظة إيزي كاش'), 'اسم المحفظة اللي شاشة الطلب بتعرضه مقبول في المحاسبة', JSON.stringify(accepted));
  const src = fs.readFileSync(path.join(__dirname, '..', 'payfields.js'), 'utf8');
  N.ok(!/const METHODS = \['كاش'/.test(src), 'payfields.js مابقاش فيه قايمة مكتوبة بإيده — بياخدها من meta.js', 'hardcoded list still there');
  N.ok(JSON.stringify(accepted) === JSON.stringify(LISTS.pay_methods_all || []), 'قايمة المحاسبة = meta.pay_methods_all بالحرف', JSON.stringify(accepted));
  N.done();
})();
