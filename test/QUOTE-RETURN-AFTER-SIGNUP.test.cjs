// قرار محمد ٣١ ديسمبر ٢٠٢٦: الزائر اللي بدأ من /quote بيرجع لطلبه بعد التسجيل — **مرة واحدة**،
//   وبشرط وجود المسودة (المسودة بتتمسح في /quote أول ما الفورم يتملى منها، فما بيتكررش).
const fs = require('node:fs'), path = require('node:path'), assert = require('assert');
const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) التحويل موجود وبيروح على /quote
assert.ok(/if \(qfDraftPending\(\)\) \{ location\.href = '\/quote'; return; \}/.test(APP), 'التحويل بعد التسجيل بيروح على /quote');

// ٢) شرطه المسودة — مش تحويل دايم
assert.ok(/const qfDraftPending = \(\) => \{ try \{ return !!sessionStorage\.getItem\('dz_qf_draft'\); \} catch \(e\) \{ return false; \} \};/.test(APP),
  'التحويل بيحصل بس لما المسودة موجودة');

// ٣) مكانه في مسار نجاح التسجيل (بعد نداء signup وقبل boot)
const i = APP.indexOf("api('signup'");
const j = APP.indexOf("if (qfDraftPending())", i);
const k = APP.indexOf('await boot();', i);
assert.ok(i > 0 && j > i && k > j, 'التحويل جوه مسار التسجيل: بعد signup وقبل boot — ' + JSON.stringify({ signup: i, redirect: j, boot: k }));

// ٤) والمسودة نفسها بتتمسح في /quote (وإلا التحويل يتكرر كل تسجيل)
const QJ = fs.readFileSync(path.join(__dirname, '..', 'public', 'quote.js'), 'utf8');
assert.ok(/sessionStorage\.removeItem\('dz_qf_draft'\)/.test(QJ), 'المسودة بتتمسح في /quote فما بيتكررش');

console.log('QUOTE-RETURN-AFTER-SIGNUP PASS ' + JSON.stringify({ redirect: '/quote', guarded_by_draft: true, once: true }));
