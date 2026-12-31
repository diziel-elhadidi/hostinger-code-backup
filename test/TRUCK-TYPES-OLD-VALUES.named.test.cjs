// TRUCK-TYPES-OLD-VALUES — القيم القديمة لنوع الشاحنة لازم تفضل بتتحوّل لكود
// (بند ترجمة: القيمة القديمة تفضل موجودة للبيانات القديمة، مش تختفي من الشجرة)
const assert = require('assert');
const TC = require('../typecode.js');
let n = 0; const ok = (m, c, x) => { n++; if (!c) { console.error('✗ ' + m, x === undefined ? '' : x); process.exitCode = 1; } else console.log('✓ ' + m); };

// ١) نص المساعدة اللي بيتعرض للعميل لسه في الكود بالحرف
const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'clienttrucktypes.js'), 'utf8');
ok('TRUCK-TYPES · نص «المتاح: ترلة …» لسه موجود في الكود', src.includes('المتاح: ترلة (ستارة · جوانب · فرش · مبردة · لوبد) · نقل ربع · جامبو · ديل · ونش / رافعة'));

// ٢) كل قيمة قديمة متسجّلة في بيانات قديمة بتتحوّل لكود (مش null)
const OLD = ['ترلة', 'تريلا', 'تريلا ستارة', 'ستارة', 'تريلا جوانب (صندوق)', 'صندوق', 'تريلا فرش (سطحة)', 'فرش',
  'تريلا قلاب', 'قلاب', 'تريلا مبردة', 'مبردة', 'تريلا حاويات', 'حاويات', 'تريلا لوبد (معدات ثقيلة)', 'لوبد',
  'تريلا صهريج', 'صهريج', 'تريلا سيارات (ناقلة)', 'ناقلة سيارات', 'نقل ربع', 'جامبو', 'فرداني', 'رأس', 'ديل',
  'ونش / رافعة', 'ونش', 'دينا', 'دينه', 'أخرى', 'اخري', 'تريلا 18 متر'];
const lost = OLD.filter((v) => !TC.codeOf(v));
ok('TRUCK-TYPES · مفيش قيمة قديمة بقت null', lost.length === 0, lost);

// ٣) التسميات العربية لسه بتترجم من الكود (العرض القديم مايتكسرش)
const noLabel = Object.keys(TC.LABELS || {}).filter((k) => !TC.labelOf ? false : !TC.labelOf(k));
ok('TRUCK-TYPES · كل كود ليه تسمية عربية', noLabel.length === 0, noLabel);

// ٤) «ترلة» (غلطة كتابة شائعة) = تريلا زي الأول
ok('TRUCK-TYPES · «ترلة» = trailer', TC.codeOf('ترلة') === 'trailer', TC.codeOf('ترلة'));

console.log(n + ' فحص · فشل ' + (process.exitCode ? 'فيه' : '0'));
