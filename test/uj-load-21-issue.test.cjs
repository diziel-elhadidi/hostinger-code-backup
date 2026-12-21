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

console.log('— سطرين محمد المعتمدين في القالب المطبوع —');
const html = B.printHtml({ snapshot: JSON.stringify(SNAP), verify_code: b1.verify_code, bol_no: b1.bol_no, signatures: [] }, 'client', {});
ok(html.includes('ديزل: وسيط شحن مرخّص') && html.includes('وكيلًا بالعمولة للنقل') && html.includes('ولا يباشر النقل بنفسه'), 'سطر الصفة مطبوع: «ديزل وسيط شحن مرخّص … وكيلًا بالعمولة للنقل … ولا يباشر النقل بنفسه»');
ok(html.includes('Diziel: licensed freight broker'), 'السطر مطبوع بالانجليزي كمان (نفس الصفة)');
ok(html.includes('حدود المسؤولية:') && html.includes('لا يقل عن ثلث قيمة البضاعة') && html.includes('ولا يزيد على القيمة المعلنة في هذه البوليصة'), 'سطر سقف المسؤولية مطبوع: «لا يقل عن ثلث قيمة البضاعة … ولا يزيد على القيمة المعلنة»');
ok(html.includes('Limitation of liability:'), 'سقف المسؤولية مطبوع بالانجليزي كمان');
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
ok(/class="cap"[\s\S]{0,300}وسيط شحن مرخّص/.test(src) && /class="liab"[\s\S]{0,200}حدود المسؤولية/.test(src), 'السطرين في القالب نفسه (cap + liab) مش نص زيادة بره الطباعة');

console.log('\nUJ-LOAD-21: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
