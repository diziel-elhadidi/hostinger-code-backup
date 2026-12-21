'use strict';
// test/ownerconfirm.test.js — بند ٤٦٤: البوابة على قاعدة حقيقية في الذاكرة (node:sqlite).
// تشغيل: node test/ownerconfirm.test.js
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const createPayGate = require('../ownerconfirm');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('PASS ' + name); }
  catch (e) { fail++; console.log('FAIL ' + name + ' — ' + (e && e.message)); }
}

function fresh(settings) {
  const db = new DatabaseSync(':memory:');
  const audited = [];
  const gate = createPayGate({
    db,
    audit: (u, a, e, id, x) => audited.push({ u, a, e, id, x }),
    roles: ['admin', 'acc_mgr', 'fin_mgr'],
    settings: () => settings || {},
    now: () => '2026-12-17T05:00:00.000Z',
  });
  gate.ensure();
  return { db, gate, audited };
}

// ١) قرار محمد ١٨ ديسمبر (بعد التيست الأحمر): الشريحة هي التي تحدد الاعتماد — لا «كل مصروف للمالك».
t('1 · 49,999 حساب قديم = لا يحتاج تأكيدًا (داخل الشريحة)', () => {
  const { gate } = fresh({});
  const v = gate.evaluate({ entity: 'expenses', amount: 49999, requester: 'sara', account: { changedAt: '2026-01-01T00:00:00Z', accountNo: '111', lastUsedAccountNo: '111' } });
  assert.equal(v.needed, false);
});

// ٢) حدود سقف الشريحة: ١٠٠٬٠٠٠ لا يحتاج، ١٠٠٬٠٠١ يحتاج
t('2 · حدود السقف (١٠٠٬٠٠٠ / ١٠٠٬٠٠١)', () => {
  const { gate } = fresh({});
  assert.equal(gate.evaluate({ entity: 'expenses', amount: 100000, requester: 'sara' }).needed, false);
  const over = gate.evaluate({ entity: 'expenses', amount: 100001, requester: 'sara' });
  assert.equal(over.needed, true);
  assert.equal(over.reason, 'above_tier_ceiling');
});

// ٣) طلب + تأكيد من نفس المستخدم → مرفوض ومسجل
t('3 · نفس المستخدم يأكّد = مرفوض', () => {
  const { gate, audited } = fresh({});
  gate.request({ entity: 'client_transfers', entityId: 7, amount: 60000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  const r = gate.confirm({ entity: 'client_transfers', entityId: 7, user: 'sara', role: 'acc_mgr' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'same_as_requester');
  assert.ok(audited.some((a) => a.a === 'money_confirm_rejected'));
});

// ٤) مستخدم تاني معتمد → يعدي ويسجل
t('4 · مستخدم تاني معتمد = يعدي', () => {
  const { gate, audited } = fresh({});
  gate.request({ entity: 'settlements', entityId: 3, amount: 80000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  const r = gate.confirm({ entity: 'settlements', entityId: 3, user: 'rhab', role: 'fin_mgr', note: 'راجعت الحساب' });
  assert.equal(r.ok, true);
  assert.equal(gate.isConfirmed('settlements', 3), true);
  assert.ok(audited.some((a) => a.a === 'money_confirm_ok'));
});

// ٥) تأكيد مكرر → مرفوض
t('5 · تأكيد مكرر = مرفوض', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'settlements', entityId: 4, amount: 90000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  gate.confirm({ entity: 'settlements', entityId: 4, user: 'rhab', role: 'fin_mgr' });
  const again = gate.confirm({ entity: 'settlements', entityId: 4, user: 'admin1', role: 'admin' });
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already_confirmed');
});

// ٦) الموقّع الأول مش يأكّد تاني
t('6 · الموقّع الأول = مرفوض', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'settlements', entityId: 5, amount: 70000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  const r = gate.confirm({ entity: 'settlements', entityId: 5, user: 'owner1', role: 'admin', firstSigners: ['sara', 'owner1'] });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'same_as_signer');
});

// ٧) حساب جديد تحت السقف → محتاج (قاعدة الحساب الجديد باقية على التحويلات والمخالصات)
// 2026-12-18: الشريحة هي التي تحدد اعتماد المصروف، فالحساب الجديد يُختبر على حركة تحويل لا على مصروف.
t('7 · 10,000 على حساب جديد = محتاج (سبب الحساب)', () => {
  const { gate } = fresh({});
  const v = gate.evaluate({ entity: 'client_transfers', amount: 10000, requester: 'sara', account: { changedAt: '2026-12-16T00:00:00Z', accountNo: '222', lastUsedAccountNo: '111' } });
  assert.equal(v.needed, true);
  assert.equal(v.account_reason, 'account_new');
});

// ٨) سقف الشريحة العليا: فوقه تأكيد ثانٍ، وتحته لا (قرار محمد ١٨ ديسمبر بعد التيست الأحمر)
t('8 · فوق سقف الشريحة = محتاج، وتحته = لا', () => {
  const { gate } = fresh({});
  const hi = gate.evaluate({ entity: 'expenses', amount: 150000, requester: 'sara' });
  assert.equal(hi.needed, true);
  assert.equal(hi.reason, 'above_tier_ceiling');
  const lo = gate.evaluate({ entity: 'expenses', amount: 60000, requester: 'sara' });
  assert.equal(lo.needed, false);
  const off = fresh({ money_owner_confirm_above: 0 }).gate.evaluate({ entity: 'expenses', amount: 500000, requester: 'sara' });
  assert.equal(off.needed, false);
});

// ٩) نوع حركة غلط → بيرفض
t('9 · نوع حركة غلط = مرفوض', () => {
  const { gate } = fresh({});
  assert.throws(() => gate.request({ entity: 'payouts', entityId: 1, amount: 1 }), /نوع حركة غير معروف/);
});

// ١١) مصروف: المالك بس هو اللي يأكّد (OWNER)
t('11 · مصروف = المالك بس', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'expenses', entityId: 21, amount: 120000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  const acc = gate.confirm({ entity: 'expenses', entityId: 21, user: 'rhab', role: 'acc_mgr' });
  assert.equal(acc.ok, false);
  assert.equal(acc.reason, 'role');
  const own = gate.confirm({ entity: 'expenses', entityId: 21, user: 'elhadidi', role: 'admin' });
  assert.equal(own.ok, true);
});

// ١٢) عهدة: المالك بس
t('12 · عهدة = المالك بس', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'custody', entityId: 31, amount: 60000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  const own = gate.confirm({ entity: 'custody', entityId: 31, user: 'elhadidi', role: 'admin' });
  assert.equal(own.ok, true);
});

