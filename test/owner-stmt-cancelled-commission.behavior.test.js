'use strict';
// ============================================================================
// test/owner-stmt-cancelled-commission.behavior.test.js
// OWNER-STMT-CANCELLED-COMMISSION — كشف حساب المالك
//   العيب: partneracct.buildLines بتاخد **كل** نقلات عربية المالك من غير فلتر حالة،
//   فالنقلة الملغاة («ملغاة») بتطلع سطر في كشف المالك بمستحق/تحت التسوية (sinv/samt)
//   — يعني المالك يشوف فلوس مستحقة على نقلة اتلغت، والرصيد يطلع أكبر من الحقيقة.
//   القيمة اللي بتتقاس: سطور الكشف ومجاميعها (due / pending / balance) اللي المالك بيقراها.
//   node test/owner-stmt-cancelled-commission.behavior.test.js
// ============================================================================
let fails = 0, passes = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x ? ' — ' + x : '')); } else { passes++; console.log('✓ ' + l); } };
const same = (g, w, l) => ok(Math.abs(+g - +w) < 0.01, l, `متوقع ${w} · طلع ${g}`);
const stub = (rel, ex) => { const p = require.resolve(rel); require.cache[p] = { id: p, filename: p, loaded: true, exports: ex }; };

const OPS = [
  // نقلة سليمة: المالك هو المورد — مستحق ١٠٬٠٠٠ ومدفوع ٥٬٠٠٠
  { code: 'OP-A', truck: 'T-1', supplier: 'OW-1', status: 'تم التسليم', start_date: '2026-12-10', s_cur: 'جنيه', samt: 5000, sinv: 10000, _spay: true, _pod: 1 },
  // نقلة **ملغاة**: نفس المالك مورد عليها — لازم ماتطلعش في الكشف خالص
  { code: 'OP-B', truck: 'T-1', supplier: 'OW-1', status: 'ملغاة', start_date: '2026-12-12', s_cur: 'جنيه', samt: 0, sinv: 7000, _spay: false, _pod: 0 },
];

stub('../db', { db: { prepare: () => ({ get: () => null, all: () => [], run: () => ({}) }), exec: () => {} }, isTestVal: () => false, noTest: () => '', getRow: () => ({ name: 'مالك' }) });
stub('../compute', { BASE: 'جنيه', computeAll: () => ({ R: { operations: OPS, offers: [], ledger: [] }, today: '2026-12-27' }) });
stub('../linking', { ownerTruckSet: () => new Set(['T-1']), ownerTruckLinks: () => [] });
stub('../agentcomm', { ofOperation: () => null });

const PA = require('../partneracct');
const { lines } = PA.buildLines({ owner: 'OW-1', trucks: ['T-1'], manager: false, as: 'owner', showTest: false });
const lineOf = (code) => lines.find((l) => l.operation === code);

ok(!!lineOf('OP-A'), 'OWNER-STMT: النقلة السليمة ليها سطر في كشف المالك');
const cancelled = lineOf('OP-B');
ok(!cancelled || ((+cancelled.due || 0) === 0 && (+cancelled.pending_due || 0) === 0), 'OWNER-STMT: النقلة الملغاة مش بتضيف مستحق على المالك', cancelled ? `due=${cancelled.due} pending=${cancelled.pending_due}` : 'no line');

const tot = (PA.totalsOf ? PA.totalsOf(lines) : [])[0] || { due: 0, paid: 0, balance: 0, pending: 0 };
same(tot.due, 10000, 'OWNER-STMT: إجمالي المستحق في الكشف = النقلة السليمة بس (١٠٬٠٠٠)');
same(tot.pending, 0, 'OWNER-STMT: مفيش «تحت التسوية» من نقلة ملغاة (٠)');
same(tot.balance, 5000, 'OWNER-STMT: رصيد المالك = ١٠٬٠٠٠ − ٥٬٠٠٠ (مش زايد ٧٬٠٠٠ ملغاة)');

console.log('\n' + (fails ? 'FAILED: ' + fails + ' فشل · ' + passes + ' نجح' : 'PASSED: ' + passes + ' فحص'));
process.exit(fails ? 1 : 0);
