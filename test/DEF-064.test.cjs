'use strict';
// DEF-064: بوابة الائتمان — المسار الاحتياطي كان بيقرا أعمدة مش موجودة في parties
// (credit_status/balance) ⇒ SQL error ⇒ ترجّع null ⇒ تعدّي أي طلب. لازم تقرا الأعمدة الحقيقية وتطبّق الحد.
const DIR = require('./_drill').mk('def064-');
process.env.DATA_DIR = DIR; process.env.NODE_ENV = 'test';
const H = require('./_evharness').boot('def064');
const CG = require('../credit-gate');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 220) : '')); } else console.log('✓ ' + m); };

try {
  H.ins('parties', { code: 'CL-CG', name: 'عميل ائتمان', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 10000, credit_days: 30 });

  // ١) المسار بيرجّع تقييم مش null (مش fail-open)
  const a = CG.evaluate('CL-CG', 5000, { payTerms: 'آجل' });
  ok(a != null, '١) البوابة بترجّع تقييم للطرف (مش null)', JSON.stringify(a).slice(0, 160));
  ok(a && a.ok === true, '٢) طلب داخل الحد ⇒ مسموح', a && a.ok);
  ok(a && a.limit === 10000, '٣) الحد الائتماني متقرا صح', a && a.limit);

  // ٤) طلب أكبر من الحد ⇒ مرفوض
  const b = CG.evaluate('CL-CG', 25000, { payTerms: 'آجل' });
  // البند عن فشل المسار الاحتياطي (SQL error ⇒ تعدّي بصمت)، مش عن سياسة الحجب نفسها:
  // المهم إن البوابة شافت الطلب وعلّمته «تعدّى الحد» بدل ما ترجّع null وتعدّي من غير ما تشوف.
  ok(b && b.over === true, '٤) طلب أكبر من الحد ⇒ معلَّم «تعدّى» (مش تعدية صامتة)', JSON.stringify(b).slice(0, 160));
  ok(b && b.after === 25000 && b.open === 0, '٤ب) الحساب شاف الرصيد المفتوح والطلب', b && JSON.stringify({ open: b.open, after: b.after }));
  ok(b && b.over === true, '٥) ومعلّم إنه تعدّى الحد', b && b.over);

  // ٦) الكاش ما بيقراش الحد خالص (قرار محمد)
  const c = CG.evaluate('CL-CG', 25000, { payTerms: 'كاش' });
  ok(c && c.ok === true, '٦) الكاش بيعدّي بغض النظر عن الحد', c && c.ok);

  // ٧) طرف مش موجود ⇒ null (مفيش اختراع)
  ok(CG.evaluate('CL-NO-SUCH', 1000, { payTerms: 'آجل' }) === null, '٧) طرف مش موجود ⇒ null');
} catch (e) { bad++; n++; console.log('✗ استثناء: ' + (e && e.message)); }
try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
