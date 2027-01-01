'use strict';
// test/todo-signup-options-client-classes.test.js — ٢٨ ديسمبر ٢٠٢٦ · todo-01MAQPK2H9C3FAZWJY655NFKAW
// البند: «تسجيل العميل: سؤال فرد/شركة» — التطبيق بياخد القوايم من رد `signup/options`، فلو الرد
// مافيهوش `client_classes` نوع العميل يفضل ثابت. الإصلاح نزل في `0e04a245` (دفعة ١) — الفحص ده بيتحقق منه.
// القرار: PARTY-CLIENT-CLASS (٢٥ ديسمبر) + دفعة ١ (٢٨ ديسمبر). سلوكي: بننادي مسار الخيارات نفسه.
const { boot, harness } = require('./_ujops');
boot('signup-options');
const H = harness();
const OB = require('../onboard');

let last = null;
const send = (res, status, body) => { last = { status, body }; return true; };

(async () => {
  last = null;
  await OB.publicRoute({ req: { headers: {}, url: '/api/signup/options', method: 'GET' }, res: {}, p: ['signup', 'options'], method: 'GET', send, readBody: async () => ({}), bad: (m) => Object.assign(new Error(m), { status: 400 }), HttpErr: function (s, m) { const e = new Error(m); e.status = s; return e; }, ip: '10.9.9.9' });
  const b = (last && last.body) || {};
  H.ok('مسار signup/options بيرد ٢٠٠', last && last.status === 200, JSON.stringify(last && last.status));
  H.ok('الرد فيه client_classes (كان ناقص)', Array.isArray(b.client_classes) && b.client_classes.length >= 2, JSON.stringify(b.client_classes));
  const keys = (b.client_classes || []).map((x) => String((x && x.key) || x));
  H.ok('فيه فرد وشركة بالظبط', keys.includes('فرد') && keys.includes('شركة'), JSON.stringify(keys));
  H.ok('كل نوع معاه نسخته الإنجليزية للتطبيق', (b.client_classes || []).every((x) => x && x.ar && x.en), JSON.stringify(b.client_classes));
  // القوايم التانية اللي التطبيق بيعتمد عليها لسه موجودة (مفيش كسر)
  H.ok('باقي القوايم زي ما هي (kinds · supplier_classes · tracks)', Array.isArray(b.kinds) && Array.isArray(b.supplier_classes) && Array.isArray(b.tracks), JSON.stringify(Object.keys(b)));
  H.done();
})();
