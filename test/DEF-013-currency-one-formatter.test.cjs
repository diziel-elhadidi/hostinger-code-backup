'use strict';
// ============================================================================
// test/DEF-013-currency-one-formatter.test.cjs — DEF-013 (٣١ ديسمبر ٢٠٢٦)
//   العيب (تاب «ملاحظات»، شدة عادي): ٣ صيغ عملة على نفس المنصة (جنيه / ج.م / EGP) لأن التنسيق
//   مكتوب بإيد في أكتر من موضع.
//   قرار main: دالة تنسيق واحدة — عربي «ج.م» وإنجليزي «EGP»، وممنوع يتغيّر أي قيمة مخزّنة.
//   الفحص: بنشيل الدالة الحقيقية من app.js ونشغّلها بالعربي والإنجليزي، ونتأكد إن مفيش موضع
//   عرض لفلوس لسه بيستخدم الليبل الحرفي «جنيه»، وإن القيمة المخزّنة (BASE_CUR) ما اتغيّرتش.
//   التشغيل: DZ_ENVGUARD_CI=1 node test/DEF-013-currency-one-formatter.test.cjs
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 180) : '')); } };

const lineOf = (re) => { const m = SRC.match(re); return m ? m[0] : ''; };
const parts = [...new Set([
  lineOf(/const BASE_CUR = [^\n]+/),
  lineOf(/const _isCurKey = [^\n]+/),
  lineOf(/const curOf = [^\n]+/),
  lineOf(/const CUR_LABEL = [^\n]+/),
  lineOf(/const dzCurLang = [^\n]+/),
  lineOf(/const curText = [^\n]+/),
  lineOf(/const moneyC = [^\n]+/),
].filter(Boolean))];
// بنشيل أي جزء محتواه موجود جوه جزء أكبر (أكتر من تعريف على نفس السطر في app.js)
const uniq = parts.filter((p1) => !parts.some((p2) => p2 !== p1 && p2.includes(p1)));
ok(uniq.length >= 5 && uniq.length === parts.length - (parts.length - uniq.length), '١) كل أجزاء دالة العملة موجودة في app.js', [parts.length, uniq.length]);

const build = (lang) => {
  const body = 'const fmtNum = (v, d) => (v == null ? "—" : Number(v).toFixed(d == null ? 2 : d));\n'
    + 'const window = { __dzLang: ' + JSON.stringify(lang) + ' };\n'
    + 'const document = { documentElement: { lang: ' + JSON.stringify(lang) + ' } };\n'
    + uniq.join('\n') + '\nreturn { curText, moneyC, BASE_CUR, CUR_LABEL };';
  return new Function(body)();
};

let ar, en;
try { ar = build('ar'); en = build('en'); } catch (e) { ar = en = null; console.log('BUILD-ERR ' + e.message); }
ok(!!ar && !!en, '٢) الدالة الحقيقية بتتحمّل وتشتغل', !!ar);

if (ar && en) {
  ok(ar.BASE_CUR === 'جنيه', '٣) القيمة المخزّنة ما اتغيّرتش (BASE_CUR لسه «جنيه»)', ar.BASE_CUR);
  ok(ar.curText() === 'ج.م', '٤) عربي: الليبل «ج.م»', ar.curText());
  ok(ar.curText('جنيه') === 'ج.م', '٥) عربي: القيمة المخزّنة «جنيه» بتتعرض «ج.م»', ar.curText('جنيه'));
  ok(en.curText() === 'EGP', '٦) إنجليزي: الليبل «EGP»', en.curText());
  ok(en.curText('جنيه') === 'EGP', '٧) إنجليزي: القيمة المخزّنة بتتعرض «EGP»', en.curText('جنيه'));
  ok(ar.curText('USD') === 'USD' && en.curText('USD') === 'USD', '٨) العملات التانية بتتعرض بكودها زي ما هي', [ar.curText('USD'), en.curText('USD')]);
  ok(!/جنيه/.test(ar.moneyC(1000)) && /ج\.م/.test(ar.moneyC(1000)), '٩) مبلغ بالعربي فيه «ج.م» مش «جنيه»', ar.moneyC(1000));
  ok(/EGP/.test(en.moneyC(1000)), '١٠) نفس المبلغ بالإنجليزي فيه «EGP»', en.moneyC(1000));
}

// ١١) مفيش موضع عرض فلوس لسه بيستخدم الليبل الحرفي
const literalMoney = (SRC.match(/' ', 'جنيه'|\(بالجنيه فقط\)|' جنيه \(/g) || []);
ok(literalMoney.length === 0, '١١) مفيش موضع عرض فلوس بيستخدم «جنيه» حرفيًا', literalMoney);
const usesCurText = (SRC.match(/curText\(/g) || []).length;
ok(usesCurText >= 5, '١٢) الدالة الواحدة مستخدمة في مواضع العرض', usesCurText);

console.log('\nDEF-013: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
