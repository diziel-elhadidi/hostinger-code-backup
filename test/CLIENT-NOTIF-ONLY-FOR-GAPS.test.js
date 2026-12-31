// CLIENT-NOTIF-ONLY-FOR-GAPS — النواقص والمستنيات تظهر إشعار في الجرس بس: مفيش كارت في الرئيسية ولا تاب مخصص
// node test/CLIENT-NOTIF-ONLY-FOR-GAPS.test.js
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('ok ' + l); } else { fail++; console.log('FAIL ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 160) : '')); } };
const APP = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8');
// ١) مفيش تاب مخصص للنواقص في نافيجيشن العميل
const navHits = (APP.match(/['"]النواقص['"]|['"]نواقصي['"]|['"]المستنيات['"]/g) || []);
ok(navHits.length === 0, '١) مفيش تاب باسم «النواقص/المستنيات» في النافيجيشن', navHits.join(','));
// ٢) الرئيسية مفيها كارت نواقص
const homeGapCard = /كارت[^\n]{0,40}نواقص|نواقص[^\n]{0,20}كارت/.test(APP);
ok(!homeGapCard, '٢) مفيش كارت نواقص في الرئيسية', '');
// ٣) النواقص بتروح إشعار (جرس) — فيه أنواع إشعار للمستندات الناقصة
ok(/driver_doc|missing_doc|مستندات ناقصة/.test(APP), '٣) النقص بيتحوّل إشعار في الجرس', '');
// ٤) الجرس في الهيدر موجود
ok(/dz-bell|الإشعارات/.test(APP), '٤) جرس الإشعارات موجود في الهيدر', '');
console.log('\nCLIENT-NOTIF-ONLY-FOR-GAPS: ' + pass + ' ok / ' + fail + ' fail');
process.exit(fail ? 1 : 0);
