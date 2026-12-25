'use strict';
// UI-135: البنود القياسية مقفولة على العميل (مابتتشالش)، وبندي المسؤولية المتعارضين اتوحدوا في بند واحد بلا سقف.
const fs = require('fs'), path = require('path');
let ok = 0, bad = 0;
const t = (c, l) => { if (c) { ok++; console.log('  ✓ ' + l); } else { bad++; console.log('  ✗ ' + l); } };
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const portal = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');

console.log('UI-135 — بنود العقد مقفولة وبند مسؤولية واحد');

// استخراج نص بند من مصفوفة CTR_TERMS
function clause(id) {
  const i = app.indexOf("['" + id + "', '");
  if (i < 0) return null;
  const j = app.indexOf("'],", i);
  return app.slice(i, j + 1);
}
const liab = clause('liab'), liability = clause('liability');
t(!!liab && !!liability, 'البندان الاتنين لسه موجودين في الخريطة (عقود قديمة ماتكسرش)');
const textOf = (row) => { const p = row.split("', '"); return p.slice(2).join("', '").replace(/', ?'?legacy'?\]?$/, '').replace(/'\]?$/, ''); };
t(textOf(liab) === textOf(liability), 'نص البندين بقى واحد — مفيش بندين مسؤولية متعارضين');
t(/'legacy'/.test(liab), 'البند القديم معلَّم legacy فمش بيتطبع في عقود جديدة');
t(!/مقصورة على|سقف|محدودة/.test(textOf(liability)), 'نص المسؤولية مافيهوش سقف ولا «مقصورة على» ولا «محدودة»');
t(/وفقًا للقانون/.test(textOf(liability)), 'نص المسؤولية بيحيل تقدير المسؤولية للقانون');
t(/CTR_TERMS\.filter\(\(x\) => x\[3\] !== 'legacy'\)/.test(app), 'شاشة العقد بتبني القائمة من غير البند الملغى');
t(/disabled: true, 'data-locked': 'standard'/.test(app), 'كل بند قياسي معلَّم مقفول في الشاشة');
t(/مابتتشالش ولا تتعدل من هنا/.test(app), 'الشاشة بتقول للعميل إن البنود مابتتشالش');
t(/b\.terms = CTR_TERMS\.filter\(\(x\) => x\[3\] !== 'legacy'\)/.test(app), 'الطلب بيبعت البنود القياسية كلها');
t(/const CTR_STD = \[/.test(portal) && /const termsJson = JSON\.stringify\(CTR_STD\);/.test(portal), 'السيرفر بيرفض أي قائمة ناقصة ويحفظ البنود القياسية كلها (مش العميل اللي يحددها)');
t(!/Array\.isArray\(b\.terms\) \? b\.terms/.test(portal), 'السيرفر مابقاش ياخد قائمة البنود من العميل');
t(/terms_text/.test(portal), 'البنود الإضافية من العميل لسه بتتحفظ (مفيش ميزة اتشالت)');

console.log('\n' + ok + ' ✓ / ' + bad + ' ✗');
process.exit(bad ? 1 : 0);
