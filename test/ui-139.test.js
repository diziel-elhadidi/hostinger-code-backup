'use strict';
// test/ui-139.test.js — بند UI-139: رسالة مضللة عن مبلغ أكبر من المتبقي.
//
// العيب القديم في portalDuesPanel (public/app.js): لما المبلغ يزيد عن المتبقي، الواجهة كانت
// بتقول «الزيادة (...) هتتسجل رصيد ليك» وتخلي زرار التأكيد شغال — والسيرفر بيرفض الطلب
// («المبلغ أكبر من المتبقي على البوليصة» — portal.js:1444). المستخدم كان بيعرف الحقيقة بعد الضغط بس.
// الإصلاح: الواجهة بتقول إن المبلغ أكبر من المتبقي، وزرار التأكيد بيتقفل.
const fs = require('node:fs');
const path = require('node:path');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (!c) { fail++; console.log('x ' + l + (x ? ' — ' + x : '')); } else { pass++; console.log('ok ' + l); } };

const APP = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
const start = APP.indexOf('async function portalDuesPanel(');
ok(start > 0, 'UI-139: portalDuesPanel موجودة');
const panel = start > 0 ? APP.slice(start, start + 6000) : '';
const rs = panel.indexOf('const refresh = () => {');
ok(rs > 0, 'UI-139: دالة refresh موجودة');
let body = '';
if (rs > 0) {
  const open = panel.indexOf('{', rs);
  let depth = 0, end = -1;
  for (let k = open; k < panel.length; k++) {
    const ch = panel[k];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (!depth) { end = k + 1; break; } }
  }
  body = panel.slice(rs, end);
}
ok(body.length > 100, 'UI-139: جسم refresh اتقرأ', body.length);

ok(!/رصيد ليك/.test(body), 'UI-139: مفيش وعد «هتتسجل رصيد ليك» في رسالة الواجهة');
ok(/v > x\.remaining \+ 0\.004/.test(body), 'UI-139: الواجهة بتحسب الزيادة عن المتبقي');
ok(/المبلغ أكبر من المتبقي/.test(body), 'UI-139: الرسالة بتقول إن المبلغ أكبر من المتبقي');
ok(/const okv = [^;]*!over/.test(body), 'UI-139: زرار التأكيد بيتقفل لما المبلغ يزيد', body.slice(0, 200));
ok(/go\.disabled = !okv/.test(body), 'UI-139: الزرار بيتعطّل من okv');

// السيرفر لسه بيرفض الزيادة — الواجهة اتظبطت عليه، مش العكس
const PORTAL = fs.readFileSync(path.join(__dirname, '..', 'portal.js'), 'utf8');
ok(/المبلغ أكبر من المتبقي على البوليصة/.test(PORTAL), 'UI-139: قاعدة السيرفر ما اتغيرتش (لسه بيرفض الزيادة)');

console.log((fail ? 'FAIL' : 'OK') + ' ui-139 — ' + pass + ' ناجح، ' + fail + ' فاشل');
process.exit(fail ? 1 : 0);
