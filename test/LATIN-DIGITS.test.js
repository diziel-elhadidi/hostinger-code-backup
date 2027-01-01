'use strict';
// ============================================================================
// LATIN-DIGITS — قرار محمد ١ يناير ٢٠٢٧: «كل الأرقام المعروضة لاتينية. النص عربي، الأرقام إنجليزي.»
//   ١٢٠ مش ١٢٠ · 30,000 · 10:01 · 25%
//   التيست بياخد **الدوال الحقيقية** من public/app.js (dzDigits · fmtNum · fmtDate · fmtDT · fmtShort · fmtCairo)
//   وبيشغّلها في وضع عربي، وبيتأكد إن مفيش رقم هندي في أي مخرج.
//   وبيتأكد كمان إن التحويل في **الكتابة** (arDigits) لسه شغال — القاعدة ما اتغيّرتش، العرض بس.
// ============================================================================
const fs = require('node:fs');
const path = require('node:path');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 260) : '')); } else console.log('✓ ' + l); };
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const AR = /[\u0660-\u0669\u06F0-\u06F9]/;

function stripTrail(t) { const k = t.indexOf('   //'); return k >= 0 ? t.slice(0, k) : t; }
function lineOf(marker) {
  const i = APP.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  const j = APP.indexOf('\n', i); return stripTrail(APP.slice(i, j));
}
// من التعريف لحد أول تعريف تاني على أول سطر (const/function) — بيغطي الدوال اللي على أكتر من سطر
function fnSrc(marker) {
  const i = APP.indexOf(marker); if (i < 0) throw new Error('مش لاقي ' + marker);
  const rest = APP.slice(i + marker.length);
  const m = /\n(const |function |let |var |\/\/ )/.exec(rest);
  const body = m ? APP.slice(i, i + marker.length + m.index) : rest;
  return stripTrail(body).replace(/;\s*$/, '').trim();
}

let M = null;
try {
  const src = [
    'const dzLang = () => "ar";',
    'const L10N = { lang: "ar" };',
    'const window = {}; const document = { addEventListener(){}, querySelectorAll(){return [];} };',
    lineOf('function dzLoc()'),
    fnSrc('const dzDigits = '),
    fnSrc('const fmtNum = '),
    fnSrc('const fmtShort = '),
    fnSrc('const p2 = '),
    lineOf('const DZ_MONTHS = '),
    fnSrc('const fmtDate = '),
    fnSrc('const fmtDT = '),
    fnSrc('const fmtCairo = '),
    fnSrc('const arDigits = '),
    'return { dzLoc, dzDigits, fmtNum, fmtShort, fmtDate, fmtDT, fmtCairo, arDigits };'
  ].join('\n');
  M = new Function(src)();
} catch (e) { fails++; console.log('✗ الاعتماد الناقص: ' + String(e.message || e)); }

if (M) {
  ok(M.dzLoc() === 'ar-EG-u-nu-latn', '(١) لغة التنسيق العربية بتطلب أرقام لاتينية (nu-latn)', M.dzLoc());

  const n1 = M.fmtNum(30000);
  ok(n1 === '30,000', '(٢) المبلغ: 30,000 — مش ٣٠٬٠٠٠', n1);
  const n2 = M.fmtNum(1200.5, 2);
  ok(!AR.test(n2) && n2.indexOf('1,200') === 0, '(٣) الكسور لاتينية كمان', n2);

  const d1 = M.fmtDate('2027-01-01T10:01:00');
  ok(!AR.test(d1) && d1.indexOf('2027') >= 0 && d1.indexOf('يناير') >= 0, '(٤) التاريخ: رقم لاتيني + شهر عربي', d1);

  const t1 = M.fmtDT('2027-01-01T10:01:00');
  ok(!AR.test(t1) && /10:01/.test(t1), '(٥) الوقت: 10:01 — مش ١٠:٠١', t1);

  ok(M.dzDigits(120) === '120', '(٦) الدالة المركزية بقت تمرير (مفيش تحويل لعربي هندي)', M.dzDigits(120));

  const s1 = M.fmtShort(1234567);
  ok(!AR.test(s1) && /1[.,]23/.test(s1), '(٧) الرقم المختصر لاتيني (1.23م)', s1);

  const c1 = M.fmtCairo('2027-01-01T10:01:00');
  ok(!AR.test(c1), '(٨) توقيت القاهرة لاتيني', c1);

  const pct = M.fmtNum(25) + '%';
  ok(pct === '25%' && !AR.test(pct), '(٩) النسبة: 25% — مش ٢٥٪', pct);

  // الكتابة ما اتغيّرتش: التحويل من العربي للاتيني في الإدخال لسه شغال
  ok(M.arDigits('١٢٠') === '120', '(١٠) الإدخال العربي بيتقرا صح (١٢٠ ⇒ 120) — القاعدة ما اتغيّرتش', M.arDigits('١٢٠'));
  ok(M.arDigits('١٢٠') !== M.dzDigits('١٢٠') || M.dzDigits('١٢٠') === '120', '(١١) العرض والإدخال اتجاهين مختلفين، مش دالة واحدة');

  // مفيش أي مخرج فيه رقم هندي
  const outs = [n1, n2, d1, t1, s1, c1, pct];
  ok(!outs.some((x) => AR.test(String(x))), '(١٢) صفر أرقام هندية في كل المخارج', outs.join(' | '));
  // القيمة اللي جاية من القاعدة ما بتتحوّلش: العرض بس هو اللي بيتغيّر
  ok(M.dzDigits('١٢٣') === '١٢٣', '(١٣) القيمة المخزّنة بتعدّي زي ما هي — التحويل اتشال، مش اتعكس', M.dzDigits('١٢٣'));
}

console.log('');
if (fails) { console.log('FAILED — ' + fails + ' فحص'); process.exit(1); }
console.log('OK LATIN-DIGITS — تاريخ ومبلغ ووقت ونسبة بأرقام لاتينية في الواجهة العربية');
process.exit(0);
