'use strict';
// ============================================================================
// test/fuel-wallet-balance-decrement.behavior.test.js
//   FUEL-WALLET-BALANCE-DECREMENT — التعبئة كانت بتزوّد total_spend بس، ورصيد
//   المحفظة بيفضل زي ما هو ⇒ الشاشة بتقول رصيد مش موجود. الإصلاح: كل تعبئة بتنقص الرصيد.
//   الفحص: رصيد ٥٠٠٠ ⇒ تعبئة ١٥٠٠ ⇒ ٣٥٠٠ · تعبئة ٥٠٠ ⇒ ٣٠٠٠ · والرصيد = الإيداع − المصروف.
// ============================================================================
const H = require('./_evharness').boot('flbal');
const D = H.D;
const K = require('../compute');
const F = require('../fuel');
const FA = require('../fueladmin');
const UID = H.user('flbaladmin', 'admin');
const U = D.db.prepare('SELECT * FROM users WHERE id=?').get(UID);
const wal = () => { const w = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get() || {}; return { balance: Math.round((+w.balance || 0) * 100) / 100, topup: Math.round((+w.total_topup || 0) * 100) / 100, spend: Math.round((+w.total_spend || 0) * 100) / 100 }; };
const ctx = { perms: { fuel_wallet: true }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), prepare: () => null };

F.ensureTables();
H.ins('trucks', { code: 'TR-B', head_plate: 'ط ب', type: 'قلاب', status: 'نشط' });
D.bump();

// إيداع معتمد ٥٠٠٠
const rq = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 5000, bank_confirmed: true, date: '2026-12-20' });
FA.decideTopup(U, rq.code, true, { note: 'اعتماد' });
H.ok(wal().balance === 5000, '١) الرصيد بعد الإيداع المعتمد = ٥٠٠٠', wal());

// تعبئة ١٥٠٠
const f1 = F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-B', liters: 100, price: 15, date: '2026-12-22' });
H.ok(f1 && f1.total === 1500, '٢) التعبئة ١٥٠٠', f1 && f1.total);
H.ok(wal().balance === 3500, '٣) الرصيد بعد تعبئة ١٥٠٠ = ٣٥٠٠', wal().balance);
H.ok(wal().spend === 1500, '٤) إجمالي المصروف = ١٥٠٠', wal().spend);

// تعبئة ٥٠٠
F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-B', liters: 50, price: 10, date: '2026-12-23' });
H.ok(wal().balance === 3000, '٥) الرصيد بعد تعبئة ٥٠٠ = ٣٠٠٠', wal().balance);

// الثبات: الرصيد = الإيداع المعتمد − المصروف
const w = wal();
H.ok(Math.abs(w.balance - (w.topup - w.spend)) < 0.005, '٦) الرصيد = الإيداع − المصروف', [w.balance, w.topup - w.spend]);

// والشاشة (fueladmin.view) بتوري نفس الرقم
const v = FA.view(U);
H.ok(v && v.wallet && v.wallet.balance === 3000, '٧) الشاشة بتعرض ٣٠٠٠', v && v.wallet && v.wallet.balance);

H.done('FUEL-WALLET-BALANCE-DECREMENT');
