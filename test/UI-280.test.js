'use strict';
// test/UI-280.test.js — بند UI-280: بانر «رحلات مستنية موافقتك» كان div بنص «افتح إدارة الرحلات»،
// يعني العميل لازم يدور بنفسه. جيرانه في نفس الشاشة (العروض، كشف الحساب) كلهم لينكات.
// بعد: البانر <a href="#/trips"> وبياخد نفس كلاس اللينكات (q-go).
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };
const S = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

const bannerLines = S.split('\n').filter(l => /افتح إدارة الرحلات وراجع السيارة والسائق/.test(l));
ok(bannerLines.length >= 1, 'UI-280: بانر «مستني ردك» موجود', String(bannerLines.length));
const notLinks = bannerLines.filter(l => !/h\('a', \{ class: 'asst-chk warn q-go', href: '#\/trips' \}/.test(l));
ok(notLinks.length === 0, 'UI-280: كل نسخ البانر لينكات لشاشة الرحلات مش نص', notLinks.map(l => l.trim().slice(0, 60)).join(' | '));
ok(bannerLines.every(l => !/h\('div'/.test(l)), 'UI-280: مفيش نسخة div');

// الشاشة فيها راوت trips فعلاً
ok(/k === 'trips'\) return portalTrips\(\)/.test(S), 'UI-280: راوت #/trips موجود في بوابة العميل');

console.log((fail ? 'FAIL' : 'OK') + ' UI-280 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
