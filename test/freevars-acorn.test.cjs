'use strict';
// FREEVARS-ACORN — الفاحص بقى على AST حقيقي (acorn) مش regex على نص منظّف.
//   ليه التيست: الطريقة القديمة كانت بتغلط في الاتجاهين —
//   (أ) بتعلّم اسم موجود في نص/تعليق إنه نداء (إيجابي كاذب)،
//   (ب) وبتفوّت أسماء حرة جوه نطاقات مركّبة.
//   الفحوص هنا بتقيس السلوك الفعلي على مقتطفات كود، مش على نص الملفات.
const assert = require('assert');
const A = require('../astscan.js');
let pass = 0;
const ok = (n, c, extra) => { if (c) { pass++; console.log('  ok   ' + n + (extra ? '  [' + extra + ']' : '')); } else { console.log('  FAIL ' + n + (extra ? '  [' + extra + ']' : '')); process.exitCode = 1; } };

// ١) اسم جوه نص أو تعليق — مش اسم حر (الـregex القديم كان بيعلّمه)
{
  const src = "function f() { console.log('nz(1)'); /* exec_code(x) */ }\nf();";
  const r = A.parse(src);
  ok('١) نص وتعليق مش أسماء حرة', r.ok && A.freeNames(r.ast).length === 0, JSON.stringify(A.freeNames(r.ast)));
}

// ٢) اسم بيتنادى ومش معرّف في أي نطاق — لازم يتلقط (زي عيوب الـ500)
{
  const src = "function f(c) { return nz(c) + 1; }\nf(1);";
  const r = A.parse(src);
  const names = r.ok ? A.freeNames(r.ast).map((x) => x.name) : [];
  ok('٢) الاسم الحر الحقيقي اتلقط', names.includes('nz'), names.join(','));
}

// ٣) باراميتر وعضو كائن مش أسماء حرة
{
  const src = "function f(req) { const o = { req: 1 }; return req.headers.x + o.req + Math.max(1, 2); }\nf({});";
  const r = A.parse(src);
  ok('٣) باراميتر/مفتاح كائن/عضو مش حر', r.ok && A.freeNames(r.ast).length === 0, JSON.stringify(A.freeNames(r.ast)));
}

// ٤) نطاق بلوك: let جوه بلوك مش بيغطي بره البلوك ⇒ الاسم بره حر
{
  const src = "function f() { { let inner = 1; console.log(inner); } return inner; }\nf();";
  const r = A.parse(src);
  const names = r.ok ? A.freeNames(r.ast).map((x) => x.name) : [];
  ok('٤) let البلوك مابيغطيش بره', names.includes('inner') && names.length === 1, names.join(','));
}

// ٥) catch param و arrow param معرّفين
{
  const src = "function f() { try { g(); } catch (e) { console.log(e); } return [1].map((x) => x + 1); }\nf();";
  const r = A.parse(src);
  const names = r.ok ? A.freeNames(r.ast).map((x) => x.name) : [];
  ok('٥) catch/arrow باراميتر مش حر', names.length === 1 && names[0] === 'g', names.join(','));
}

// ٦) التصدير الدالّي بس هو الحارس — الثابت (Object.freeze/نص) مش حارس
{
  const src = "const KEYS = Object.freeze({ a: 1 });\nfunction check(x) { return !!x; }\nmodule.exports = { KEYS, check };";
  const r = A.parse(src);
  const ex = r.ok ? A.exports(r.ast) : [];
  const keys = ex.find((e) => e.name === 'KEYS'), chk = ex.find((e) => e.name === 'check');
  ok('٦) KEYS ثابت · check دالة', !!keys && keys.fn === false && !!chk && chk.fn === true, JSON.stringify(ex));
}

// ٧) عدّ النداءات: نداء حقيقي بس (مش ذكر الاسم في نص)
{
  const src = "function f(){ gate(1); console.log('gate(2)'); x.gate(3); }\nf();";
  const r = A.parse(src);
  ok('٧) عدّ النداءات = ٢ مش ٣', r.ok && A.calleeCounts(r.ast).get('gate') === 2, r.ok ? String(A.calleeCounts(r.ast).get('gate')) : 'parse fail');
}

// ٨) الملف اللي مش بيتحلّل بيرجّع فشل صريح (مش استثناء صامت)
{
  const r = A.parse('function ( { broken');
  ok('٨) ملف مكسور = parse fail صريح', r.ok === false && !!r.error, String(r.error).slice(0, 40));
}

console.log('\nالنتيجة: نجح ' + pass + ' · فشل ' + (8 - pass));
