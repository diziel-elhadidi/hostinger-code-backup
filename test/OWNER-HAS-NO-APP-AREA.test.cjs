// OWNER-HAS-NO-APP-AREA (قرار محمد ١ يناير ٢٠٢٧ — الخيار ١): المالك منطقة معروفة بتطبيق.
// قبل: المالك (PARTY_OWNER_INDIV) كان بيتحسب supplier — مفيش منطقة owner أصلًا، فالدخول من
// تطبيق الشريك بيرجع «هذا الحساب ليس على هذا التطبيق».
const H = require('./_evharness').boot('OWNER-HAS-NO-APP-AREA');
const assert = require('assert');

// المنطقة معروفة
const SRC = require('fs').readFileSync(require('path').join(__dirname, '..', 'server.js'), 'utf8');
assert.ok(/KNOWN_AREAS = \[[^\]]*'owner'/.test(SRC), "owner' بقى في KNOWN_AREAS");
assert.ok(/k === 'owner'/.test(SRC) && /home: 'owner'/.test(SRC), 'acctArea بيرجع home: owner للمالك');

// سلوك الحارس على مسار حقيقي: المالك بيدخل تطبيق الشريك (owner) ومايتقفلش
const STG = require('../statuses');
H.ins('parties', { code: 'OW-1', name: 'مالك عربية', type: 'مالك فرد', status: 'نشط', approval: 'معتمد', is_test: 0 });
const owner = { role: require('../portal').ROLE, party: 'OW-1', username: 'owner_party_1', id: 1 };
// نتحقق من الحارس نفسه (نفس الدالة اللي المسار بينده عليها)
const area = require('../server').acctArea(owner);
{
  assert.ok(area.ok.indexOf('owner') >= 0, 'المالك مسموح في منطقة owner — ' + JSON.stringify(area.ok));
  assert.ok(area.ok.indexOf('staff') < 0, 'المالك مش مسموح في منطقة staff');
  assert.ok(area.ok.indexOf('supplier') >= 0, 'ويفضل مسموح على منطقة الشريك القديمة (ماكسرناش اللي شغال)');
  assert.strictEqual(area.home, 'owner', 'home المالك = owner');
}
console.log('OWNER-HAS-NO-APP-AREA PASS');
