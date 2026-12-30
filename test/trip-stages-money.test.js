'use strict';
// test/trip-stages-money.test.js — القيد المالي بيتربط بالمرحلة اللي سبّبه (TRIP-05 · TRIP-08 · TRIP-12 + UJ-EXP-03-1)
// البند: «توقيت مستقل لكل مرحلة في النقلة + تأكيد العزل في النظام كله»
// الفحص: مصروف أو قيد على النقلة بيتسجل على مرحلة النقلة اللي كانت شغالة وقتها،
// والقيد القديم ما بيتغيّرش لما النقلة تتقدّم، والقيد اللي مش على نقلة يفضل من غير مرحلة.
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('trip-stages-money');
const SG = require('../stages');
const H = harness();
const s = seed(D);
const at = (m) => new Date(Date.now() - m * 60000).toISOString();
const exp = (extra) => D.insert('expenses', Object.assign({ date: '2026-12-20', category: 'بوابات', amount: 40, operation: s.op, status: 'بانتظار الاعتماد' }, extra || {}), 'acct');
const stageOf = (code, t) => { const r = D.db.prepare('SELECT stage FROM "' + t + '" WHERE code=?').get(code); return r ? r.stage : undefined; };

// ١) على مرحلة تحرك للتحميل (٥)
SG.rec(s.op, 5, { user: 'ops1', role: 'operations', event_at: at(120) });
const e5 = exp({ details: 'بوابة طريق أثناء التحرك للتحميل' });
H.ok('TRIP-05: مصروف اتسجل على مرحلة «تحرك للتحميل»', stageOf(e5, 'expenses') === 5, String(stageOf(e5, 'expenses')));

// ٢) على مرحلة تم التحميل (٨)
SG.rec(s.op, 8, { user: 'drv1', role: 'driver', event_at: at(90) });
const e8 = exp({ category: 'موازين', details: 'ميزان التحميل' });
H.ok('TRIP-08: مصروف الميزان اتسجل على مرحلة «تم التحميل»', stageOf(e8, 'expenses') === 8, String(stageOf(e8, 'expenses')));

// ٣) قيد تحصيل على النقلة — نفس القاعدة
const lg = D.insert('ledger', { date: '2026-12-20', type: 'تحصيل من عميل', party: s.client, operation: s.op, net: 500, currency: 'جنيه' }, 'acct');
H.ok('TRIP-08: قيد الحسابات اتسجل على المرحلة اللي سبّبه', stageOf(lg, 'ledger') === 8, String(stageOf(lg, 'ledger')));

// ٤) النقلة بتتقدّم — القيد القديم ما بيتغيّرش
SG.rec(s.op, 12, { user: 'drv1', role: 'driver', event_at: at(30) });
const e12 = exp({ category: 'نثريات', details: 'مصروف وقت الوصول للتسليم' });
H.ok('TRIP-12: مصروف الوصول اتسجل على مرحلة «وصول للتسليم»', stageOf(e12, 'expenses') === 12, String(stageOf(e12, 'expenses')));
H.ok('TRIP-05: مصروف ٥ ما اتحركش لما النقلة وصلت ١٢', stageOf(e5, 'expenses') === 5, String(stageOf(e5, 'expenses')));
H.ok('TRIP-08: مصروف ٨ وقيد ٨ ما اتحركوش لما النقلة وصلت ١٢', stageOf(e8, 'expenses') === 8 && stageOf(lg, 'ledger') === 8, JSON.stringify([stageOf(e8, 'expenses'), stageOf(lg, 'ledger')]));

// ٥) مصروف مش على نقلة = من غير مرحلة
const eNo = D.insert('expenses', { date: '2026-12-20', category: 'إيجار', amount: 12000, status: 'معتمد' }, 'acct');
H.ok('UJ-EXP-03-1: مصروف مش على نقلة مالهوش مرحلة', stageOf(eNo, 'expenses') == null, String(stageOf(eNo, 'expenses')));

// ٦) لو الحدث اتلغى (void) المرحلة اللي بعدها بترجع للمرحلة السارية
D.db.prepare('UPDATE op_stage_events SET void=1 WHERE op=? AND stage=12').run(s.op);
const ST = require('../stagetiming');
H.ok('TRIP-12: إلغاء حدث ١٢ رجّع المرحلة السارية لـ٨', ST.stageAt(s.op) === 8, String(ST.stageAt(s.op)));
const eAfter = exp({ details: 'بعد إلغاء حدث الوصول' });
H.ok('TRIP-08: المصروف الجديد اتسجل على المرحلة السارية (٨) مش على الملغية', stageOf(eAfter, 'expenses') === 8, String(stageOf(eAfter, 'expenses')));

H.done();
