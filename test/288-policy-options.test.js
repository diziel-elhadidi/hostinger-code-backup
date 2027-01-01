'use strict';
// ============================================================================
// test/288-policy-options.test.js — UJ-ORDER-13: البوليصة بتتسلم بتلات طرق
//   ١) ورقية من العميل — ديزل توصّلها بعمولة  ٢) تسليم واتساب  ٣) توقيع إلكتروني مجاني
//   القيم القديمة بتتقري (توافق خلفي)، والعمولة من الإعدادات مش رقم ثابت في الكود.
//   node test/288-policy-options.test.js
// ============================================================================
const fs = require('node:fs'); const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { pass++; console.log('✓ ' + l); } };
const ROOT = path.join(__dirname, '..');

const PD = require('../poldeliv');

// ١) التلات اختيارات
ok(PD.VALUES.length === 3, 'تلات اختيارات بس', PD.VALUES);
ok(PD.VALUES[0] === 'ورقية من العميل — توصيلها بعمولة', 'الأول: ورقية من العميل بتوصيل بعمولة');
ok(PD.VALUES[1] === 'تسليم واتساب', 'التاني: تسليم واتساب');
ok(PD.VALUES[2] === 'توقيع إلكتروني مجاني', 'التالت: توقيع إلكتروني مجاني');
ok(PD.OPTIONS.every((o) => o.value === PD.canon(o.value)), 'كل اختيار بيتقري بقيمته زي ما هو');
ok(PD.OPTIONS.filter((o) => o.fee).length === 1 && PD.OPTIONS[0].fee === true, 'العمولة على الورقية بس');

// ٢) توافق خلفي: القيم القديمة اللي على طلبات سابقة
ok(PD.canon('أوراق ورقية') === PD.PAPER, 'الطلب القديم «أوراق ورقية» = ورقية من العميل', PD.canon('أوراق ورقية'));
ok(PD.canon('واتساب + توقيع إلكتروني') === PD.WHATSAPP, 'الطلب القديم «واتساب + توقيع إلكتروني» = تسليم واتساب');
ok(PD.canon('') === null && PD.canon('أي كلام') === null, 'الفاضي والقيم الغريبة مرفوضة');

// ٣) العمولة من الإعدادات، ومفيش رقم مالي ثابت في الموديول
ok(PD.fee(PD.PAPER, { unload_papers_courier_cost: 150 }) === 150, 'عمولة الورقية بتتقرا من الإعدادات (١٥٠)', PD.fee(PD.PAPER, { unload_papers_courier_cost: 150 }));
ok(PD.fee(PD.WHATSAPP, { unload_papers_courier_cost: 150 }) === 0, 'واتساب: مفيش عمولة');
ok(PD.fee(PD.ESIGN, { unload_papers_courier_cost: 150 }) === 0, 'التوقيع الإلكتروني: مجاني');
ok(PD.fee(PD.PAPER, {}) === 0, 'الإعداد فاضي → عمولة صفر (مش رقم مخترع)');
const src = fs.readFileSync(path.join(ROOT, 'poldeliv.js'), 'utf8');
ok(/unload_papers_courier_cost/.test(src) && !/fee\s*=\s*[1-9]/.test(src), 'العمولة بتتقرا من إعداد unload_papers_courier_cost (مفيش مبلغ ثابت في الكود)');

// ٤) الباتش اللي بيتكتب على الطلب
const ap = PD.apply(PD.PAPER, { unload_papers_courier_cost: 200 });
ok(ap && ap.unload_papers === PD.PAPER && ap.unload_papers_cost === 200, 'الطلب بيتسجل بالقيمة المعتمدة + العمولة', ap);
ok(PD.apply('أوراق ورقية', { unload_papers_courier_cost: 75 }).unload_papers === PD.PAPER, 'الطلب القديم بيتحوّل للقيمة الجديدة وقت الحفظ');
ok(PD.needsAddr(PD.PAPER) === true && PD.needsAddr(PD.WHATSAPP) === false, 'العنوان مطلوب للورقية بس');

// ٥) الحقل في meta (نفس المفتاح القديم — توافق خلفي) فيه تلات اختيارات
const M = require('../meta');
const f = (M.entities.offers.fields || []).find((x) => x.k === 'unload_papers');
ok(!!f && f.t === 'select', 'حقل البوليصة موجود على العرض كنختيار');
ok(!!f && Array.isArray(f.opts) && f.opts.length === 3 && f.opts.join('|') === PD.VALUES.join('|'), 'اختيارات meta هي نفسها تلات قيم poldeliv', f && f.opts);

