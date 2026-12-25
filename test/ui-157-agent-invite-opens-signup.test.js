'use strict';
// test/ui-157-agent-invite-opens-signup.test.js — UI-157
// العيب: رابط دعوة الوكيل /driver/?agent=CODE كان بيفتح شاشة الدخول، والتسجيل محتاج #/signup صريح
// ⇒ السواق الجديد اللي جاي من رابط الوكيل بيتلخبط ومش بيلاقي التسجيل.
const fs = require('node:fs'), path = require('node:path');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };
const i = SRC.indexOf('function showEntry() {');
const j = SRC.indexOf('function trackGo(', i);
const fn = i > 0 && j > i ? SRC.slice(i, j) : '';
ok(fn.length > 100, 'دالة showEntry موجودة');
ok(/AGENT_URL && \(APP === 'driver' \|\| APP === 'supplier'\) && !\/\^#\\\/\/\.test\(location\.hash\)\) return showSignup\(APP\)/.test(fn), 'رابط الوكيل من غير هاش بيفتح التسجيل على طول');
ok(/AGENT_URL && \/\^#\\\/\?signup\//.test(fn), 'مسار #/signup الصريح لسه شغال');
ok(/showLogin\(\)/.test(fn), 'شاشة الدخول لسه للروابط العادية');
console.log('\nui-157: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
