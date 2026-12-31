'use strict';
// ============================================================================
// test/barrier-CLIENT-WALLET-ACCOUNTING.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   البند: «كل حركة محفظة ليها قيد مزدوج (التزام على ديزل مقابل النقد/البنك)، وبتظهر في
//   كشف العميل كسطر مستقل، وبتتسوى مع كشف البنك. ومفيش رصيد محفظة بيتحسب مرتين».
//   الفحص: شحن محفظة حقيقي عبر clientwallet → قيد يومية متوازن + حساب بنكي حسب طريقة الشحن
//   + الالتزام 1130 على الطرف، والرصيد المتاح = مصدر واحد (client_credits).
//   node test/barrier-CLIENT-WALLET-ACCOUNTING.test.js
// ============================================================================
const B = require('./_barrier').boot('client-wallet-accounting');
const T = require('./_barrier').harness('CLIENT-WALLET-ACCOUNTING');
const CW = require('../clientwallet');
const INV = require('../invoices');
const GL = require('../gl');

const party = B.ins('parties', { code: 'CD-W1', name: 'عميل محفظة', type: 'عميل مباشر', status: 'نشط' });
const acc = { id: 9, username: 'acc1', role: 'accountant' };

const req = CW.topupCreate(acc, 'CD-W1', { amount: 5000, method: 'تحويل بنكي', ref_no: 'TRX-1' });
T.ok(!!req && !!req.topup, 'طلب شحن اتعمل', req);
const dec = CW.topupDecide(acc, req.topup.id, true, 'وصلت');
T.ok(dec && dec.ok && dec.status === 'مؤكد', 'الشحن اتأكد', dec);

const move = B.D.db.prepare("SELECT * FROM wallet_moves WHERE party_code='CD-W1' ORDER BY id DESC LIMIT 1").get();
T.ok(!!move && move.direction === 'in' && Math.abs(move.amount - 5000) < 0.01, 'حركة محفظة داخلية بـ٥٠٠٠', move);

GL.ensure();
const je = B.D.db.prepare("SELECT * FROM gl_entries WHERE source='manual' AND memo LIKE '%شحن محفظة%' ORDER BY id DESC LIMIT 1").get();
T.ok(!!je, 'اتعمل قيد يومية لحركة الشحن', je);
if (je) {
  const lines = B.D.db.prepare('SELECT * FROM gl_lines WHERE entry_id=? ORDER BY seq').all(je.id);
  T.ok(lines.length === 2, 'القيد مزدوج (سطرين)', lines.length);
  const dr = lines.reduce((a, l) => a + Number(l.debit || 0), 0), cr = lines.reduce((a, l) => a + Number(l.credit || 0), 0);
  T.ok(Math.abs(dr - cr) < 0.01 && dr > 0, 'القيد متوازن (مدين = دائن = ٥٠٠٠)', { dr, cr });
  const bank = lines.find((l) => l.account_code === '1020');
  T.ok(!!bank && Math.abs(Number(bank.debit) - 5000) < 0.01, 'مدين على حساب التحويل البنكي 1020 (بيتسوى مع كشف البنك)', lines.map(l => [l.account_code, l.debit, l.credit]));
  const liab = lines.find((l) => l.account_code === '1130');
  T.ok(!!liab && Math.abs(Number(liab.credit) - 5000) < 0.01 && liab.party_code === 'CD-W1', 'دائن على التزام المحفظة 1130 على الطرف', liab);
}

// مفيش رصيد محفظة بيتحسب مرتين: المتاح = creditOf من client_credits بس
const bal = CW.balance('CD-W1');
T.ok(Math.abs(bal.available - INV.creditOf('CD-W1', 'جنيه')) < 0.01, 'المتاح في المحفظة = نفس رقم الفواتير (مصدر واحد)', { avail: bal.available, credit: INV.creditOf('CD-W1', 'جنيه') });
T.ok(Math.abs(bal.available - 5000) < 0.01, 'المتاح ٥٠٠٠ مرة واحدة', bal.available);
T.done();
