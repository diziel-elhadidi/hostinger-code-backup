'use strict';
// ============================================================================
// CONTRACT-NO-CAP-WORD — منع جملة سقف المسؤولية من نصوص العقود/البوليصة
//   node test/contract-no-cap-word.test.js
//
// البند: نص العقد ما يحملش نقطة «سقف مسؤولية ديزل عند عمولة الوساطة». التيست
// بينادي termsfilter الحقيقي (isBrokerCapPoint · stripBrokerCap) ويتأكد إن النقطة
// بتتشال والباقي بيتعاد ترقيمه، وإن النص اللي مالوش علاقة مايتغيّرش.
// ============================================================================
const TF = require('../termsfilter');

let pass = 0, fail = 0;
const t = (label, fn) => { try { fn(); console.log('✓ ' + label); pass++; } catch (e) { console.log('✗ ' + label + ' — ' + e.message); fail++; } };
const ok = (c, m) => { if (!c) throw new Error(m || 'شرط مش متحقق'); };

t('جملة السقف بتتعرف من مضمونها (عمولة الوساطة + مسؤولية + ديزل)', () => {
  ok(TF.isBrokerCapPoint('سقف مسؤولية ديزل عند عمولة الوساطة ٥٠٠ ألف جنيه') === true, 'الجملة ماتعرفتش');
  ok(TF.isBrokerCapPoint('الجهة المشغّلة مسؤولة عن البضاعة حتى التسليم') === false, 'جملة عادية اتحسبت سقف');
  ok(TF.isBrokerCapPoint('عمولة الوساطة ٥٪ من النولون') === false, 'جملة العمولة لوحدها اتحسبت سقف');
});

t('النقطة بتتشال من النص والباقي بيتعاد ترقيمه', () => {
  const src = [
    'المسؤولية عن البضاعة',
    '١. الجهة المشغّلة مسؤولة عن البضاعة حتى التسليم.',
    '٢. سقف مسؤولية ديزل عند عمولة الوساطة ٥٠٠ ألف جنيه.',
    '٣. التأمين على البضاعة مسؤولية الشاحن.',
  ].join('\n');
  const r = TF.stripBrokerCap(src);
  ok(r.dropped === 1, 'عدد النقط المشالة ' + r.dropped);
  ok(!/سقف مسؤولية/.test(r.text), 'جملة السقف لسه في النص');
  ok(/١\. الجهة المشغّلة/.test(r.text), 'النقطة الأولى اتلغت');
  ok(/٢\. التأمين/.test(r.text), 'الترقيم ماتعادش: ' + JSON.stringify(r.text));
});

t('العنوان المكرر بيتطبع مرة واحدة', () => {
  const src = ['المسؤولية عن البضاعة', '١. نص أول.', 'المسؤولية عن البضاعة', '٢. نص تاني.'].join('\n');
  const r = TF.stripBrokerCap(src);
  const n = (r.text.match(/المسؤولية عن البضاعة/g) || []).length;
  ok(n === 1, 'العنوان اتكرر ' + n + ' مرة');
});

t('نص مالوش سقف مايتغيّرش', () => {
  const src = ['١. الجهة المشغّلة مسؤولة عن البضاعة.', '٢. التأمين على الشاحن.'].join('\n');
  const r = TF.stripBrokerCap(src, null);
  ok(r.dropped === 0, 'اتشال حاجة من نص سليم: ' + r.dropped);
  ok(r.text === src, 'النص السليم اتغيّر');
});

t('نص فاضي مايرميش', () => {
  const r = TF.stripBrokerCap('');
  ok(r.text === '' && r.dropped === 0, 'النص الفاضي اتكسر');
  const r2 = TF.stripBrokerCap(null);
  ok(r2.text === '' && r2.dropped === 0, 'null اتكسر');
});

t('الأرقام العربية بتتكتب صح في الترقيم', () => {
  ok(TF.arNum(3) === '٣', 'arNum غلط: ' + TF.arNum(3));
  ok(TF.arNum(12) === '١٢', 'arNum للأرقام المركبة غلط: ' + TF.arNum(12));
});

console.log('\nCOUNTER ok=' + pass + ' bad=' + fail);
console.log(fail ? fail + ' فشل · ' + pass + ' نجح' : 'كله تمام — ' + pass + ' نجح');
process.exit(fail ? 1 : 0);
