'use strict';
// ============================================================================
// EASYCASH-FEE-NOT-A-LINE — رسم المزود سطر في كشف العميل بأثر صفر
//   قرار محمد ٢٥ ديسمبر: الرسم pass-through — سطر في كشف العميل بمبلغ الرسم،
//   invoice/payment = null، ومن غير أي قيد في الدفتر (مش بيحرّك الرصيد).
//   الإصلاح: af7c172b · الأب: 12b4a005
// ============================================================================
process.env.DATA_DIR = process.env.DATA_DIR || require('./_drill').mk('ecfee-');
const D = require('../db');
const C = require('../compute');
let pass = 0, fail = 0;
const CODE = 'EASYCASH-FEE-NOT-A-LINE';
const ok = (l, c, x) => { if (c) { pass++; console.log('✓ ok ' + CODE + ': ' + l); } else { fail++; console.log('✗ x ' + CODE + ': ' + l + (x !== undefined ? ' — ' + JSON.stringify(x).slice(0, 240) : '')); } };
try {
  D.db.prepare("INSERT INTO parties (code,name,type,status,phone) VALUES ('PT-EC1','عميل الرسم','عميل مباشر','نشط','01000007777')").run();
  D.db.prepare("INSERT INTO offers (code,client,status,approval,date,from_place,to_place) VALUES ('OF-EC1','PT-EC1','تم الاتفاق','معتمد','2026-12-20','القاهرة','أسيوط')").run();
  D.db.prepare("INSERT INTO operations (code,offer,status,approval,start_date,c_cur,c_rate,tons) VALUES ('OP-EC1','OF-EC1','تم التسليم','معتمد','2026-12-20','EGP',1000,10)").run();
  const b = D.db.prepare("INSERT INTO bols (bol_no,seal_no,verify_code,op_code,status,version,snapshot,issued_by,issued_at) VALUES ('BOL-EC1','SEAL-1','1234','OP-EC1','صادرة',1,'{}','qa','2026-12-21')").run();
  const bolId = Number(b.lastInsertRowid);
  D.db.prepare("INSERT INTO bol_payments (bol_id,operation,amount,cur,paid_at,status,fee,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,?)").run(bolId, 'OP-EC1', 5000, 'EGP', '2026-12-21', 'مدفوعة', 50, 'qa', '2026-12-21');
  const st = C.statement('PT-EC1', 'EGP');
  ok('كشف العميل اتعمل', !!st && Array.isArray(st.lines), st && Object.keys(st).slice(0, 6));
  const rows = (st && st.lines) || [];
  ok('الرسم ظاهر في ملخص المزود (provider_fees.total = ٥٠)', +(st && st.provider_fees && st.provider_fees.total) === 50 && st.provider_fees.journal_entry === false, st && st.provider_fees);
  const fee = rows.filter((r) => Math.abs(+r.total - 50) < 0.01 && String(r.type || '').indexOf('رسم') >= 0);
  ok('فيه سطر رسم بمبلغ ٥٠', fee.length === 1, rows.map((r) => ({ t: r.type, total: r.total })).slice(0, 6));
  ok('والسطر من غير فاتورة ولا تحصيل (أثر صفر)', fee.length === 1 && !fee[0].invoice && !fee[0].payment, fee[0] && { inv: fee[0].invoice, pay: fee[0].payment });
  const led = D.db.prepare("SELECT COUNT(*) n FROM ledger WHERE notes LIKE '%رسم%' OR type LIKE '%رسم%'").get() || {};
  ok('ومفيش قيد في الدفتر للرسم', +led.n === 0, led.n);
} catch (e) { ok('السيناريو كامل بيشتغل', false, (e && e.message) || String(e)); }
console.log((fail ? 'FAILED ' : 'PASSED ') + pass + '/' + (pass + fail));
process.exit(fail ? 1 : 0);
