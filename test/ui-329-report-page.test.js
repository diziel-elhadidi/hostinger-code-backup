// UI-329 — صفحة «بلّغنا عن مشكلة» /report:
//  1) كانت بتقول «اتصل بالشرطة أو الإسعاف» من غير أرقام الطوارئ
//  2) خانة الموبايل كانت type=text ومالهاش dir=ltr (بس inputmode=tel)
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const HTML = fs.readFileSync(path.join(__dirname, '..', 'public', 'report.html'), 'utf8');

// 1) أرقام الطوارئ موجودة وكل واحد في bdi بتجاه ltr
assert(/<bdi dir="ltr"><b>122<\/b><\/bdi>/.test(HTML), 'UI-329: رقم الشرطة 122 مش موجود بشكل صحيح');
assert(/<bdi dir="ltr"><b>123<\/b><\/bdi>/.test(HTML), 'UI-329: رقم الإسعاف 123 مش موجود بشكل صحيح');
assert(!/اتصل بالشرطة أو الإسعاف أولًا/.test(HTML), 'UI-329: الجملة القديمة من غير أرقام لسه موجودة');

// 2) خانة الموبايل
const m = HTML.match(/<input name="phone"[^>]*>/);
assert(m, 'UI-329: خانة الموبايل مش موجودة');
const tag = m[0];
assert(/type="tel"/.test(tag), 'UI-329: خانة الموبايل مش type=tel');
assert(/dir="ltr"/.test(tag), 'UI-329: خانة الموبايل مش dir=ltr');
assert(/inputmode="tel"/.test(tag), 'UI-329: inputmode=tel ضاع');
assert(/autocomplete="tel"/.test(tag), 'UI-329: autocomplete=tel ضاع');
assert(/required/.test(tag), 'UI-329: الخانة بقت مش إجبارية');

console.log('ui-329-report-page: 8✓ 0✗');
