'use strict';
// ============================================================================
// UJ-PLAN-3 — حقول الخطة من قوائم منسدلة (دليل على السيرفر الحقيقي)
//   الشيت: «خطة الإقفال النهائية» — الدور: عميل — الحالة: مفتوح.
//
//   بيثبت على راوت البوابة (/api/portal/plans):
//     ١) رد البوابة للعميل فيه القوايم المنسدلة: التكرار، أنواع العربيات، التصاريح، المواد الممنوعة.
//     ٢) القوايم من إعدادات السيرفر مش مكتوبة في الكود (بتتغيّر بتغيّر الإعداد).
//     ٣) قيمة برّه القايمة بتترفض، والخطة المتكررة من غير تاريخ أول موعد بتترفض.
//
// التشغيل: node test/uj-plan-3-dropdown-fields.test.js
// ============================================================================
const { N, H, api, create, show, PLAN } = require('./_planapi')('UJ-PLAN-3');

(async () => {
  const l = await api('GET', '');
  const lists = (l.json || {}).lists || {};
  N.ok(l.status === 200, 'قايمة الخطط بترد ٢٠٠', show(l));
  N.ok(Array.isArray(lists.frequency) && lists.frequency.length >= 4, 'قايمة التكرار واصلة للعميل', JSON.stringify(lists.frequency || null));
  N.ok(Array.isArray(lists.truck_types) && lists.truck_types.length > 0, 'أنواع العربيات واصلة من الإعدادات', JSON.stringify((lists.truck_types || []).slice(0, 3)));
  N.ok(Array.isArray(lists.permit_options) && lists.permit_options.includes('لا تصاريح'), 'قايمة التصاريح واصلة', JSON.stringify(lists.permit_options || null));
  N.ok(Array.isArray(lists.banned_materials) && lists.banned_materials.length >= 5, 'قايمة المواد الممنوعة واصلة', String((lists.banned_materials || []).length));

  // القوايم بتتغيّر مع إعدادات السيرفر (مش ثابتة في الكود)
  const S = H.D.getSettings();
  const before = (lists.truck_types || []).slice();
  const newType = 'تريلا تجربة قوائم';
  H.D.db.prepare("INSERT INTO settings(k,v) VALUES('lists',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v")
    .run(JSON.stringify(Object.assign({}, S.lists || {}, { truck_types: before.concat([newType]) })));
  try { H.D.bump && H.D.bump(); } catch (e) { /* الكاش */ }
  const l2 = await api('GET', '');
  const lists2 = (l2.json || {}).lists || {};
  N.ok((lists2.truck_types || []).includes(newType), 'القايمة بتتبع إعدادات السيرفر (نوع جديد ظهر)', JSON.stringify((lists2.truck_types || []).slice(-2)));

  // قيمة برّه القايمة ⇒ مرفوضة
  const badFreq = await api('POST', '', Object.assign({}, PLAN, { frequency: 'كل يومين' }));
  N.ok(badFreq.status === 400, 'تكرار مش في القايمة ⇒ ٤٠٠', badFreq.status + ' ' + badFreq.body.slice(0, 140));
  // خطة متكررة من غير تاريخ أول موعد ⇒ مرفوضة
  const noDate = await api('POST', '', Object.assign({}, PLAN, { frequency: 'كل أسبوع' }));
  N.ok(noDate.status === 400, 'خطة متكررة من غير تاريخ أول موعد ⇒ ٤٠٠', noDate.status + ' ' + noDate.body.slice(0, 140));
  // وبالموعد ⇒ مقبولة
  const withDate = await create({ frequency: 'كل أسبوع', next_date: '2026-12-31' });
  N.ok(String(withDate.next_date || '') === '2026-12-31', 'وبتاريخ أول موعد ⇒ الخطة بتتحفظ بالموعد', JSON.stringify(withDate.next_date));

  N.done();
})().catch((e) => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });
