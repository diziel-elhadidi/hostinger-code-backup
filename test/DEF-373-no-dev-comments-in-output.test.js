'use strict';
// DEF-373 — تعليق مطوّر كان جوّه تمبلت طباعة البوليصة فبيتطبع على نسخة العميل.
// الفحص: مخرَج طباعة البوليصة ما يحتويش أي تعليق كود («//» أو «قرار محمد …») في نص المستند.
const fs = require('node:fs');
const path = require('node:path');
let n = 0, bad = 0;
const ok = (c, m, x) => { n++; if (!c) { bad++; console.log('✗ ' + m + (x !== undefined ? ' :: ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + m); };

// ١) المصدر: مفيش سطر تعليق جوّه تمبلت في قسم «العربية والسائق»
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
const i = src.indexOf("secs.push(section(N(), 'العربية والسائق'");
const block = src.slice(i, i + 4000);
const tplStart = block.indexOf('`');
const tplEnd = block.indexOf('`', tplStart + 1);
const tpl = block.slice(tplStart + 1, tplEnd);
ok(!/^\s*\/\//m.test(tpl), '١) قسم «العربية والسائق» مفيهوش سطر تعليق جوّه التمبلت', (tpl.match(/^\s*\/\/.*$/m) || [''])[0]);
ok(!/قرار محمد/.test(tpl), '٢) نص القرار مش مطبوع جوّه التمبلت', '');

// ٣) فحص عام: أي تعليق سطر («// …») جوّه أي template literal في bol.js كان هيطبع على المستند.
//    بنطلّع كل التمبلتات (بين backtick وbacktick) ونشوف لو فيه سطر بيبدأ بـ// جوّاهم.
const tpls = [];
{ let inT = false, buf = '', esc = false;
  for (let k = 0; k < src.length; k++) {
    const ch = src[k];
    if (!inT) { if (ch === '`') { inT = true; buf = ''; } continue; }
    if (esc) { buf += ch; esc = false; continue; }
    if (ch === '\\') { buf += ch; esc = true; continue; }
    if (ch === '`') { inT = false; tpls.push(buf); continue; }
    buf += ch;
  } }
const offenders = tpls.filter((t) => /^\s*\/\/\s/m.test(t)).map((t) => (t.match(/^\s*\/\/\s.*$/m) || [''])[0].trim().slice(0, 80));
ok(offenders.length === 0, '٣) مفيش تعليق كود جوّه أي تمبلت في bol.js (كان بيتطبع على نسخة العميل)', offenders.slice(0, 5).join(' · '));
ok(tpls.length > 20, '٤) الفحص شاف التمبلتات فعلًا (مش صفر)', tpls.length);

try { H.done(null, { pass: n - bad, fail: bad }); } catch (x) { }
if (bad) process.exitCode = 1;
