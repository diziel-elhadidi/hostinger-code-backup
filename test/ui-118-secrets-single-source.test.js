'use strict';
// test/ui-118-secrets-single-source.test.js — UI-118
// العيب: خزنة الأسرار كانت معرّفة مرتين — window.pageSecrets في secretsview.js و pageSecrets في app.js.
// app.js بيتحمّل بعد secretsview.js فبيغطي عليها، يعني نسخة secretsview كانت كود ميت — وأي إصلاح
// فيها كان هيضيع في السكوت. المطلوب: مصدر واحد للشاشة.
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
const SV = fs.readFileSync(path.join(ROOT, 'public', 'secretsview.js'), 'utf8');
const HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('x ' + l + (x !== undefined ? ' — ' + JSON.stringify(x) : '')); } };

ok(/async function pageSecrets\(main\)/.test(APP), 'app.js فيه تعريف pageSecrets (النسخة الشغالة)');
ok(!/window\.pageSecrets\s*=/.test(SV), 'secretsview.js مابقاش بيعرّف window.pageSecrets (الكود الميت اتشال)');
const defs = (fs.readdirSync(path.join(ROOT, 'public')).filter(f => f.endsWith('.js')))
  .filter(f => /(?:^|\n)\s*(?:async\s+)?function pageSecrets\s*\(|window\.pageSecrets\s*=/.test(fs.readFileSync(path.join(ROOT, 'public', f), 'utf8')));
ok(defs.length === 1 && defs[0] === 'app.js', 'تعريف واحد بس للشاشة في public/*.js', defs);
ok(/pageSecrets\(main\)/.test(APP), 'الراوتر بينادي الشاشة');
const iApp = HTML.indexOf('/app.js'), iSv = HTML.indexOf('/secretsview.js');
ok(iSv > 0 && iApp > iSv, 'ترتيب التحميل زي ما هو (secretsview قبل app.js) — التعليق في الملف بيفسّر ليه');
ok(/UI-118/.test(SV), 'سبب الحذف مكتوب في secretsview.js نفسه');

console.log('\nui-118: ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
