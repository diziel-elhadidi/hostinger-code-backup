'use strict';
// ============================================================================
// test/fuel-wallet-computed-balance.behavior.test.js
//   FUEL-WALLET-COMPUTED-BALANCE — الرصيد = الشحن المعتمد − التعبئات، **محسوب من الحركات**.
//   العمود fuel_wallets.balance كاش بيتحدّث في نفس المعاملة، مش مصدر الحقيقة:
//   أي تعويم يدوي للعمود مايغيّرش الرقم اللي الشاشة بتقراه.
//   الفحص: شحن ١٠٠٠ ثم تعبئة ٣٠٠ ⇒ ٧٠٠ · تعويم العمود لـ٩٩٩ ⇒ القراءة ٧٠٠.
// ============================================================================
const H = require('./_evharness').boot('flcalc');
const D = H.D;
const K = require('../compute');
const F = require('../fuel');
const FA = require('../fueladmin');
const UID = H.user('flcadmin', 'admin');
const U = D.db.prepare('SELECT * FROM users WHERE id=?').get(UID);
const WB = () => (typeof F['walletBalance'] === 'function' ? F['walletBalance']() : (D.db.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get() || {}).balance);
const col = () => { const r = D.db.prepare('SELECT id, balance FROM fuel_wallets LIMIT 1').get() || {}; return { id: r.id, col: Math.round((+r.balance || 0) * 100) / 100 }; };
const ctx = { perms: { fuel_wallet: true }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), prepare: () => null };

F.ensureTables();
H.ins('trucks', { code: 'TR-C', head_plate: 'ط ك', type: 'قلاب', status: 'نشط' });
D.bump();

// شحن ١٠٠٠ معتمد
const rq = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 1000, bank_confirmed: true, date: '2026-12-20' });
FA.decideTopup(U, rq.code, true, {});
H.ok(WB() === 1000, '١) بعد شحن ١٠٠٠ معتمد ⇒ الرصيد ١٠٠٠', WB());

// تعبئة ٣٠٠
F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-C', liters: 20, price: 15, date: '2026-12-22' });
H.ok(WB() === 700, '٢) بعد تعبئة ٣٠٠ ⇒ الرصيد ٧٠٠ (محسوب من الحركات)', WB());
H.ok(col().col === 700, '٣) الكاش في العمود اتحدّث لنفس الرقم (٧٠٠)', col().col);

// تعويم يدوي للعمود — الرصيد المقروء مايتغيّرش
D.db.prepare('UPDATE fuel_wallets SET balance=999 WHERE id=?').run(col().id);
H.ok(WB() === 700, '٤) ★ تعويم العمود لـ٩٩٩ ⇒ الرصيد المحسوب لسه ٧٠٠', WB());
H.ok(typeof F.wallet === 'function' && F.wallet().balance === 700, '٥) ★ دالة المحفظة بترجّع ٧٠٠ مش ٩٩٩', WB());
const v = FA.view();
H.ok(v && v.wallet && v.wallet.balance === 700, '٦) ★ شاشة الوقود بتعرض ٧٠٠ مش ٩٩٩', v && v.wallet && v.wallet.balance);

// شحن بانتظار الاعتماد مايدخلش في الحساب
const rq2 = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 5000, bank_confirmed: true, date: '2026-12-23' });
H.ok(WB() === 700, '٧) شحن بانتظار الاعتماد (٥٠٠٠) مش داخل في الرصيد', WB());
FA.decideTopup(U, rq2.code, true, {});
H.ok(WB() === 5700, '٨) بعد الاعتماد ⇒ ٧٠٠ + ٥٠٠٠ = ٥٧٠٠', WB());

H.done('FUEL-WALLET-COMPUTED-BALANCE');
