'use strict';
/* UJ-LOAD-21 — إصدار البوليصة (زر «إصدار البوليصة» + قايمة تحقق).
   البند في تاب «بنود الكود» (كل البنود) — القسم: التحميل · الشاشة: زر الإصدار + قايمة تحقق.
   التيست بيثبت:
     · القايمة (gateConditions) بتطلع شروط الإصدار كلها بعنوانها ومسؤولها.
     · الإصدار مقفول ولازم يفضل مقفول طول ما فيه شرط ناقص (gateReasons مش فاضية).
     · لما الشروط تقفل، الإصدار بيمشي: صف بوليصة v1 + كود تحقق + حالة valid.
     · البوليصة الواحدة لكل نقلة: إصدار تاني على نفس النقلة = BOL_EXISTS مش صف تاني.
     · سطرين محمد وافق عليهم في القالب المطبوع موجودين بالحرف: صفة «ديزل وسيط مش ناقل»، وسقف المسؤولية.
       (التيست بيقفل عليهم — أي تعديل في نصهم بيفشل التيست، وده المقصود: مش يتغيروا.)
*/
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ujload21-');
const fs = require('node:fs'), path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('PASS ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' :: ' + JSON.stringify(x) : '')); } };

const B = require('../bol');
const D = require('../db');

const SNAP = {
  parties: { shipper: { name: 'شركة الدلتا', address: 'القاهرة', tax: '100-200-300', contact: 'مسؤول الشحن', phone: '01000000001' }, receiver: { name: 'مصنع الإسكندرية', due: '2026-12-22' }, broker: { name: 'ديزل', license: 'TR-11' }, operator: { name: 'ناقل معتمد', tax_no: '200-300-400', transport_license: 'OP-9' } },
  route: { from_place: 'القاهرة', to_place: 'الإسكندرية', distance_km: 220, load_times: {}, unload_times: {} },
  cargo: { type: 'حديد', count: '1', weight: '20 طن', declared_value: 500000 },
  truck: { plate: 'أ ب ج 1234', driver: { name: 'سواق تجريبي', license_no: 'LIC-778' } },
  money: { client_total: 25000, client_prevat: 21929.82, vat: 3070.18, vat_rate: 0.14 },
  delivery: {},
};

console.log('— قايمة التحقق قبل الإصدار —');
const conds = B.gateConditions(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base: { ok: false, why: 'الضريبة غير محسوبة' } });
const keys = conds.map((c) => c.key);
ok(keys.includes('lawyer_review') && keys.includes('broker_reg') && keys.includes('vat_base'), 'القايمة فيها شروط الإصدار الأساسية (المحامي · السجل التجاري · وعاء الضريبة)', keys);
ok(conds.every((c) => c.label && c.owner), 'كل شرط في القايمة ليه عنوان ومسؤول', conds.map((c) => c.owner));
ok(conds.some((c) => c.key === 'lawyer_review' && c.ok === false), 'شرط المحامي ظاهر «مش مقفول» طول ما النموذج مسودة');

console.log('— مقفول قبل، مفتوح بعد —');
const blocked = B.gateReasons(SNAP, { lawyer_draft: true, broker_reg_ready: false, vat_base: { ok: false } });
ok(blocked.length > 0, 'شروط ناقصة = أسباب قفل موجودة (الإصدار ما بيمشيش)', blocked.length);
const open = B.gateReasons(SNAP, { lawyer_draft: false, broker_reg_ready: true, vat_base: { ok: true } });
ok(open.length === 0, 'الشروط كلها مقفولة = مفيش سبب قفل (الإصدار بيمشي)', open);

console.log('— الإصدار نفسه —');
const b1 = B.issue({ opCode: 'OP-2026-9001', woCode: 'WO-9001', snapshot: SNAP, isTest: true }, 'qa21');
ok(!!b1 && b1.version === 1, 'البوليصة اتصدرت بإصدار v1', b1 && b1.version);
ok(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(String(b1.verify_code)), 'معاها كود تحقق مطبوع بالشكل الصحيح', b1.verify_code);
ok(b1.status === 'valid', 'حالتها valid (سارية)', b1.status);
let dupErr = null; try { B.issue({ opCode: 'OP-2026-9001', woCode: 'WO-9001', snapshot: SNAP, isTest: true }, 'qa21'); } catch (e) { dupErr = e.message; }
ok(dupErr === 'BOL_EXISTS', 'إصدار تاني على نفس النقلة بيترفض (BOL_EXISTS) مش بيعمل صف تاني', dupErr);
ok(D.db.prepare("SELECT COUNT(*) c FROM bols WHERE op_code='OP-2026-9001'").get().c === 1, 'في القاعدة بوليصة واحدة بس للنقلة');
// ٢٨ ديسمبر ٢٠٢٦ (LEGAL-TPL-BOL): إصدار شروط البوليصة بيتاخد من قالب المحرك، وكل بوليصة بتتسجل في سجل مطبوعات القالب.
{ const LT = require('../legaltpl');
  const _sn = b1.snapshot; const snapTv = (typeof _sn === 'string' ? JSON.parse(_sn || '{}') : (_sn || {})).terms_version || '';
  ok(snapTv === 'v' + LT.currentVersion('BOL-TERMS'), 'إصدار الشروط على البوليصة = إصدار قالب BOL-TERMS (مش إعداد بإيد)', snapTv + ' vs v' + LT.currentVersion('BOL-TERMS'));
  const pr = D.db.prepare("SELECT * FROM legal_tpl_prints WHERE code='BOL-TERMS' ORDER BY id DESC LIMIT 1").get();
  ok(!!pr && pr.ref === b1.bol_no && Number(pr.version) === LT.currentVersion('BOL-TERMS'), 'البوليصة اتسجلت في مطبوعات القالب بإصدارها ورقمها', JSON.stringify(pr)); }

