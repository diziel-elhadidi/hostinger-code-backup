'use strict';

/**
 * test/salesconfirmstore.test.cjs — المخزن على SQLite حقيقي (node:sqlite، في الذاكرة)
 * node --test test/salesconfirmstore.test.cjs — مفيش سيرفر، وقاعدة في الذاكرة.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { ensure, store, TABLE } = require('../salesconfirmstore.js');
const { createSalesConfirm } = require('../salesconfirm.js');

const CUSTOMER = { type: 'customer', id: 'cust-77', phone: '+201000000000' };
const DATA = { pickup: 'العاشر من رمضان', dropoff: 'الدخيلة', cargo: 'حديد', weight: 18000 };

function db() {
  const d = new DatabaseSync(':memory:');
  ensure(d);
  return d;
}

test('ensure بيعمل الجدول مرة واحدة من غير خطأ لو اتنادى تاني', () => {
  const d = db();
  ensure(d);
  const row = d.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(TABLE);
  assert.equal(row.name, TABLE);
});

test('save ثم load بيرجّع نفس الحالة', () => {
  const d = db();
  const s = store(d);
  s.save('SQ0001', { orderId: 'SQ0001', data: { hash: 'x' }, price: null, history: [] });
  const back = s.load('SQ0001');
  assert.equal(back.orderId, 'SQ0001');
  assert.equal(back.data.hash, 'x');
});

test('save تاني بيحدّث نفس الصف مش بيعمل صف جديد', () => {
  const d = db();
  const s = store(d);
  s.save('SQ0001', { orderId: 'SQ0001', data: null, price: null, history: [] });
  s.save('SQ0001', { orderId: 'SQ0001', data: { hash: 'y' }, price: null, history: [] });
  const n = d.prepare('SELECT count(*) c FROM ' + TABLE).get().c;
  assert.equal(n, 1);
  assert.equal(s.load('SQ0001').data.hash, 'y');
});

test('load لطلب مش موجود بيرجّع null', () => {
  const s = store(db());
  assert.equal(s.load('NOPE'), null);
});

test('الموديول بيشتغل على المخزن الحقيقي: تأكيد بيانات ثم تأكيد سعر ثم تفعيل', () => {
  const s = store(db());
  const confirm = createSalesConfirm({ store: s, now: () => new Date('2026-12-17T09:00:00Z') });

  assert.equal(confirm.canQuote('SQ0001').code, 'DATA_NOT_CONFIRMED');

  confirm.confirmData({ orderId: 'SQ0001', snapshot: DATA, actor: CUSTOMER, channel: 'link' });
  assert.equal(confirm.canQuote('SQ0001').allowed, true);

  assert.equal(confirm.canActivate('SQ0001').code, 'PRICE_NOT_CONFIRMED');
  confirm.confirmPrice({
    orderId: 'SQ0001',
    quote: { number: 'Q-2026-1217-01', total: 12500, currency: 'EGP' },
    snapshot: { total: 12500 },
    actor: CUSTOMER,
    channel: 'link'
  });
  assert.equal(confirm.canActivate('SQ0001', { quoteNumber: 'Q-2026-1217-01', priceTotal: 12500 }).allowed, true);
});

test('الحالة بتعيش بين نسختين من الموديول على نفس القاعدة', () => {
  const d = db();
  const a = createSalesConfirm({ store: store(d), now: () => new Date('2026-12-17T09:00:00Z') });
  a.confirmData({ orderId: 'SQ0002', snapshot: DATA, actor: CUSTOMER, channel: 'link' });
  const b = createSalesConfirm({ store: store(d), now: () => new Date('2026-12-17T10:00:00Z') });
  assert.equal(b.canQuote('SQ0002').allowed, true);
  assert.equal(b.stateOf('SQ0002').dataConfirmedAt, '2026-12-17T09:00:00.000Z');
});

test('عرض جديد برقم جديد بيلغي التأكيد القديم', () => {
  const d = db();
  const confirm = createSalesConfirm({ store: store(d), now: () => new Date('2026-12-17T09:00:00Z') });
  confirm.confirmData({ orderId: 'SQ0003', snapshot: DATA, actor: CUSTOMER, channel: 'link' });
  confirm.confirmPrice({ orderId: 'SQ0003', quote: { number: 'Q-2026-1217-01', total: 100 }, snapshot: { total: 100 }, actor: CUSTOMER, channel: 'link' });
  const v = confirm.canActivate('SQ0003', { quoteNumber: 'Q-2026-1217-02' });
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_CONFIRMATION_STALE');
});

test('الطلبات منفصلة على نفس الجدول', () => {
  const d = db();
  const confirm = createSalesConfirm({ store: store(d), now: () => new Date('2026-12-17T09:00:00Z') });
  confirm.confirmData({ orderId: 'SQ0004', snapshot: DATA, actor: CUSTOMER, channel: 'link' });
  assert.equal(confirm.canQuote('SQ0004').allowed, true);
  assert.equal(confirm.canQuote('SQ0005').allowed, false);
});
