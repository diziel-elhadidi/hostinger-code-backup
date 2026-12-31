// BOL-ROUTE-MISSING-REASONS (٢٩ ديسمبر ٢٠٢٦): الرد لازم يقول السبب بالعربي، مش كود واحد لكل الحالات.
const fs = require('fs'), path = require('path'), assert = require('assert');
const src = fs.readFileSync(path.join(__dirname, '..', 'bol.js'), 'utf8');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; };
ok(src.indexOf("_e.extra = {") >= 0, 'الخطأ بيحمل extra');
ok(src.indexOf("code: 'BOL_ROUTE_MISSING'") >= 0, 'الكود لسه موجود');
ok(src.indexOf('error_ar:') >= 0, 'فيه رسالة عربية');
ok(src.indexOf('reasons: _reasons') >= 0, 'فيه مصفوفة أسباب');
ok(src.indexOf('reason_codes: _badRoute') >= 0, 'فيه أكواد الأسباب');
for (const k of ['route.from_place','route.to_place','truck.plate','driver','licence','money.client_total','parties.receiver.name','parties.receiver.phone'])
  ok(src.indexOf("'" + k + "':") >= 0, 'سبب مترجم: ' + k);
ok(src.indexOf('TEST-') >= 0, 'الرخصة التجريبية مذكورة');
ok(src.indexOf('اسم المستلم مطلوب') >= 0 && src.indexOf('رقم موبايل المستلم مطلوب') >= 0, 'المستلم ليه سببان مختلفان');
console.log('PASS bol-route-missing-reasons (' + n + ' checks)');
