'use strict';
// ============================================================================
// GUEST-LOGIN-ENTRY — الزائر (٤٠١ من me/meta) لازم يوصل لشاشة دخول، في كل الأوضاع.
//   app.js ملف ملفوف (مفيش دوال على window)، فالفحص بيقيس العقد في المصدر:
//   ١) راوت #login/#/login بيتحسم قبل شرط SITE (كان جوّه الشرط ⇒ لاندنج).
//   ٢) ٤٠١ من meta بيتعامل كزائر (showEntry) مش كخطأ.
//   ٣) شاشة الدخول بتشيل السبليش.
//   التشغيل: node test/GUEST-LOGIN-ENTRY.test.js
// ============================================================================
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m, d) => { if (c) { pass++; console.log('✓ ' + m); } else { fail++; console.log('✗ ' + m + (d === undefined ? '' : ' — ' + String(d).slice(0, 160))); } };

const i = src.indexOf('function showEntry()');
const seg = i < 0 ? '' : src.slice(i, i + 1400);
const posLogin = seg.indexOf("location.hash === '#login'");
const posSite = seg.indexOf('\n  if (SITE && !S.after) {');
ok(posLogin > 0 && posSite > 0 && posLogin < posSite, '١) راوت #login بيتحسم قبل شرط SITE', 'login@' + posLogin + ' site@' + posSite);
ok(/location\.hash === '#\/login'/.test(seg), '٢) #/login كمان مدخل');
ok(/AUTH_REQUIRED[\s\S]{0,120}showEntry\(\); return;/.test(src), '٣) ٤٠١ من meta ⇒ showEntry (زائر) مش رمي');
ok(/function showLogin\(note\) \{[\s\S]{0,300}?hideSplash\(\)/.test(src), '٤) showLogin بتشيل السبليش');
ok(/function showSignup\(preset\) \{[\s\S]{0,200}?hideSplash\(\)/.test(src), '٥) showSignup بتشيل السبليش');

console.log('\nGUEST-LOGIN-ENTRY: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
