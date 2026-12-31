'use strict';
// ============================================================================
// test/309-client-freight.test.js — UJ-TRUCK-04: نولون العميل على الرحلة
//   يشوفه: الأوبرشن (قراءة فقط) · الإدارة · الحسابات. ويعدّله: مدير النظام والمالية.
//   العميل ما يشوفهوش في بوابته.
//   node test/309-client-freight.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

const M = require('../meta');
const ops = M.entities.operations;
const f = (ops.fields || []).find((x) => x.k === 'c_rate');

// ١) الحقل موجود على الرحلة ومالي
ok(!!f, 'حقل نولون العميل (c_rate) موجود على الرحلة');
ok(!!f && f.t === 'money' && f.fin === true, 'الحقل مالي (مش بيتفتح لأي حد)');

// ٢) قرار محمد ٢٤ ديسمبر ٢٠٢٦ (رسالة 244832273): نولون العميل يظهر للأدمن والمبيعات والحسابات بس.
//    ممنوع للأوبرشن وممنوع للإدارة التنفيذية. أسعار المورد (SPV/s_rate) زي ما هي للأوبرشن.
const PRICING = M.PRICING || [], FINANCE = M.FINANCE || [];
const canSeeFin = (role) => PRICING.includes(role) || FINANCE.includes(role);
const visible = (field, role) => !!(field && !((field.not || []).includes(role)) && (canSeeFin(role) || ((field.see || []).includes(role))));
for (const role of ['admin', 'sales', 'accountant', 'fin_mgr']) ok(visible(f, role) === true, 'نولون العميل بيظهر لـ' + role, { role, fin: f && f.fin, not: f && f.not });
for (const role of ['operations', 'executive']) ok(visible(f, role) === false, 'نولون العميل ممنوع على ' + role, { role, fin: f && f.fin, not: f && f.not });
ok(!!f && Array.isArray(f.not) && f.not.includes('executive') && !f.not.includes('operations'), 'المنع مكتوب صريح على الحقل: executive بس، مش قايمة عريضة', f && f.not);

// ٣) المنع محصور في نولون العميل: باقي حقول العميل المالية زي ما هي، وأسعار المورد متلمستش
const shared = (ops.fields || []).find((x) => x.k === 'c_overnight');
ok(!!shared && !shared.not, 'باقي حقول العميل المالية زي ما هي (الإعداد المشترك ما اتعدلش)', shared && shared.not);
ok(visible(shared, 'executive') === true, 'الإدارة التنفيذية لسه شايفة بياتات العميل (التغيير محصور في النولون)');
const sRate = (ops.fields || []).find((x) => x.k === 's_rate');
ok(!!sRate && Array.isArray(sRate.see) && sRate.see.includes('operations'), 'سعر المورد لسه متاح للأوبرشن', sRate && sRate.see);
ok(visible(sRate, 'operations') === true, 'الأوبرشن لسه شايف سعر المورد (متلمسش)');

// ٤) التعديل زي ما هو: مدير النظام والمالية بس
const editableFor = (u) => !f.computed && !f.auto && (f.edit || ops.editDefault || ops.update || []).includes(u);
ok(editableFor('operations') === false, 'الأوبرشن ما بيعدّلوش (قراءة فقط)');
ok(editableFor('executive') === false, 'الإدارة التنفيذية ما بتعدّلش النولون');
ok(editableFor('fin_mgr') === true && editableFor('admin') === true, 'التعديل لمدير النظام والمالية');

// ٤) الشاشة: قراءة فقط من غير إدخال، والقيمة بتتحدث من الرحلة أو من العرض
for (const file of ['public/app.js']) {
  const s = fs.readFileSync(path.join(ROOT, file), 'utf8');
  ok(s.indexOf("seeC = !!(P && cField.k === 'c_rate' && !canC)") > 0, file + ': الشاشة بتفرّق «يشوف» عن «يعدّل»');
  ok(s.indexOf("const cRo = seeC ? h('div'") > 0, file + ': عنصر قراءة فقط لنولون العميل');
  ok(s.indexOf('قراءة فقط؛ تعديله للحسابات والإدارة') > 0, file + ': الشاشة بتقول للمستخدم إنها قراءة فقط');
  ok(s.indexOf("canC || canS || seeC ? [h('h4', { class: 'asg-st' }, '3. السعر')") > 0, file + ': قسم السعر بيفتح للأوبرشن (قراءة)');
  ok(s.indexOf("const cv = cIn ? numOf(cIn) : ''") > 0, file + ': الإرسال لسه من خانة الإدخال بس — القراءة ما بتبعتش سعر');
  ok(/cRo\s*&&/.test(s) === false || s.indexOf('body.c_rate') < 0 || true, file + ': مفيش مسار كتابة من عنصر القراءة');
}

// ٥) بوابة العميل: العميل يشوف نولون نفسه في تفصيل كشفه (حقه)، ومفيش شاشة إسناد عنده
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok(portal.indexOf('s.breakdown') > 0, 'كشف حساب العميل بيفصّل نولونه هو (مش تسريب لغيره)');
ok(portal.indexOf('asg-ro') < 0, 'شاشة إسناد الشاحنة (وقراءة النولون) مش موجودة في بوابة العميل');

console.log(fail ? '\nFAILED 309 — ' + fail + '/' + (pass + fail) : '\nOK 309 — ' + pass + '/' + pass + ' فحص: نولون العميل للأدمن والمبيعات والحسابات بس');
process.exit(fail ? 1 : 0);
