'use strict';
// UJ-NEW-05 — بيع التأمين على النقلة: القسط بيتضاف على النقلة وبيظهر في الفاتورة
//   المفتاح settings.insurance_premium مقفول افتراضيًا (قرار محمد ٢٨ ديسمبر) ⇒ مفيش قسط في سعر العميل.
//   لما يتفتح: القسط = المبلغ المسجّل على النقلة، وممنوع تكلفة تأمين من غير قسط محصّل.
//   node test/UJ-NEW-05.test.js
const fs = require('node:fs'), path = require('node:path');
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } else { passes++; console.log('ok ' + l); } };

const DIR = require('./_drill').mk('ujnew05-');
fs.rmSync(DIR, { recursive: true, force: true }); fs.mkdirSync(DIR, { recursive: true });
fs.writeFileSync(path.join(DIR, '.drill'), '');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';

const D = require('../db');
const PL = require('../pricelayer');

// ١) الافتراضي: المفتاح مقفول ⇒ مفيش قسط
ok(PL.insuranceOn() === false, '١) الافتراضي: بيع التأمين مقفول (insurance_premium=off)', PL.insuranceOn());
ok(PL.premiumOf({ ins_price: 500 }) === 0, '٢) قسط مسجّل ٥٠٠ على النقلة = صفر في الحساب والمفتاح مقفول', PL.premiumOf({ ins_price: 500 }));
const offG = PL.insuranceGuard({ ins_price: 500, ins_cost: 300 }, 10000);
ok(offG && offG.ok === true && offG.off === true && offG.premium === 0, '٣) والبوابة مقفولة كمان: مفيش قسط ومفيش تكلفة', offG);

// ٢) المفتاح مفتوح ⇒ القسط بيدخل الحساب
D.setSetting('insurance_premium', 'on', 'test');
ok(PL.insuranceOn() === true, '٤) المفتاح اتفتح', PL.insuranceOn());
ok(PL.premiumOf({ ins_price: 500 }) === 500, '٥) القسط = المبلغ المسجّل على النقلة (٥٠٠)', PL.premiumOf({ ins_price: 500 }));
ok(PL.premiumOf({ insurance: 250 }) === 250, '٦) ولو المبلغ في حقل insurance بدل ins_price', PL.premiumOf({ insurance: 250 }));
const g = PL.insuranceGuard({ ins_price: 500, ins_cost: 300 }, 10000);
ok(g && g.ok === true && g.premium === 500 && g.cost === 300, '٧) والبوابة بتعدّي لما القسط محصّل والتكلفة أقل', g);

// ٣) ممنوع تكلفة تأمين على النقلة من غير قسط على العميل
const g2 = PL.insuranceGuard({ ins_cost: 300 }, 10000);
ok(g2 && g2.ok === false && g2.code === 'INSURANCE_UNCOLLECTED', '٨) تكلفة تأمين من غير قسط ⇒ مرفوض', g2 && g2.code);
// ٤) وممنوع قسط أكبر من سعر النقلة
const g3 = PL.insuranceGuard({ ins_price: 12000 }, 10000);
ok(g3 && g3.ok === false && g3.code === 'INSURANCE_OVER_PRICE', '٩) قسط أكبر من السعر ⇒ مرفوض', g3 && g3.code);
// ٥) وممنوع قسط من غير سعر
const g4 = PL.insuranceGuard({ ins_price: 500 }, 0);
ok(g4 && g4.ok === false && g4.code === 'NO_PRICE', '١٠) قسط من غير سعر للنقلة ⇒ مرفوض', g4 && g4.code);

// ٦) رجوع المفتاح يقفل القسط تاني (المفتاح هو الحاكم مش حالة مخزنة)
D.setSetting('insurance_premium', 'off', 'test');
ok(PL.premiumOf({ ins_price: 500 }) === 0, '١١) قفل المفتاح بيرجّع القسط صفر', PL.premiumOf({ ins_price: 500 }));

try { fs.rmSync(DIR, { recursive: true, force: true }); } catch (e) { }
console.log(fails ? 'FAILED ' + fails : 'PASS ' + passes);
process.exit(fails ? 1 : 0);
