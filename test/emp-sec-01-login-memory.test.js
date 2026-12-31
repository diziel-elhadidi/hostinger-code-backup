'use strict';
// EMP-SEC-01 (٣١ ديسمبر ٢٠٢٦، قرار محمد): شاشة الدخول ما تسيبش أي نسخة من كلمة السر بعد الإرسال.
//   ١) الحقل type="password" حقيقي (مش text مقنّع بـCSS).
//   ٢) بعد الدخول الناجح: الحقول بتتفضّى وفورم الدخول بيتشال من الـDOM.
//   ٣) مفيش نسخة من كلمة السر في متغير JS ولا في attribute بعد الإرسال.
//   ٤) نفس الحاجة على شاشة تغيير كلمة السر الإجبارية.
//   التيست بيقرا المصدر: أي رجوع لسلوك قديم (تخزين الباسورد أو سيب الفورم) بيفشل هنا.
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, n, x) => { if (c) { pass++; console.log('✓ ' + n); } else { fail++; console.log('✗ ' + n + (x !== undefined ? ' — ' + x : '')); } };
const slice = (startMark, endMark) => { const i = src.indexOf(startMark); if (i < 0) return ''; const j = src.indexOf(endMark, i); return j < 0 ? src.slice(i, i + 4000) : src.slice(i, j); };

const login = slice('function showLogin(', 'const go = async () => {');
const goBody = slice('const go = async () => {', 'const gHidden =');
const forcePw = slice('function forcePw()', 'async function logout()');

// ١) الحقل الحقيقي
ok(/const u = h\('input', \{ autocomplete: 'username'/.test(login), '١) خانة المستخدم موجودة');
ok(/p = h\('input', \{ type: 'password', autocomplete: 'curre/.test(login), '٢) خانة كلمة السر type="password" حقيقي');
ok(!/type: 'text'[^}]*password/i.test(login), '٣) مفيش حقل باسورد متقنّع بـtype=text');

// ٢) بعد الدخول الناجح: تفريغ + إزالة من الـDOM
ok(/await api\('login', \{ method: 'POST', body \}\);/.test(goBody), '٤) نداء الدخول موجود');
ok(/p\.value = ''/.test(goBody), '٥) كلمة السر بتتفضّى بعد الدخول (p.value=\'\')');
ok(/u\.value = ''/.test(goBody), '٦) اسم المستخدم بيتفضّى كمان');
ok(/closest\('\.login'\)[\s\S]{0,80}removeChild/.test(goBody), '٧) فورم الدخول بيتشال من الـDOM بالكامل');

// ٣) مفيش نسخة من الباسورد في متغير
ok(!/S\.tmpPw\s*=\s*p\.value/.test(src), '٨) مفيش S.tmpPw = p.value (مفيش نسخة في الذاكرة)');
ok(!/(?:var|let|const)\s+\w+\s*=\s*p\.value/.test(src), '٩) مفيش متغير بياخد p.value');
ok(!/setAttribute\('value',\s*p\.value/.test(src), '١٠) مفيش كتابة الباسورد في attribute');
const tmpAssign = (src.match(/S\.tmpPw\s*=\s*[^;\n]+/g) || []).filter((x) => !/S\.tmpPw\s*=\s*null\s*$/.test(x.trim()));
ok(tmpAssign.length === 0, '١١) كل إسنادات S.tmpPw بقت null', JSON.stringify(tmpAssign.slice(0, 3)));

// ٤) شاشة تغيير كلمة السر الإجبارية
ok(/function forcePw\(\)/.test(src), '١٢) شاشة تغيير كلمة السر موجودة');
ok(/o\.value = '';\s*n\.value = '';\s*n2\.value = ''/.test(forcePw), '١٣) الحقول التلاتة بتتفضّى بعد الحفظ');
ok(/closest\('\.login'\)[\s\S]{0,80}removeChild/.test(forcePw), '١٤) شاشة التغيير بتتشال من الـDOM بعد الحفظ');

console.log('\n' + pass + ' ناجح · ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