console.log('— سطرين محمد المعتمدين في القالب المطبوع —');
const html = B.printHtml({ snapshot: JSON.stringify(SNAP), verify_code: b1.verify_code, bol_no: b1.bol_no, signatures: [] }, 'client', {});
// 2026-12-22 — قرار محمد 222136154: «نشيل مرخّص ونشيل وكيل بالعمولة ونقول وسيط… وماترجّعش مرخّص ولا المادة ٢٧٣»
// ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): الصفة بقت «وسيط في الشحن مرخص له من جهاز تنظيم النقل البري» —
// الرخصة هتتجدد قبل التوقيع، فكلمة «مرخص» مطلوبة. الممنوع بقى الصيغة القديمة (وسيط شحن بين الشاحن / وسيط نقل بري).
const CAP_AR = 'ديزل وسيط في الشحن مرخص له من جهاز تنظيم النقل البري';
const CAP_EN = 'Diziel is a licensed freight broker licensed by the Land Transport Regulatory Authority';
const capM = html.match(/<div class="cap">([\s\S]*?)<\/div>/);
const capBox = capM ? capM[1] : '';
ok(capBox.includes(CAP_AR) && capBox.includes('لا يجيز القانون الاتفاق على استبعاده'), 'صندوق الصفة = وسيط نقل بري + ما لا يجيزه القانون — 222136154');
// 2026-12-24 (أمر-٣٠٥ + تعليمات محمد): نص المسؤولية الموحّد بلا أي سقف — والصندوق لسه بيتطبع قبل مربعات التوقيع.
const lineM = html.match(/<div class="cap-line">([\s\S]*?)<\/div>/);
const capLine = lineM ? lineM[1] : '';
ok(!lineM, 'مفيش سطر سقف بارز فوق التوقيعات — أمر-٣٠٥ (نص المسؤولية بلا سقف)');
ok(!/وسيط شحن بين الشاحن|وسيط نقل بري|وكيل بالعمولة|٢٧٣/.test(capBox), 'الصيغة القديمة («وسيط شحن بين الشاحن» / «وسيط نقل بري») و«وكيل بالعمولة» والمادة ٢٧٣ مش في الصندوق — قرار ٢٨ ديسمبر ٢٠٢٦');
ok(capBox.includes(CAP_EN), 'الصفة بالإنجليزي بنفس المعنى — 222136154');
// ١) الصندوق لسه بيتطبع، وبترتيبه: قبل مربعات التوقيع
ok(html.indexOf('<div class="cap">') > 0, 'صندوق حدود المسؤولية لسه بيتطبع على البوليصة');
ok(html.indexOf('<div class="cap">') > 0 && html.indexOf('<div class="cap">') < html.indexOf('<div class="sigs">'), 'صندوق حدود المسؤولية بيتطبع قبل مربعات التوقيع');
// ٢) جوّه الصندوق: البند الموحّد — حق الرجوع على الناقل + ما لا يجيزه القانون، بلا أي سقف
ok(capBox.includes('تتنازل له ديزل عن حقوقها قبله بقدر ما يلزم'), 'البند الموحّد: حق العميل في الرجوع على الناقل وتنازل ديزل عن حقوقها');
ok(capBox.includes('ولا يسري أي حد للمسؤولية على ما لا يجيز القانون الاتفاق على استبعاده'), 'البند الموحّد: لا حد للمسؤولية فيما لا يجيزه القانون');
ok(capBox.includes('No limitation of liability applies to anything the law does not permit to be excluded'), 'البند الموحّد بالإنجليزي: نفس المعنى بلا سقف');
// ٣) مفيش سقف ولا «brokerage commission» في أي مكان على الورقة
ok(html.indexOf('<div class="cap-line">') < 0, 'مفيش cap-line في الورقة خالص — أمر-٣٠٥');
ok(!/brokerage commission/i.test(html), 'مفيش «brokerage commission» في أي مكان على البوليصة — أمر-٣٠٥');
ok(!/لا تتجاوز عمولة الوساطة|سقف المسؤولية|سقف عمولة/i.test(html), 'مفيش أي جملة سقف للمسؤولية على الورقة كلها — أمر-٣٠٥');
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
// صندوق liab اتشال من البوليصة في 63f7c303 (باتش bol-decisions-no-liab-on-main 0e986c2d) — الحارس على cap بس
ok(/class="cap"[\s\S]{0,900}وسيط في الشحن مرخص له/.test(src) && !/class="liab"/.test(src), 'صندوق الصفة في bol.js اسمه cap وبيمسك النص الجديد، وصندوق liab مش موجود');

console.log('\nUJ-LOAD-21: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
