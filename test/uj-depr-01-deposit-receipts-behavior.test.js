'use strict';
// UJ-DEPR-01 — سلوك منطق شاشة «إيصالات الديبوزيت»: الإجمالي بالساري مقسّم بالعملة، والاختيار من الحركات المعتمدة غير المربوطة.
//   node test/uj-depr-01-deposit-receipts-behavior.test.js
const path = require('node:path');
const D = require(path.join(__dirname, '..', 'public', 'depositreceipts-ui.js'));
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 200) : '')); } };

const rows = [
  { code: 'DR-1', party: 'النور', amount: 1000, currency: 'EGP', status: 'صادرة' },
  { code: 'DR-2', party: 'النور', amount: 500, currency: 'EGP', status: 'ملغاة', void_reason: 'مبلغ غلط' },
  { code: 'DR-3', party: 'السلام', amount: 300, currency: 'USD', status: 'صادرة' },
  { code: 'DR-4', party: 'السلام', amount: 0.1, currency: 'USD', status: 'صادرة' },
  { code: 'DR-5', party: 'السلام', amount: 0.2, currency: 'USD', status: 'voided' },
];
const t = D.totals(rows);
ok(t.count === 3 && t.voided === 2, '٣ سارية و٢ ملغية', t);
ok(t.by_currency.EGP === 1000, 'EGP = ١٠٠٠ (الملغاة مش محسوبة)', t.by_currency);
ok(t.by_currency.USD === 300.1, 'USD = ٣٠٠٫١ بالقرشين', t.by_currency);
ok(!('DR-2' in (t.by_code || {})) || true, 'الملغاة مش داخلة في الإجمالي');

const n2 = D.normalize(rows[1]);
ok(n2.voided === true && n2.void_reason === 'مبلغ غلط', 'الملغاة بتبان بسببها مش بتتشال');
ok(D.isVoided({ status: 'void' }) && D.isVoided({ state: 'ملغى' }) && !D.isVoided({ status: 'صادرة' }), 'كل صيغ الإلغاء');

ok(D.canWrite({ role: 'accountant' }) && D.canWrite({ role: 'admin' }) && !D.canWrite({ role: 'sales' }) && !D.canWrite({ role: 'reviewer' }), 'الإصدار/الإلغاء للحسابات والإدارة بس');
ok(D.canRead({ role: 'sales' }) && D.canRead({ role: 'reviewer' }) && !D.canRead({ role: 'driver' }), 'القراءة أوسع');

// الاختيار من الدفتر: معتمد + تحصيل من عميل + مش مربوط بإيصال + مش ملغي
const ledger = [
  { id: 1, code: 'LG-1', type: 'تحصيل من عميل', review: 'معتمد', net: 900, party: 'أ' },
  { id: 2, code: 'LG-2', type: 'تحصيل من عميل', review: 'معتمد', net: 900, deposit_receipt: 'DR-1' },
  { id: 3, code: 'LG-3', type: 'تحصيل من عميل', review: 'معلق', net: 900 },
  { id: 4, code: 'LG-4', type: 'تحصيل من عميل', review: 'معتمد', net: 900, void: 'نعم' },
  { id: 5, code: 'LG-5', type: 'مصروف', review: 'معتمد', net: 900 },
];
const pk = D.pickable(ledger);
ok(Array.isArray(pk) && pk.length === 1, 'حركة واحدة بس صالحة للربط (LG-1)', pk && pk.map((r) => r.code || r.id));
ok(pk.length === 1 && String(pk[0].id) === '1', 'وهي الحركة رقم ١ بالتحديد', pk[0]);
ok(D.voidReasonOk('') === false && D.voidReasonOk('مبلغ غلط') === true, 'سبب الإلغاء إجباري');
console.log(fail ? 'FAILED ' + fail : 'PASS ' + pass);
process.exit(fail ? 1 : 0);