// ٦) الشاشة (المكتب والتطبيق): تلات اختيارات + عنوان البند بقى «البوليصة»
for (const file of ['public/app.js']) {
  const s = fs.readFileSync(path.join(ROOT, file), 'utf8');
  ok(s.indexOf("const PAPERS_PAPER = 'ورقية من العميل — توصيلها بعمولة'") > 0, file + ': اختيار الورقية بعمولة موجود');
  ok(s.indexOf("PAPERS_WA = 'تسليم واتساب'") > 0 && s.indexOf("PAPERS_ESIGN = 'توقيع إلكتروني مجاني'") > 0, file + ': اختيار واتساب والتوقيع الإلكتروني');
  // 288-BEHAVIOUR (١ يناير ٢٠٢٧): كان بيدوّر على ليترال `sel([PAPERS_PAPER…` — وده بيتكسر بأي تغيير
  //   في الشكل (بقى `selTr`)، من غير ما يقيس حاجة. بقى بياخد **قيم الشاشة من الكود** ويقارنها
  //   بقايمة poldeliv المعتمدة: نفس التلاتة ونفس الترتيب.
  { const mm = s.match(/const (PAPERS_PAPER = '[^']+'), (PAPERS_WA = '[^']+'), (PAPERS_ESIGN = '[^']+');/);
    const shown = mm ? [mm[1], mm[2], mm[3]].map((x) => x.slice(x.indexOf("'") + 1, x.lastIndexOf("'"))) : [];
    ok(shown.length === 3 && shown.join('|') === PD.VALUES.join('|'), file + ': قايمة الشاشة = قيم poldeliv بالترتيب', shown);
    ok(/selTr\(\[PAPERS_PAPER, PAPERS_WA, PAPERS_ESIGN\]|sel\(\[PAPERS_PAPER, PAPERS_WA, PAPERS_ESIGN\]/.test(s), file + ': القايمة بترسم بيكر بالثلاثة'); }
  ok(s.indexOf('17. البوليصة') > 0, file + ': عنوان البند بقى «البوليصة» بدل «أوراق التفريغ»');
  ok(s.indexOf('البوليصة: إزاي تتسلم؟') > 0, file + ': السؤال على الشاشة «البوليصة: إزاي تتسلم؟»');
  ok(s.indexOf('أوراق التفريغ: ورق أم واتساب وتوقيع إلكتروني؟') < 0, file + ': السؤال القديم اتشال');
  ok(/PAPERS_ESIGN\) papersNote\.textContent = 'توقيع إلكتروني مجاني — مفيش ورق ومفيش عمولة\.'/.test(s), file + ': الشاشة بتقول إن التوقيع الإلكتروني مجاني');
  ok(/PAPERS_PAPER\) papersNote\.textContent = 'البوليصة ورقية من العميل: بنستلمها ونوصّلها لمكان التسليم، والعمولة تتحسب على العميل حسب الإعدادات/.test(s), file + ': الشاشة بتوضح العمولة على الورقية');
}

// ٧) بوابة العميل: بتقبل التلات قيم بمنطق poldeliv، وترفض الغريب
const portal = fs.readFileSync(path.join(ROOT, 'portal.js'), 'utf8');
ok(portal.indexOf("require('./poldeliv')") > 0, 'البوابة بتستخدم poldeliv');
ok(portal.indexOf('PD.canon(_up)') > 0 && portal.indexOf('PD.VALUES.join') > 0, 'البوابة بتحوّل القيمة وترفض الغريب');
ok(portal.indexOf("if (PD.needsPaper(ans))") > 0, 'البوابة بتفرّق الورقية عن الباقي');
ok(portal.indexOf("unload_papers: PD.VALUES[0]") > 0, 'البوابة بتخزّن القيمة المعتمدة للورقية');
ok(portal.indexOf("b.unload_papers = 'أوراق ورقية'") < 0, 'مفيش تحويل قديم متبقي في البوابة');

console.log(fail ? '\nFAILED 288 — ' + fail + '/' + (pass + fail) : '\nOK 288 — ' + pass + '/' + pass + ' فحص: البوليصة بتلات طرق + عمولة الورقية من الإعدادات');
process.exit(fail ? 1 : 0);
