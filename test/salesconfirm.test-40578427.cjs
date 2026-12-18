'use strict';

/**
 * test/salesconfirm.test.cjs — اختبار بوابة تأكيد العميل (بند ٤٠٨ + بند ١٦٨)
 * بيشتغل من غير سيرفر ومن غير قاعدة: node --test test/salesconfirm.test.cjs
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { createSalesConfirm, ConfirmError, REASONS, defaultDigest } = require('../salesconfirm.js');

function memStore() {
  const rows = new Map();
  return {
    rows: rows,
    load(orderId) {
      const row = rows.get(orderId);
      return row ? JSON.parse(JSON.stringify(row)) : null;
    },
    save(id, value) {
      rows.set(id, JSON.parse(JSON.stringify(value)));
    }
  };
}

function clock(startIso) {
  let t = new Date(startIso).getTime();
  const fn = () => new Date(t);
  fn.tick = (seconds) => { t += seconds * 1000; };
  return fn;
}

const CUSTOMER = { type: 'customer', id: 'cust-77', phone: '+201000000000' };
const STAFF = { type: 'staff', id: 'user-9' };
const DATA_SNAPSHOT = {
  pickup: 'القاهرة - العاشر من رمضان',
  dropoff: 'الإسكندرية - الدخيلة',
  cargo: 'حديد',
  weight: 18000,
  when: '2026-12-18T08:00:00Z'
};
const QUOTE = { number: 'Q-2026-0001', version: 'v1', total: 12500, currency: 'EGP' };

function fresh() {
  const store = memStore();
  const now = clock('2026-12-17T09:00:00Z');
  const confirm = createSalesConfirm({ store: store, now: now });
  return { store: store, now: now, confirm: confirm };
}

test('قبل أي تأكيد: مفيش عرض سعر — DATA_NOT_CONFIRMED', () => {
  const { confirm } = fresh();
  const v = confirm.canQuote('ord-1');
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'DATA_NOT_CONFIRMED');
  assert.equal(v.missing, REASONS.DATA_NOT_CONFIRMED);
});

test('تأكيد بيانات العميل بيتسجل بوقت UTC وهوية العميل', () => {
  const { confirm } = fresh();
  const res = confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal', ip: '1.2.3.4' });
  assert.equal(res.created, true);
  assert.equal(res.record.at, '2026-12-17T09:00:00.000Z');
  assert.equal(res.record.actor.id, 'cust-77');
  assert.equal(res.record.channel, 'portal');
  assert.equal(res.record.status, 'active');
  assert.match(res.record.hash, /^[0-9a-f]{64}$/);
});

test('بعد تأكيد البيانات: عرض السعر مسموح', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  assert.deepEqual(confirm.canQuote('ord-1'), { allowed: true, code: null, missing: null, detail: null });
});

test('الستاف ما يقدرش يسجّل تأكيد بيانات بالنيابة', () => {
  const { confirm } = fresh();
  assert.throws(
    () => confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: STAFF, channel: 'staff' }),
    (err) => err instanceof ConfirmError && err.code === 'STAFF_CANNOT_CONFIRM'
  );
  assert.equal(confirm.canQuote('ord-1').allowed, false);
});

test('الستاف ما يقدرش يسجّل تأكيد سعر بالنيابة', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  assert.throws(
    () => confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: STAFF, channel: 'staff' }),
    (err) => err.code === 'STAFF_CANNOT_CONFIRM'
  );
});

test('قبل تأكيد السعر: التفعيل مرفوض — PRICE_NOT_CONFIRMED', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  const v = confirm.canActivate('ord-1');
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_NOT_CONFIRMED');
  assert.throws(() => confirm.assertCanActivate('ord-1'), (err) => err.code === 'PRICE_NOT_CONFIRMED');
});

test('بعد تأكيد السعر: التفعيل وبدء الرحلة مسموح', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500, currency: 'EGP' }, actor: CUSTOMER, channel: 'sms-link' });
  const v = confirm.assertCanActivate('ord-1', { quoteNumber: 'Q-2026-0001', quoteVersion: 'v1', priceTotal: 12500 });
  assert.equal(v.allowed, true);
});

test('تأكيد السعر محتاج رقم عرض وإجمالي — والنسخة اختيارية', () => {
  const { confirm } = fresh();
  const base = { orderId: 'ord-1', actor: CUSTOMER, channel: 'portal', snapshot: { total: 1 } };
  for (const bad of [
    { quote: { total: 100 } },
    { quote: { number: 'Q-1' } },
    { quote: { number: 'Q-1', total: -5 } }
  ]) {
    assert.throws(() => confirm.confirmPrice(Object.assign({}, base, bad)), (err) => err.code === 'MISSING_INPUT');
  }
  // على برود مفيش نسخة على نفس الرقم — رقم وإجمالي كفاية
  const ok = confirm.confirmPrice(Object.assign({}, base, { quote: { number: 'Q-2026-1217-01', total: 100 } }));
  assert.equal(ok.created, true);
  assert.equal(ok.record.quoteNumber, 'Q-2026-1217-01');
  assert.equal(ok.record.quoteVersion, null);
});

test('عرض جديد برقم جديد بعد التأكيد: التأكيد بقى قديم', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: { number: 'Q-2026-1217-01', total: 12500 }, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'portal' });
  assert.equal(confirm.canActivate('ord-1', { quoteNumber: 'Q-2026-1217-01' }).allowed, true);
  const v = confirm.canActivate('ord-1', { quoteNumber: 'Q-2026-1217-02' });
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_CONFIRMATION_STALE');
  assert.equal(v.confirmedQuoteNumber, 'Q-2026-1217-01');
});

test('نسخة سعر أحدث بعد التأكيد: التأكيد يبقى قديم — PRICE_CONFIRMATION_STALE', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'portal' });
  const v = confirm.canActivate('ord-1', { quoteVersion: 'v2' });
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_CONFIRMATION_STALE');
  assert.equal(v.confirmedQuoteVersion, 'v1');
});

test('السعر اتغيّر بعد التأكيد: مفيش تفعيل', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'portal' });
  const v = confirm.canActivate('ord-1', { priceTotal: 13000 });
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_CONFIRMATION_STALE');
  assert.equal(v.confirmedTotal, 12500);
});

test('رقم عرض مختلف عن المؤكد: مفيش تفعيل', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'portal' });
  assert.equal(confirm.canActivate('ord-1', { quoteNumber: 'Q-2026-0002' }).code, 'PRICE_CONFIRMATION_STALE');
});

test('البيانات اتغيرت بعد التأكيد: بصمة مختلفة = SNAPSHOT_CHANGED', () => {
  const { confirm } = fresh();
  const res = confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  const other = defaultDigest(Object.assign({}, DATA_SNAPSHOT, { weight: 22000 }));
  assert.notEqual(other, res.record.hash);
  assert.equal(confirm.canQuote('ord-1', { snapshotHash: other }).code, 'SNAPSHOT_CHANGED');
});

test('تأكيد بيانات جديد يلغي القديم ويحتفظ بالاتنين في التاريخ', () => {
  const { confirm, now } = fresh();
  const first = confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  now.tick(60);
  const second = confirm.confirmData({
    orderId: 'ord-1',
    snapshot: Object.assign({}, DATA_SNAPSHOT, { dropoff: 'الإسكندرية - المكس' }),
    actor: CUSTOMER,
    channel: 'portal'
  });
  assert.equal(second.created, true);
  assert.notEqual(second.record.hash, first.record.hash);
  const st = confirm.stateOf('ord-1');
  assert.equal(st.dataConfirmedAt, '2026-12-17T09:01:00.000Z');
  assert.equal(st.history.filter((h) => h.kind === 'data' && h.status === 'superseded').length, 1);
  assert.equal(st.history.filter((h) => h.kind === 'data' && h.status === 'active').length, 1);
});

test('نفس التأكيد تاني: idempotent ومش سجل جديد', () => {
  const { confirm } = fresh();
  const a = confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  const b = confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  assert.equal(b.created, false);
  assert.equal(b.record.hash, a.record.hash);
  assert.equal(confirm.stateOf('ord-1').history.filter((h) => h.kind === 'data').length, 1);
});

test('إلغاء التأكيد بيرجّع البوابة مقفولة', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'portal' });
  const out = confirm.invalidate('ord-1', 'price', 'السعر اتغير بعد التأكيد');
  assert.equal(out.invalidated, true);
  assert.equal(confirm.canActivate('ord-1').code, 'PRICE_NOT_CONFIRMED');
  assert.equal(confirm.canQuote('ord-1').allowed, true);
  const st = confirm.stateOf('ord-1');
  const killed = st.history.filter((h) => h.kind === 'price' && h.status === 'invalidated');
  assert.equal(killed.length, 1);
  assert.equal(killed[0].invalidReason, 'السعر اتغير بعد التأكيد');
});

test('حالة الطلب للستاف فيها الشارات والوقت والهوية ورقم العرض', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  confirm.confirmPrice({ orderId: 'ord-1', quote: QUOTE, snapshot: { total: 12500 }, actor: CUSTOMER, channel: 'sms-link' });
  const st = confirm.stateOf('ord-1');
  assert.equal(st.dataConfirmed, true);
  assert.equal(st.priceConfirmed, true);
  assert.equal(st.dataConfirmedBy.id, 'cust-77');
  assert.equal(st.quoteNumber, 'Q-2026-0001');
  assert.equal(st.quoteVersion, 'v1');
  assert.equal(st.total, 12500);
});

test('البيانات بتتحفظ في الـ store وبتترجع من نسخة تانية من الموديول', () => {
  const store = memStore();
  const one = createSalesConfirm({ store: store, now: () => new Date('2026-12-17T09:00:00Z') });
  one.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  const two = createSalesConfirm({ store: store, now: () => new Date('2026-12-17T10:00:00Z') });
  assert.equal(two.canQuote('ord-1').allowed, true);
  assert.equal(two.stateOf('ord-1').dataConfirmedAt, '2026-12-17T09:00:00.000Z');
});

test('الطلبات منفصلة عن بعضها', () => {
  const { confirm } = fresh();
  confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT, actor: CUSTOMER, channel: 'portal' });
  assert.equal(confirm.canQuote('ord-1').allowed, true);
  assert.equal(confirm.canQuote('ord-2').allowed, false);
});

test('البصمة حتمية ومش متأثرة بترتيب المفاتيح', () => {
  const a = defaultDigest({ x: 1, y: 2, z: { p: 3, q: 4 } });
  const b = defaultDigest({ z: { q: 4, p: 3 }, y: 2, x: 1 });
  assert.equal(a, b);
});

test('مدخلات ناقصة تترفض بسبب مسمّى، مش بانهيار', () => {
  const { confirm } = fresh();
  assert.throws(() => confirm.confirmData({ snapshot: DATA_SNAPSHOT, actor: CUSTOMER }), (err) => err.code === 'MISSING_INPUT');
  assert.throws(() => confirm.confirmData({ orderId: 'ord-1', actor: CUSTOMER }), (err) => err.code === 'MISSING_INPUT');
  assert.throws(() => confirm.confirmData({ orderId: 'ord-1', snapshot: DATA_SNAPSHOT }), (err) => err.code === 'MISSING_INPUT');
  assert.throws(() => confirm.confirmData({ orderId: 'ord-1', snapshot: {}, actor: CUSTOMER }), (err) => err.code === 'MISSING_INPUT');
});
