'use strict';
// CREDIT-STATUS-EVERYWHERE — credit_status في ٩ مواضع + تنبيه التجاوز + خصم ٢٥ من تقييم الدفع.
const N = require('./_named')('CREDIT-STATUS-EVERYWHERE');
const H = require('./_evharness').boot('g3a-crstat');
const fs = require('node:fs'), path = require('node:path');
const ROOT = path.join(__dirname, '..');
(async () => {
  H.ins('parties', { code: 'CD-CR', name: 'عميل متجاوز', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', credit_limit: 1000, balance: 9000 });
  H.ins('offers', { code: 'OF-CR', date: '2026-11-01', client: 'CD-CR', from_place: 'أ', to_place: 'ب', status: 'تم الاتفاق', approval: 'معتمد', price: 9000 });
  H.ins('operations', { code: 'OP-CR', offer: 'OF-CR', status: 'تم التسليم', start_date: '2026-11-02', approval: 'معتمد', c_rate: 9000, calc: 'بالنقلة (مبلغ مقطوع)', created_at: H.D.now() });
  try { H.D.db.prepare("INSERT INTO invoices(invoice_no,party_code,party_name,issue_date,due_date,total,currency,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)").run('INV-CR-1', 'CD-CR', 'عميل متجاوز', '2026-11-01', '2026-11-15', 9000, 'EGP', 'صادرة', H.D.now()); } catch (e) { console.log('INV_ERR', e.message); }
  H.D.bump && H.D.bump();
  const K = require('../compute');
  let R = null; try { R = K.computeAll(); } catch (e) { R = null; }
  N.ok(!!R, 'computeAll اشتغل');
  if (R) {
    // ٢٨ ديسمبر ٢٠٢٦: computeAll بيرجّع {S, today, R, maps, ...} — الصفوف في R.R مش في R مباشرة (التيست كان بيقرا غلط)
    const RP = (R.R || R);
    const p = (RP.parties || []).find((x) => String(x.code) === 'CD-CR');
    N.ok(!!p && !!p.credit_status, 'credit_status محسوب على العميل', p && p.credit_status);
    N.ok(!!p && p.credit_status === 'تجاوز الحد', 'تجاوز الحد بيتقرا «تجاوز الحد»', p && p.credit_status);
    // ٢٨ ديسمبر ٢٠٢٦: المؤشر اسمه over_credit وجوه finance اللي بيرجّعه dashboard() — مش في kpi ولا في R مباشرة
    let FIN = RP.finance || R.finance || {};
    if (!Object.keys(FIN).length) { try { FIN = (require('../compute').dashboard(RP) || {}).finance || {}; } catch (e) { FIN = {}; } }
    N.ok(Number(FIN.over_credit || 0) > 0, 'تنبيه التجاوز في مؤشرات اللوحة', FIN.over_credit);
  }
  const CSRC = fs.readFileSync(path.join(ROOT, 'compute.js'), 'utf8');
  N.ok(/- 25/.test(CSRC), 'خصم ٢٥ من تقييم الدفع عند التجاوز');
  N.ok((CSRC.match(/credit_status/g) || []).length >= 9, 'credit_status مستعمل في ٩ مواضع على الأقل', (CSRC.match(/credit_status/g) || []).length);
  const KA = fs.readFileSync(path.join(ROOT, 'keyaccounts.js'), 'utf8');
  const CSc = fs.readFileSync(path.join(ROOT, 'creditscore.js'), 'utf8');
  N.ok(/credit_status/.test(KA), 'keyaccounts بيقرا credit_status');
  N.ok(/credit_status/.test(CSc), 'creditscore بيقرا credit_status');
  N.done();
})();
