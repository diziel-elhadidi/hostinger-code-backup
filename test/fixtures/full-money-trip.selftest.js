'use strict';
// test/fixtures/full-money-trip.selftest.js — إثبات إن الفيكستشر كامل فعلًا:
// خمس كشوف من نفس الفيكستشر لازم كلها تطلع سطور.
const H = require('../_evharness').boot('fx-full-money-trip');
const D = H.D;
const FX = require('./full-money-trip').setup(H);
const K = require('../../compute');
const PAcct = require('../../partneracct');
const AComm = require('../../agentcomm');
const PA = require('../../priceapprove');

const fxCount = (t, w) => D.db.prepare('SELECT COUNT(*) n FROM ' + t + (w ? ' WHERE ' + w : '')).get().n;

const t = FX.buildFullMoneyTrip({ tag: 'A' });

// فيكستشر متأكد قبل أي قياس
H.ok(fxCount('operations', "code='" + t.operation + "'") === 1, 'فيكستشر: النقلة موجودة', fxCount('operations', "code='" + t.operation + "'"));
H.ok(fxCount('offers', "code='" + t.offer + "'") === 1, 'فيكستشر: العرض موجود', fxCount('offers', "code='" + t.offer + "'"));
H.ok(fxCount('attachments', "ref_code='" + t.operation + "' AND kind='إثبات تسليم (POD)'") === 1, 'فيكستشر: POD موجود', fxCount('attachments', "ref_code='" + t.operation + "'"));
H.ok(fxCount('bol_payments', "operation='" + t.operation + "'") === 1, 'فيكستشر: دفعة البوليصة موجودة', fxCount('bol_payments', "operation='" + t.operation + "'"));
H.ok(fxCount('ledger', "code='" + t.ledger + "'") === 1, 'فيكستشر: قيد السداد موجود', fxCount('ledger', "code='" + t.ledger + "'"));
H.ok(PA.stateOf(D.db.prepare('SELECT * FROM offers WHERE code=?').get(t.offer)).approved === true, 'فيكستشر: العرض معتمد بالسعر (priceapprove)', JSON.stringify(PA.stateOf(D.db.prepare('SELECT * FROM offers WHERE code=?').get(t.offer))));

// (١) كشف العميل
const sc = K.statement(t.client);
const cLines = (sc && sc.lines) || [];
const cTrip = cLines.find(l => l.type === 'نقلة');
H.ok(!!sc && cLines.length >= 1 && !!cTrip, '(١) كشف العميل فيه سطر نقلة', JSON.stringify(cLines.map(l => ({ type: l.type, invoice: l.invoice }))));
H.ok(!!cTrip && Number(cTrip.total) > 0, '(١) سطر النقلة بسعر', cTrip && String(cTrip.total));

// (٢) كشف المورد
const ss = K.statement(t.supplier);
const sLines = (ss && ss.lines) || [];
H.ok(!!ss && sLines.some(l => l.type === 'نقلة' && Number(l.invoice) > 0), '(٢) كشف المورد فيه سطر نقلة بفاتورة', JSON.stringify(sLines.map(l => ({ type: l.type, invoice: l.invoice, pending: l.pending }))));

// (٣) كشف الشريك/المالك
const pb = PAcct.buildLines({ owner: t.owner, trucks: [t.truck], manager: false, as: 'admin', showTest: true });
const pLines = pb.lines || [];
H.ok(pLines.length >= 1 && (Number(pLines[0].due) > 0 || Number(pLines[0].paid) > 0), '(٣) كشف الشريك فيه سطر بحركة', JSON.stringify(pLines.map(l => ({ operation: l.operation, due: l.due, paid: l.paid }))));

// (٤) العمولة
const oRow = D.db.prepare('SELECT * FROM operations WHERE code=?').get(t.operation);
const fRow = D.db.prepare('SELECT * FROM offers WHERE code=?').get(t.offer);
const ac = AComm.ofOperation(oRow, fRow);
H.ok(ac === null || Number(ac.amount) > 0, '(٤) عمولة الوكيل: محسوبة أو غير منطبقة (مفيش agent_code على العرض)', JSON.stringify(ac));
H.ok(!!cTrip && Number(cTrip.extra) > 0, '(٤) عمولة ديزل ظاهرة على سطر النقلة (extra)', cTrip && String(cTrip.extra));


// (٥) السداد
H.ok(!!ss && sLines.some(l => l.kind === 'pay' && Number(l.payment) > 0), '(٥) كشف المورد فيه سطر سداد مربوط', JSON.stringify(sLines.filter(l => l.kind === 'pay').map(l => ({ payment: l.payment }))));

FX.cleanupAll();
H.ok(fxCount('operations', "code='" + t.operation + "'") === 0, 'التنضيف: النقلة اتشالت', fxCount('operations', "code='" + t.operation + "'"));

H.done();
