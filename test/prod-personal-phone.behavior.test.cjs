'use strict';
// ============================================================================
// PROD-PERSONAL-PHONE — بلوك التليفون بيتشال بالكامل لما مفيش رقم شركة
//   العيب: الصفحات القانونية كانت بتطلع بعلامات القالب خام للزائر
//   («__PHONE_BLOCK_OPEN__تليفون: __PHONE____PHONE_BLOCK_CLOSE__») — يعني رقم
//   شخصي في القالب ومكانه فاضي على الصفحة.
//   القياس سلوكي: ناتج legaladdr.fill بالحرف — العلامات مش بتوصل للزائر،
//   والبلوك بيرجع كامل لو فيه رقم.
//   الإصلاح: 61ccbd40 · الأب: 61ccbd40^
//   node test/prod-personal-phone.behavior.test.cjs
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('phonetpl-');
const L = require('../legaladdr');
let pass = 0, fail = 0;
const CODE = 'PROD-PERSONAL-PHONE';
const ok = (l, c, x) => {
  if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); }
  else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + String(typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 240) : '')); }
};
const TPL = '<footer><p>__PHONE_BLOCK_OPEN__تليفون: __PHONE____PHONE_BLOCK_CLOSE__ · البريد: info@diziel.com</p></footer>';
try {
  const out = L.fill(TPL, '', '');
  ok('علامات القالب مش بتوصل للزائر', !/__PHONE_BLOCK_OPEN__|__PHONE_BLOCK_CLOSE__|__PHONE__/.test(out), out);
  ok('وكلمة «تليفون:» مش سايبة بلوك فاضي', !/تليفون:\s*·/.test(out), out);
  ok('والبريد لسه ظاهر', /info@diziel\.com/.test(out), out);
  const withPhone = L.fill(TPL, '', '0223456789');
  ok('ولو فيه رقم شركة، البلوك بيرجع بالرقم', /تليفون: 0223456789/.test(withPhone) && !/__PHONE/.test(withPhone), withPhone);
} catch (e) { ok('legaladdr.fill بتشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
