'use strict';
// ============================================================================
// test/uj-fl-03.behavior.test.js — UJ-FL-03 «محفظة الوقود» (تيست باسم البند)
//   قرأت الكود بنفسي:
//     • fuel.js:13-17 — fuel_wallets (balance / total_topup / total_spend).
//     • fuel.js:216-233 addTopup (البوابة): الشحن بيدخل state='بانتظار الاعتماد'
//       و**مش بيلمس balance** — الرصيد بيتحسب بعد الاعتماد بس.
//     • fueladmin.js:60-77 decideTopup: اعتماد ⇒ balance += amount · رفض ⇒ state='مرفوض'
//       والرصيد زي ما هو.
//     • fuel.js:200-207 addFill: التعبئة بتزوّد total_spend وبتسجّل مصروف على العربية.
//   القياس: كل رقم من صف المحفظة/الشحن في القاعدة بعد العملية.
// ============================================================================
const H = require('./_evharness').boot('fl03');
const D = H.D;
const K = require('../compute');
const F = require('../fuel');
const FA = require('../fueladmin');
const UID = H.user('fl03admin', 'admin');
const U = D.db.prepare('SELECT * FROM users WHERE id=?').get(UID);

const wal = () => { const w = D.db.prepare('SELECT * FROM fuel_wallets LIMIT 1').get() || {}; return { balance: Math.round((+w.balance || 0) * 100) / 100, topup: Math.round((+w.total_topup || 0) * 100) / 100, spend: Math.round((+w.total_spend || 0) * 100) / 100 }; };
const top = (code) => D.db.prepare('SELECT * FROM fuel_topups WHERE code=?').get(code) || {};

F.ensureTables();
const ctx = { perms: { fuel_wallet: true }, bad: (m) => Object.assign(new Error(m), { status: 400 }), forbid: (m) => Object.assign(new Error(m), { status: 403 }), nf: (m) => Object.assign(new Error(m), { status: 404 }), prepare: () => null };

const w0 = wal();
H.ok(w0.balance === 0, '١) المحفظة بتبدأ من صفر', w0);

// طلب شحن من البوابة — بانتظار اعتماد الإدارة
const r1 = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 5000, bank_confirmed: true, method: 'تحويل بنكي', ref: 'TR-1', date: '2026-12-20' });
H.ok(!!r1 && r1.pending === true, '٢) الشحن اتسجل «بانتظار الاعتماد»', r1);
H.ok(top(r1.code).state === 'بانتظار الاعتماد', '٣) حالة الشحن في القاعدة = بانتظار الاعتماد', top(r1.code).state);
H.ok(wal().balance === 0, '٤) الرصيد ما اتغيّرش قبل الاعتماد (٠)', wal().balance);

// اعتماد الإدارة
const a1 = FA.decideTopup(U, r1.code, true, { note: 'اعتماد' });
H.ok(wal().balance === 5000, '٥) بعد الاعتماد الرصيد = ٥٠٠٠ بالظبط', wal().balance);
H.ok(top(r1.code).state === 'معتمد', '٦) حالة الشحن = معتمد', top(r1.code).state);
H.ok(a1 && a1.balance === 5000, '٧) رد الاعتماد بيرجّع الرصيد الجديد ٥٠٠٠', a1 && a1.balance);

// طلب تاني — رفض
const r2 = F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 3000, bank_confirmed: true, method: 'تحويل بنكي', ref: 'TR-2', date: '2026-12-21' });
FA.decideTopup(U, r2.code, false, { note: 'مرفوض — مش لاقيين التحويل' });
H.ok(top(r2.code).state === 'مرفوض', '٨) الطلب المرفوض حالته «مرفوض»', top(r2.code).state);
H.ok(wal().balance === 5000, '٩) الرفض ماغيّرش الرصيد (لسه ٥٠٠٠)', wal().balance);

// اعتماد مكرر لنفس الشحن مرفوض (مفيش فلوس بتتضاعف)
let dupErr = null; try { FA.decideTopup(U, r1.code, true, {}); } catch (e) { dupErr = e; }
H.ok(!!dupErr && wal().balance === 5000, '١٠) اعتماد نفس الشحن تاني مرفوض والرصيد زي ما هو', [!!dupErr, wal().balance]);

// شحن من غير تأكيد بنكي مرفوض
let bankErr = null; try { F.addTopup(ctx, U, null, null, K.computeAll(), { amount: 1000, bank_confirmed: false }); } catch (e) { bankErr = e; }
H.ok(!!bankErr, '١١) شحن من غير تأكيد بنكي مرفوض', bankErr && bankErr.message);

// تعبئة: بتزيد المصروف الكلي وبتسجّل مصروف على العربية
H.ins('trucks', { code: 'TR-FL', head_plate: 'ط ف ل', type: 'قلاب', status: 'نشط' });
D.bump();
const fill = F.addFill(ctx, U, null, null, K.computeAll(), { truck: 'TR-FL', liters: 100, price: 15, date: '2026-12-22', station: 'محطة' });
H.ok(!!fill && fill.total === 1500, '١٢) التعبئة ١٠٠ لتر × ١٥ = ١٥٠٠', fill && fill.total);
H.ok(wal().spend === 1500, '١٣) إجمالي المصروف على الوقود = ١٥٠٠', wal().spend);
H.ok(wal().balance >= 0, '١٤) الرصيد مابقاش سالب في أي خطوة', wal().balance);
H.ok(wal().balance === 5000, '١٥) التعبئة مش بتزوّد الرصيد (لسه ٥٠٠٠)', wal().balance);

H.done('UJ-FL-03');
