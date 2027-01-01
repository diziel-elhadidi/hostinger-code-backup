'use strict';
// ============================================================================
// PRICE-APPROVE-NO-PRICE-51 — زرار «أوافق على السعر» كان قابل للضغط من غير أي سعر،
//   الموافقة بتتسجل على الشاشة، والسيرفر يرفضها في آخر خطوة (400 PRICE_NOT_SHOWN).
//   المطلوب: الزرار مقفول من غير سعر · مستحيل تتبعت موافقة من غير سعر · ومع سعر ٢٠٠.
//   node test/PRICE-APPROVE-NO-PRICE-51.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + x : '')); } };

const src = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');

// ١) الزرار بيتقفل من غير سعر — بنشغّل نفس منطق paintPrice على أزرار مزيّفة
const iPaint = src.indexOf('const paintPrice = () => {');
ok(iPaint > 0, 'paintPrice موجودة');
const paint = (() => {
  const i = src.indexOf('const _hasPrice', iPaint);
  const j = src.indexOf('};', i);
  return { hasPriceLine: i > 0 ? src.slice(i, i + 220) : '', disabledLine: src.slice(iPaint, j).includes('b.disabled = isAccept && !_hasPrice') };
})();
ok(/priceHint != null && Number\(priceHint\) > 0/.test(paint.hasPriceLine), 'السعر بيتقاس من priceHint (رقم > ٠)');
ok(/priceRange/.test(paint.hasPriceLine), 'أو من نطاق معروض (priceRange)');
ok(paint.disabledLine, 'الزرار بيتقفل: disabled = isAccept && !hasPrice');
ok(/مفيش سعر معروض بعد/.test(src), 'فيه سبب ظاهر للمستخدم (title)');

// ٢) مستحيل تتبعت موافقة من غير سعر
const iSend = src.indexOf("if (priceState) b.pricing_state =");
ok(iSend > 0, 'سطر إرسال pricing_state موجود');
const sendLine = iSend > 0 ? src.slice(iSend, src.indexOf('\n', iSend)) : '';
ok(/priceState === 'accepted' && !\(/.test(sendLine), 'الموافقة بتتحول لـneeds_quotes لو مفيش سعر');
ok(/needs_quotes/.test(sendLine), 'القيمة البديلة needs_quotes (مش accepted)');

// ٣) السيرفر لسه بيرفض accepted من غير سعر (الحماية الخلفية مااتلمستش)
const PS = require(path.join(ROOT, 'pricingstate'));
ok(PS.check({ pricing_state: 'accepted' }).ok === false, 'السيرفر: accepted من غير سعر ⇒ رفض');
ok(PS.check({ pricing_state: 'accepted', price_hint: 5000 }).ok === true, 'السيرفر: accepted مع سعر ⇒ مقبول (٢٠٠)');
ok(PS.check({ pricing_state: 'needs_quotes' }).ok === true, 'needs_quotes من غير سعر ⇒ مقبول');

console.log('\nPASS ' + pass + (fail ? ' · FAIL ' + fail : ''));
process.exit(fail ? 1 : 0);
