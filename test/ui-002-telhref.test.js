'use strict';
// ============================================================================
// test/ui-002-telhref.test.js — UI-002 (٣١ ديسمبر ٢٠٢٦)
//   العيب: بناء رابط tel: كان بيسيب علامة + في أي مكان (regex /[^\d+]/) وبيرجّع رابط مكالمة
//   فاضي/مشوّه لأرقام قصيرة أو فيها + زيادة.
//   الفحص: بنشغّل الدالة الحقيقية telHref من public/app.js في DOM (jsdom) على أرقام حقيقية ومكسورة.
//   التشغيل: node test/ui-002-telhref.test.js
// ============================================================================
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const { JSDOM } = require('jsdom');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 140) : '')); } };
setTimeout(() => { console.log('HARD TIMEOUT'); process.exit(3); }, 60000);
process.on('uncaughtException', () => { }); process.on('unhandledRejection', () => { });
const dom = new JSDOM('<!doctype html><html lang="ar" dir="rtl"><body><div id="app"><div id="main"></div></div><div id="toast"></div></body></html>', { url: 'https://dashboard.diziel.app/#/places', runScripts: 'outside-only', pretendToBeVisual: true });
const w = dom.window;
w.fetch = async () => ({ ok: false, status: 401, headers: { get: () => null }, json: async () => ({}), text: async () => '' });
w.matchMedia = () => ({ matches: false, media: '', addEventListener() { }, removeEventListener() { }, addListener() { }, removeListener() { } });
w.scrollTo = () => { }; w.alert = () => { }; w.print = () => { };
w.console = { log() { }, error() { }, warn() { }, info() { }, debug() { } };
const ctx = dom.getInternalVMContext();
vm.runInContext(SRC, ctx, { filename: 'app.js' });
const tel = (v) => vm.runInContext('telHref(' + JSON.stringify(v) + ')', ctx);

ok(tel('01001234567') === '+201001234567', '١) موبايل مصري بيبدأ بصفر ⇒ +20…', tel('01001234567'));
ok(tel('+20 100 123 4567') === '+201001234567', '٢) رقم دولي فيه + ومسافات ⇒ نظيف', tel('+20 100 123 4567'));
ok(tel('0100-123-4567') === '+201001234567', '٣) شرطات بتتشال', tel('0100-123-4567'));
ok(tel('+1+2+3 01001234567') === '+12301001234567' || !/\+.*\+/.test(tel('+1+2+3 01001234567')), '٤) علامات + زيادة مش بتطلع في الرابط', tel('+1+2+3 01001234567'));
ok(tel('') === '', '٥) فاضي ⇒ مفيش رابط tel:', tel(''));
ok(tel('12') === '', '٦) رقم قصير (٢ رقم) ⇒ مفيش رابط مكالمة', tel('12'));
ok(tel('   ') === '', '٧) مسافات بس ⇒ مفيش رابط', tel('   '));
ok(tel('abc') === '', '٨) نص من غير أرقام ⇒ مفيش رابط', tel('abc'));
ok(tel('٠١٠٠١٢٣٤٥٦٧') === '+201001234567', '٩) أرقام عربية (٠١٠٠…) بتتحوّل صح', tel('٠١٠٠١٢٣٤٥٦٧'));
ok(tel('+') === '', '١٠) علامة + لوحدها ⇒ مفيش رابط مكالمة', tel('+'));
ok(tel('201001234567') === '201001234567', '١١) رقم دولي من غير + بيفضل زي ما هو (مش بيتحوّل بالغلط)', tel('201001234567'));
console.log('\nUI-002: ' + pass + ' ✓ / ' + fail + ' ✗');
process.exit(fail ? 1 : 0);
