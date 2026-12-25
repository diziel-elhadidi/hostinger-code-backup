'use strict';
// test/uj-plan-18.test.cjs — UJ-PLAN-18 «تنبيه مخاطر الخطة».
// الرحلة: التصاريح والحمولة والمواد متسجلة على الطلب مش على الخطة؛ والفحص بيحصل وقت الطلب،
// ولو الخطر بيظهر بعد التحميل يبقى فات الوقت. التيست بيقيس: المخاطر بتتحسب على الخطة وقت الطلب،
// بتظهر قبل التحميل، ومابتمنعش الطلب نفسه.
const { boot, ok, finish, PLAN } = require('./ujplan-harness.cjs');
const { p, db } = boot();

const a = p.create('CL01', PLAN, 'c');
ok(p.checkRisks('CL01', a.id, 'c').alerts.length === 0, 'خطة سليمة → مفيش مخاطر');

// تصريح منتهي على الخطة = خطر
const b = p.create('CL01', Object.assign({}, PLAN, { permit_req: 'مطلوب تصريح نقل', permit_exp: '2026-12-01' }), 'c');
const rb = p.checkRisks('CL01', b.id, 'c');
ok(rb.alerts.some((x) => x.kind === 'تصريح' && x.level === 'خطر'), 'تصريح منتهي → خطر على الخطة', JSON.stringify(rb.alerts.map((x) => x.kind)));
ok(rb.alerts.some((x) => /منتهي/.test(x.text || '')), 'نص التنبيه بيقول إن التصريح منتهي', JSON.stringify(rb.alerts.map((x) => x.text)));

// حمولة فوق سعة النوع = خطر «حمولة»
const c = p.create('CL01', Object.assign({}, PLAN, { tons: 90 }), 'c');
const rc = p.checkRisks('CL01', c.id, 'c');
ok(rc.alerts.some((x) => x.kind === 'حمولة'), 'حمولة أكبر من سعة النوع → خطر «حمولة»', JSON.stringify(rc.alerts.map((x) => x.kind)));

// الخطر ظاهر قبل التحميل: مفيش أي نقلة/عملية اتعملت لسه
ok(p.permitsOf('CL01', b.id).length === 0, 'الفحص بيحصل قبل الإسناد — مفيش وثائق عربية/سواق لسه');

// ومابيمنعش الطلب: الخطة عليها خطر وبرضه بتتحول لطلب
const r = p.order('CL01', b.id, {}, 'c');
ok(!!(r && r.offer), 'الخطر مابيمنعش إنشاء الطلب', r && r.offer);
const after = p.checkRisks('CL01', b.id, 'c');
ok(after.alerts.some((x) => x.kind === 'تصريح'), 'الخطر لسه ظاهر على الخطة بعد إنشاء الطلب', JSON.stringify(after.alerts.map((x) => x.kind)));

finish();
