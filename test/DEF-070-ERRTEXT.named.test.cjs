// DEF-070 — رسالة الخطأ لازم **تظهر** في الـ٤٤ موضع، مش إن الاستثناء اتلقط بهدوء
// العيب الأصلي: dzErrText كانت بتنادي نفسها ⇒ RangeError ملتقط ⇒ el.textContent يفضل فاضي للأبد.
const fs = require('fs'); const path = require('path');
let n = 0; const ok = (m, c, x) => { n++; if (!c) { console.error('✗ ' + m, x === undefined ? '' : x); process.exitCode = 1; } else console.log('✓ ' + m); };
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

// ١) الدالة موجودة وبتكتب الرسالة في العنصر (نشغّلها بصدق من نص الملف الحقيقي)
const m = SRC.match(/function dzErrText\(el, e\) \{[^\n]*\n?[^\n]*?\}\n/);
ok('DEF-070 · الدالة dzErrText موجودة', !!m);
const body = m ? m[0] : '';
const tr = (x) => 'T:' + x;
const dzSilent = (e) => !!(e && e.cancelled);
let el = { textContent: null };
const fn = new Function('tr', 'dzSilent', 'return ' + body.replace(/^function dzErrText/, 'function dzErrText') + '; return dzErrText;')(tr, dzSilent);
fn(el, new Error('السبب واضح'));
ok('DEF-070 · رسالة الخطأ بتظهر في العنصر فعلًا', el.textContent === 'T:السبب واضح', el.textContent);

// ٢) الإلغاء العادي (cancelled) ما يعرضش رسالة — السلوك اللي DEF-070 بيحميه
let el2 = { textContent: 'قديم' };
fn(el2, { cancelled: true, message: 'cancelled' });
ok('DEF-070 · الإلغاء العادي بيفضي الرسالة ومش بيعرضها', el2.textContent === '', el2.textContent);

// ٣) مفيش نداء ذاتي (ده العيب نفسه)
const inner = body.slice(body.indexOf('{') + 1, body.lastIndexOf('}'));
ok('DEF-070 · الدالة مابتناديش نفسها', !/dzErrText\s*\(/.test(inner));

// ٤) كل مواضع الاستخدام بتنادي بالعنصر والخطأ (اتنين args)
const calls = SRC.match(/dzErrText\([^\n]*?\)/g) || [];
const callSites = calls.filter((c) => !c.startsWith('dzErrText(el, e)'));
ok('DEF-070 · مواضع الاستخدام ٤٤ على الأقل', callSites.length >= 44, callSites.length);
const badArgs = callSites.filter((c) => !/^dzErrText\([^,]+,\s*\w+\)$/.test(c));
ok('DEF-070 · كل موضع بينادي بالعنصر والخطأ', badArgs.length === 0, badArgs.slice(0, 3));

// ٥) مفيش موضع رجع للطريقة القديمة (كتابة الرسالة على طول بدون dzSilent)
const oldWay = SRC.split('\n').filter((l) => /\.textContent\s*=\s*tr\(e\.message\)/.test(l) && !/^\s*\/\//.test(l));
ok('DEF-070 · مفيش موضع بيكتب الرسالة بدون المرور على dzErrText', oldWay.length === 0, oldWay.slice(0, 2));

console.log('\n' + n + ' فحص · فشل ' + (process.exitCode ? 'فيه' : '0'));
