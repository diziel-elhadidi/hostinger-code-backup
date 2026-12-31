// ITEM: APP-CLIENT-SIGNUP-CLIENT-CLASS
'use strict';
// APP-CLIENT-SIGNUP-CLIENT-CLASS (سلوك): GET /api/signup/options لازم يرجّع client_classes
// بنفس شكل supplier_classes (key عربي + ar + en) — التطبيق بياخد كل القوايم من الرد ده.
const N = require('./_named')('SIGNUP-OPTIONS-CLIENT-CLASSES');
const H = require('./_evharness').boot('opts-client-classes');
(async () => {
  const r = await H.call('GET', '/api/signup/options', {});
  const j = r.json || {};
  N.ok(r.status === 200, 'الرد ٢٠٠', r.status);
  const cc = j.client_classes || [];
  N.ok(Array.isArray(cc) && cc.length === 2, 'client_classes فيها قيمتين (فرد/شركة)', JSON.stringify(cc));
  N.ok(cc.every((x) => x && x.key && x.ar && x.en), 'كل قيمة فيها key وar وen', JSON.stringify(cc));
  const co = cc.find((x) => x.key === 'شركة');
  N.ok(!!co && co.en === 'Company', '«شركة» اسمها الإنجليزي Company', JSON.stringify(co));
  const ind = cc.find((x) => x.key === 'فرد');
  N.ok(!!ind && ind.en === 'Individual', '«فرد» اسمها الإنجليزي Individual', JSON.stringify(ind));
  N.ok(Array.isArray(j.supplier_classes) && j.supplier_classes.length === 3, 'supplier_classes زي ما هي (٣)', JSON.stringify(j.supplier_classes));
  N.done();
})();
