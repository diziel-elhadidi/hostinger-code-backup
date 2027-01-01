'use strict';
// ============================================================================
// test/fuel-wallet-insufficient-guard.behavior.test.js
//   FUEL-WALLET-INSUFFICIENT-GUARD — كان ممكن تسجل تعبئة أكبر من رصيد المحفظة
//   (٦٠٠٠ والرصيد ٥٠٠٠) والرصيد يبقى مش مغطّيها. القاعدة: مرفوضة برسالة، مفيش صف، الرصيد زي ما هو.
//   الفحص: ٦٠٠٠ ⇒ مرفوض · ٥٠٠٠ بالظبط ⇒ مقبول والرصيد صفر.
// ============================================================================
const H = require('./_evharness').boot('flguard');
const D = H.D;
const K = require('../compute');
const F = require('../fuel');
const FA = require('../fueladmin');
const UID = H.user('flgadmin', 'admin');
const U = D.db.prepare('SELECT * FROM users WHERE id=?').get(UID);
const wal = () => Math.round((+(D.db.prepare('SELECT balance FROM fuel_wallets LIMIT 1').get() || {}).balance || 0) * 100) / 100;
const fills = () => (D.db.prepare('SELECT COUNT(*) c FROM fuel_fills').get() || {}).c || 0;
const ctx = { perms: { fuel_wallet: true }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), prepare: () => null };

F.ensureTables();
H.ins('trucks', { code: 'TR-G', head_plate: 'ط ج', type: 'قلاب', status: 'نشط' });
D.bump();
const rq = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 5000, bank_confirmed: true, date: '2026-12-20' });
FA.decideTopup(U, rq.code, true, {});
H.ok(wal() === 5000, '١) الرصيد ٥٠٠٠', wal());

const n0 = fills();
let err = null;
try { F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-G', liters: 400, price: 15, date: '2026-12-22' }); } catch (e) { err = e; }
H.ok(!!err, '٢) تعبئة ٦٠٠٠ والرصيد ٥٠٠٠ ⇒ مرفوضة', err && err.message);
H.ok(err && /5000/.test(err.message) && /6000/.test(err.message), '٣) الرسالة فيها المتاح والمطلوب', err && err.message);
H.ok(wal() === 5000, '٤) الرصيد زي ما هو ٥٠٠٠', wal());
H.ok(fills() === n0, '٥) مفيش صف تعبئة اتسجل', [fills(), n0]);

const ok = F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-G', liters: 250, price: 20, date: '2026-12-23' });
H.ok(!!ok && ok.total === 5000, '٦) تعبئة ٥٠٠٠ بالظبط ⇒ مقبولة', ok && ok.total);
H.ok(wal() === 0, '٧) الرصيد بقى صفر', wal());
H.ok(fills() === n0 + 1, '٨) صف واحد اتسجل', fills());

H.done('FUEL-WALLET-INSUFFICIENT-GUARD');
