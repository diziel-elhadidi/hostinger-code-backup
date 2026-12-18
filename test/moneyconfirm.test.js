'use strict';
// test/moneyconfirm.test.js — بند ٤٦٤: الحالات الثمانية المطلوبة للإقفال.
// تشغيل: node test/moneyconfirm.test.js   (مفيش قاعدة بيانات، مفيش شبكة)
const assert = require('node:assert');
const M = require('../moneyconfirm');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' — ' + (e && e.message)); }
}

// ١) ٤٩٬٩٩٩ على حساب قديم → يعدي زي اليوم
t('1 · 49,999 على حساب قديم = مش محتاج تأكيد', () => {
  const acc = M.isNewOrChangedAccount({ changedAt: '2026-01-01T00:00:00Z', accountNo: '111', lastUsedAccountNo: '111', now: '2026-12-17T00:00:00Z' });
  assert.equal(acc.isNew, false);
  const r = M.needsSecondConfirm({ amount: 49999, threshold: M.thresholdOf({}), isNewAccount: acc.isNew });
  assert.equal(r.needed, false);
});

// ٢) ٥٠٬٠٠٠ بالظبط → يتقفل (السقف شامل)
t('2 · 50,000 بالظبط = محتاج تأكيد (above_threshold)', () => {
  const r = M.needsSecondConfirm({ amount: 50000, threshold: M.thresholdOf({}), isNewAccount: false });
  assert.equal(r.needed, true);
  assert.equal(r.reason, 'above_threshold');
});

// ٣) نفس المستخدم يحاول يأكّد تاني → مرفوض
t('3 · نفس المستخدم = مرفوض', () => {
  const r = M.mayConfirm({ confirmer: 'sara', role: 'acc_mgr', requester: 'sara', firstSigners: [], approveRoles: ['admin', 'acc_mgr', 'fin_mgr'] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'same_as_requester');
});

// ٤) مستخدم تاني بدور معتمد → يعدي
t('4 · مستخدم تاني بدور معتمد = يعدي', () => {
  const r = M.mayConfirm({ confirmer: 'rhab', role: 'fin_mgr', requester: 'sara', firstSigners: ['sara'], approveRoles: ['admin', 'acc_mgr', 'fin_mgr'] });
  assert.equal(r.ok, true);
});

// ٥) ١٠٬٠٠٠ على حساب اتعمل النهاردة → يتقفل
t('5 · 10,000 على حساب جديد = محتاج تأكيد', () => {
  const acc = M.isNewOrChangedAccount({ changedAt: '2026-12-16T00:00:00Z', accountNo: '222', lastUsedAccountNo: '111', now: '2026-12-17T00:00:00Z', days: 7 });
  assert.equal(acc.isNew, true);
  const r = M.needsSecondConfirm({ amount: 10000, threshold: 50000, isNewAccount: acc.isNew });
  assert.equal(r.needed, true);
  assert.equal(r.reason, 'new_account');
});

// ٦) مخالصة ٦٠٬٠٠٠ بعد توقيع الطرفين → محتاجة تأكيد (مش «مخالصة» على طول)
t('6 · 60,000 = محتاج تأكيد قبل ما تبقى مخالصة', () => {
  const r = M.needsSecondConfirm({ amount: 60000, threshold: 50000, isNewAccount: false });
  assert.equal(r.needed, true);
});

// ٧) اللي وقّع أول مرة مش يأكّد تاني
t('7 · الموقّع الأول = مرفوض', () => {
  const r = M.mayConfirm({ confirmer: 'owner1', role: 'admin', requester: 'sara', firstSigners: ['owner1', 'agent1'], approveRoles: ['admin', 'acc_mgr', 'fin_mgr'] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'same_as_signer');
});

// ٨) السقف = 0 → كله يعدي (البند مقفول بالإعداد)
t('8 · threshold = 0 = كله يعدي', () => {
  const thr = M.thresholdOf({ money_confirm_threshold: 0 });
  assert.equal(thr, 0);
  const r = M.needsSecondConfirm({ amount: 500000, threshold: thr, isNewAccount: false });
  assert.equal(r.needed, false);
});

// ٩) دور مش مالي → مرفوض
t('9 · دور مش معتمد = مرفوض', () => {
  const r = M.mayConfirm({ confirmer: 'ops1', role: 'operations', requester: 'sara', firstSigners: [], approveRoles: ['admin', 'acc_mgr', 'fin_mgr'] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'role');
});

// ١٠) فوق السقف + حساب جديد = السببين
t('10 · فوق السقف وحساب جديد = both', () => {
  const r = M.needsSecondConfirm({ amount: 75000, threshold: 50000, isNewAccount: true });
  assert.equal(r.reason, 'both');
});

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