// ١٠) تأكيد على حركة مالهاش طلب → مرفوض
t('10 · تأكيد بلا طلب = مرفوض', () => {
  const { gate } = fresh({});
  const r = gate.confirm({ entity: 'client_transfers', entityId: 999, user: 'rhab', role: 'fin_mgr' });
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no_request');
});

// ١٣) إلغاء طلب التأكيد لما الحركة تترفض → الصف بيتشال والحركة تبقى من غير طلب
t('13 · إلغاء الطلب = الصف بيتشال', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'client_transfers', entityId: 41, amount: 60000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  assert.equal(gate.stateOf('client_transfers', 41).requested, true);
  const c = gate.cancel({ entity: 'client_transfers', entityId: 41, user: 'rhab', why: 'مرفوض — مبلغ مش مطابق' });
  assert.equal(c.ok, true);
  assert.equal(c.cancelled, true);
  assert.equal(gate.stateOf('client_transfers', 41).requested, false);
});

// ١٤) إلغاء طلب اتأكد بالفعل → مرفوض (تاريخ التأكيد مبيتشالش)
t('14 · إلغاء مؤكد = مرفوض', () => {
  const { gate } = fresh({});
  gate.request({ entity: 'client_transfers', entityId: 42, amount: 60000, cur: 'EGP', reason: 'above_threshold', requester: 'sara' });
  assert.equal(gate.confirm({ entity: 'client_transfers', entityId: 42, user: 'rhab', role: 'fin_mgr' }).ok, true);
  const c = gate.cancel({ entity: 'client_transfers', entityId: 42, user: 'elhadidi', why: 'تراجع' });
  assert.equal(c.ok, false);
  assert.equal(c.reason, 'already_confirmed');
  assert.equal(gate.isConfirmed('client_transfers', 42), true);
});

// ١٥) رسالة المالك: سطرين، فيهم المبلغ والجهة والسبب
t('15 · رسالة المالك سطرين', () => {
  const { gate } = fresh({});
  const m = gate.notice({ amount: 60000, cur: 'EGP', party: 'شركة النور', operation: 'OP-2026-001', reason: 'above_threshold', threshold: 50000 });
  assert.equal(m.lines.length, 2);
  assert.ok(m.title.indexOf('60,000.00') >= 0, m.title);
  assert.ok(m.title.indexOf('شركة النور') >= 0, m.title);
  assert.ok(m.lines[0].indexOf('OP-2026-001') >= 0, m.lines[0]);
  assert.ok(m.lines[1].indexOf('فوق سقف التأكيد') >= 0, m.lines[1]);
  assert.ok(m.lines[1].indexOf('50,000') >= 0, m.lines[1]);
});

// ١٦) سبب الحساب الجديد بيوصف نفسه
t('16 · رسالة الحساب الجديد', () => {
  const { gate } = fresh({});
  const m = gate.notice({ amount: 1000, party: 'عميل', reason: 'new_account' });
  assert.ok(m.lines[1].indexOf('الحساب البنكي جديد أو اتغيّر') >= 0, m.lines[1]);
});

console.log('\n' + pass + ' pass · ' + fail + ' fail');
process.exit(fail ? 1 : 0);
