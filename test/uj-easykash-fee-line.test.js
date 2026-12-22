'use strict';
// ============================================================================
// FEE-KNOWN-AT-PAYMENT-IS-NOT-A-LINE-BEFORE — رسم إيزي كاش بيتحدد وقت الدفع
//   الفاتورة بتفضل بالمستحق، والدفعة بتتقسم: base على الفاتورة + fee بند منفصل.
//   (أ) مستحق 10000 ودفع 10150 -> مقبول، base=10000، fee=150 (مش 10150 على الفاتورة)
//   (ب) مستحق 10000 ودفع 10250 -> AMOUNT_MISMATCH والرسالة بتقول الفرق والمسموح
//   (ج) applyCallback بيرجّع base
//   node test/uj-easykash-fee-line.test.js
// ============================================================================
const crypto = require('node:crypto');
const path = require('node:path');
const EK = require(path.join(__dirname, '..', 'easykash'));
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } else console.log('✓ ' + l); };

const SECRET = 'test-secret';
function cb(amount, ref) {
  const p = { status: 'PAID', customerReference: ref || EK.milestoneRef(101, Object.keys(EK.MILESTONES)[0]), Amount: amount, easykashRef: 'EK-' + amount, PaymentMethod: 'card', ProductCode: 'P1' };
  p.signatureHash = crypto.createHmac('sha512', SECRET).update(EK.callbackBaseString(p), 'utf8').digest('hex');
  return p;
}
function store() { const rows = []; return { rows, has: (r) => rows.some((x) => x.ref === r), insert: (r) => rows.push(r) }; }

// (أ)
let st = store(), r = null, err = null;
try { r = EK.applyCallback({ payload: cb(10150), secret: SECRET, expectedAmount: 10000, store: st }); } catch (e) { err = e; }
ok(!err, '(أ) الدفعة اتقبلت', err && err.message);
ok(!!r && r.fee === 150, '(أ) الرسم 150 اتسجل لوحده', r && r.fee);
ok(!!r && r.base === 10000, '(أ) المستحق على الفاتورة فضل 10000 (مش 10150)', r && r.base);
ok(!!r && r.base + r.fee === 10150, '(أ) base + fee = المدفوع', r && (r.base + r.fee));
ok(st.rows.length === 1 && st.rows[0].amount === 10000 && st.rows[0].fee === 150, '(أ) صف الدفعة: مبلغ 10000 ورسم 150', st.rows[0] && { a: st.rows[0].amount, f: st.rows[0].fee });

// (ب)
st = store(); err = null;
try { EK.applyCallback({ payload: cb(10250), secret: SECRET, expectedAmount: 10000, store: st }); } catch (e) { err = e; }
ok(!!err && err.code === 'AMOUNT_MISMATCH', '(ب) 10250 مرفوض', err && err.code);
ok(!!err && /250/.test(String(err.message)) && /200/.test(String(err.message)), '(ب) الرسالة بتقول الفرق 250 والمسموح 200', err && err.message);
ok(st.rows.length === 0, '(ب) مفيش صف اتكتب');

// (ج)
ok(!!r && Object.prototype.hasOwnProperty.call(r, 'base'), '(ج) الرد بيرجّع base', r && Object.keys(r).join(','));

console.log('\n' + (fails ? 'FAILED: ' + fails : 'ALL PASS'));
process.exit(fails ? 1 : 0);
