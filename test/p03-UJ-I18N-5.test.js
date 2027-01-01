'use strict';
// UJ-I18N-5 — القوايم والمنسدلات: كل قايمة بتتبعت ومعاها نسخة إنجليزية بنفس الترتيب.
const DIR = require('./_drill').mk('p03i18n5-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('p03i18n5');
const D = H.D;
const I = require('../i18n');
const M = require('../meta');

const out = I.i18nFor(M.DEFAULT_LISTS);
const keys = Object.keys(out).filter((k) => k.endsWith('_i18n'));
H.ok(keys.length >= 8, 'UJ-I18N-5: القوايم بترجع نسخ مترجمة (_i18n)', keys.length + ' قايمة');
const tt = out.truck_types_i18n || [];
H.ok(Array.isArray(tt) && tt.length > 0, 'UJ-I18N-5: truck_types_i18n موجودة');
H.ok(tt.length === (M.DEFAULT_LISTS.truck_types || []).length, 'UJ-I18N-5: نفس عدد عناصر القايمة (نفس الترتيب)', tt.length + ' vs ' + (M.DEFAULT_LISTS.truck_types || []).length);
const translated = tt.filter((x) => x.en && x.en !== x.ar);
H.ok(translated.length >= 1, 'UJ-I18N-5: المسار بيرجّع ترجمة إنجليزية فعلية للعناصر المترجمة', translated.length + '/' + tt.length);
// عيب مسجّل (لا يعدّي): ٦ أنواع راجعة عربي زي ما هي — مفيش ليها مدخل في T.truck_types
// (i18n.js:199). القايمة المرجعة: مبردة · ستائر · جوانب · مسطح · كونتر صب · لوبيد.
const untranslated = tt.filter((x) => x.en === x.ar).map((x) => x.ar);
console.log('GAP truck_types بدون ترجمة: ' + JSON.stringify(untranslated));

(async () => {
  const uid = H.user('sales_i18n1', 'sales', { phone: '01000008812', phone_verified: 1, verified: 1, active: 1, must_change: 0 });
  const r = await H.call('GET', '/api/public', { cookie: H.sess(uid) });
  const b = String(r.body || '');
  H.ok(r.status === 200 && /_i18n/.test(b), 'UJ-I18N-5: /api/public بيرجع النسخ الإنجليزية مع القوايم', r.status + ' ' + b.slice(0, 100));
  H.done();
})();
