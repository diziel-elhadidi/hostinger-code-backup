// UI-119 — /agent-wa.html: «إرسال الطابور» بيبعت واتساب خارجي لكل الطابور بضغطة واحدة،
// و«أكّد الرقم» بيعتمد رقم طرف بضغطة — الاتنين من غير تأكيد ومن غير حماية من الضغط مرتين.
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const R = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

const s = R('agent-wa.html');

// 1) إرسال الطابور: تأكيد قبل النداء
const iFlush = s.indexOf("$('flush').onclick");
assert(iFlush > -1, 'UI-119: مفيش handler لإرسال الطابور');
const flushBlock = s.slice(iFlush, iFlush + 900);
assert(/window\.confirm\(/.test(flushBlock), 'UI-119: إرسال الطابور من غير تأكيد');
assert(flushBlock.indexOf('window.confirm') < flushBlock.indexOf("api('flush'"),
  'UI-119: التأكيد بعد النداء مش قبله');

// 2) قفل الزرار أثناء الإرسال + فتحه في finally
assert(/disabled = true/.test(flushBlock), 'UI-119: الزرار مش بيتقفل أثناء الإرسال');
assert(/if \(_fb\.disabled\) return;/.test(flushBlock), 'UI-119: مفيش حماية من الضغط مرتين');
assert(/finally \{ _fb\.disabled = false; \}/.test(s), 'UI-119: الزرار مش بيتفتح بعد الإرسال');

// 3) تأكيد رقم الطرف
const iVerify = s.indexOf('window.verifyParty');
assert(iVerify > -1, 'UI-119: مفيش verifyParty');
const verifyBlock = s.slice(iVerify, iVerify + 600);
assert(/window\.confirm\(/.test(verifyBlock), 'UI-119: تأكيد الرقم من غير سؤال');
assert(verifyBlock.indexOf('window.confirm') < verifyBlock.indexOf("api('verify'"),
  'UI-119: تأكيد الرقم بعد النداء');

console.log('ui-119-agent-wa-confirm: 7✓ 0✗');
