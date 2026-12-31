'use strict';
// ============================================================================
// test/DEF-174-188-wallet-family.test.cjs — عيلة «المحفظة» (٣١ ديسمبر ٢٠٢٦)
//   الشيت كان كاتب على كل بنود المحفظة «مفيش كود للبند — محتاج بناء».
//   wallet.js + walletrules.js مبنيين بقرار محمد ٣١/١٢ — التيست ده بيقيس العناصر.
//   DEF-179 بند أب (٧ أبناء) · DEF-174 القنوات · DEF-176 محفظة العربية
//   DEF-181 دفتر واحد لكل محفظة · DEF-184 أنواع الأطراف · DEF-188 قواعد الثبات
// ============================================================================
const H = require('./_evharness').boot('wallet-family');
const W = require('../wallet');
const WR = require('../walletrules');

(async () => {
  // ---------- DEF-174: قنوات المحفظة ----------
  H.ok(['cash', 'bank', 'instapay', 'ewallet'].every((k) => !!W.CHANNELS[k]), 'DEF-174: أربع قنوات معرّفة (كاش · بنكي · إنستاباي · محفظة إلكترونية)', JSON.stringify(W.CHANNELS));
  const wr = WR.get ? WR.get() : (WR.DEFAULTS || {});
  const methods = (wr.wallet && wr.wallet.methods) || [];
  H.ok(methods.length > 0 && !methods.some((m) => /فيزا|visa|card/i.test(String(m))), 'DEF-174: طرق الشحن من الإعدادات ومفيش فيزا', JSON.stringify(methods));

  // ---------- DEF-176 + DEF-184: أنواع الأطراف ومحفظة العربية ----------
  H.ok(W.OWNER_TYPES.includes('truck'), 'DEF-176: العربية نوع صاحب محفظة (truck) في نفس الموديول', JSON.stringify(W.OWNER_TYPES));
  const types = ['client', 'agent', 'owner', 'supplier', 'driver', 'truck'];
  H.ok(types.every((t) => !!W.PARTY_GL[t]), 'DEF-184: لكل نوع طرف حساب مستقل في الدليل', JSON.stringify(W.PARTY_GL));
  H.ok(new Set(Object.values(W.PARTY_GL)).size === Object.keys(W.PARTY_GL).length, 'DEF-184: الحسابات مختلفة (مفيش نوعين على نفس الحساب)', JSON.stringify(W.PARTY_GL));

  // ---------- DEF-181: دفتر واحد — الرصيد مشتق ----------
  const cols = H.D.db.prepare('PRAGMA table_info(wallet_accounts)').all().map((c) => c.name);
  H.ok(!cols.includes('balance'), 'DEF-181: مفيش عمود رصيد مخزّن على المحفظة (مصدر واحد للأرقام)', cols.join(','));
  const acc = W.account('truck', 'TK-W1', { currency: 'جنيه', by: 'test' });
  H.ok(!!acc && !!acc.id, 'DEF-181: محفظة العربية بتتعمل', JSON.stringify(acc && { id: acc.id, type: acc.owner_type }));
  W.post(acc.id, { direction: 'in', amount: 1000, channel: 'cash', status: 'approved', ref_type: 'شحن', by: 'test' });
  H.ok(W.balance(acc.id) === 1000, 'DEF-181: الرصيد محسوب من الحركات (١٠٠٠ بعد شحن ١٠٠٠)', W.balance(acc.id));
  W.post(acc.id, { direction: 'out', amount: 250, channel: 'cash', status: 'approved', ref_type: 'فاتورة', by: 'test' });
  H.ok(W.balance(acc.id) === 750, 'DEF-181: الرصيد اتخصم من نفس الدفتر (٧٥٠)', W.balance(acc.id));

  // ---------- DEF-188: قواعد الثبات ----------
  H.ok(typeof W.invariants === 'function', 'DEF-188: دالة فحص قواعد الثبات موجودة', typeof W.invariants);
  let neg = null;
  try { W.post(acc.id, { direction: 'out', amount: 5000, channel: 'cash', status: 'approved', ref_type: 'فاتورة', by: 'test' }); } catch (e) { neg = e; }
  H.ok(!!neg, 'DEF-188: الرصيد السالب مرفوض افتراضيًا (سحب أكبر من الرصيد)', neg ? String(neg.message).slice(0, 80) : 'عدّى!');
  const inv = W.invariants();
  H.ok(inv && Array.isArray(inv.violations), 'DEF-188: الفحص بيرجّع قايمة مخالفات', JSON.stringify(inv && { wallets: inv.wallets, entries: inv.entries, v: (inv.violations || []).length }));
  H.ok(!(inv.violations || []).some((v) => v.wallet === acc.id && v.rule === 'SUM_EQUALS_BALANCE'), 'DEF-188: المجموع = الرصيد على محفظتنا (مفيش تعارض)', JSON.stringify((inv.violations || []).filter((v) => v.wallet === acc.id)));

  // ---------- DEF-179: البند الأب — أبناؤه كلهم في نفس الموديول ----------
  const kids = { CHANNELS: !!W.CHANNELS, TRUCK: W.OWNER_TYPES.includes('truck'), SINGLE_LEDGER: !cols.includes('balance'), PARTY_TYPES: Object.keys(W.PARTY_GL).length === 6, INVARIANTS: typeof W.invariants === 'function' };
  H.ok(Object.values(kids).every(Boolean), 'DEF-179: البند الأب — أبناؤه (قنوات · عربية · دفتر واحد · أنواع أطراف · ثبات) موجودين', JSON.stringify(kids));

  H.done();
})().catch((e) => { console.error('FAIL', (e && e.stack) || e); process.exit(1); });
