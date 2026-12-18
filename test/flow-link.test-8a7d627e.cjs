'use strict';

/**
 * test/flow-link.test.cjs — البوابتين + مسار الرابط بيشتغلوا مع بعض
 * node --test test/flow-link.test.cjs — قاعدة SQLite في الذاكرة، مفيش سيرفر.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createSalesConfirm } = require('../salesconfirm.js');
const { ensure: ensureStore, store } = require('../salesconfirmstore.js');
const { createQuoteConfirmLink } = require('../salesconfirmlink.js');

const QUOTES = {
  SQ0001: { code: 'SQ0001', number: 'Q-2026-1217-01', clientName: 'شركة النور', total: 12500, currency: 'EGP', lines: [{ from: 'العاشر', to: 'الدخيلة', price: 12500 }] },
  SQ0002: { code: 'SQ0002', number: 'Q-2026-1217-02', clientName: 'تاجر المنصورة', total: 8000, currency: 'EGP', lines: [{ from: 'المنصورة', to: 'طنطا', price: 8000 }] }
};

function world() {
  const db = new DatabaseSync(':memory:');
  ensureStore(db);
  const gate = createSalesConfirm({ store: store(db), now: () => new Date('2026-12-17T09:00:00Z') });
  const link = createQuoteConfirmLink({
    db: db,
    getQuote: (code) => QUOTES[String(code)] || null,
    gate: gate,
    now: () => '2026-12-17T09:05:00.000Z',
    random: (() => { let n = 0; return () => 'tok' + (++n); })()
  });
  return { db: db, gate: gate, link: link };
}

function caller(link, token, method, body) {
  const out = { status: null, body: null, handled: null };
  const ctx = {
    p: ['public', 'quote-confirm', token],
    method: method,
    req: { headers: { 'user-agent': 'test-agent' } },
    res: {},
    ip: '1.2.3.4',
    send: (res, status, b) => { out.status = status; out.body = b; return true; },
    readBody: async () => body || {}
  };
  return Promise.resolve(link.route(ctx)).then((handled) => { out.handled = handled; return out; });
}

test('مسار تاني مش بيتخطف: route بيرجّع false', async () => {
  const w = world();
  const res = await w.link.route({ p: ['sales-quotes', 'SQ0001'], method: 'GET', req: {}, res: {}, send: () => true, readBody: async () => ({}) });
  assert.equal(res, false);
});

test('عرض مرقّم من غير تأكيد: الإصدار مرفوض بكود DATA_NOT_CONFIRMED', () => {
  const w = world();
  const v = w.gate.canQuote('SQ0001');
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'DATA_NOT_CONFIRMED');
});

test('الرابط بياخد رقم موبايل وبيسجّل الوقت، والعرض بيعدي بعده', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');

  const before = await caller(w.link, token, 'GET');
  assert.equal(before.status, 200);
  assert.equal(before.body.number, 'Q-2026-1217-01');
  assert.equal(before.body.confirmed, false);

  const post = await caller(w.link, token, 'POST', { phone: '0100 019 2313', accept: true });
  assert.equal(post.status, 200);
  assert.equal(post.body.ok, true);
  assert.equal(post.body.confirmed_at, '2026-12-17T09:05:00.000Z');
  assert.equal(post.body.phone_masked, '0100****13');

  // البوابة ١ (إصدار العرض)
  assert.equal(w.gate.canQuote('SQ0001').allowed, true);
  // البوابة ٢ (تحويل لعمليات)
  const act = w.gate.canActivate('SQ0001', { quoteNumber: 'Q-2026-1217-01' });
  assert.equal(act.allowed, true);
});

test('رقم موبايل غلط: مفيش تأكيد والعرض لسه مرفوض', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  const post = await caller(w.link, token, 'POST', { phone: '123', accept: true });
  assert.equal(post.status, 400);
  assert.equal(w.gate.canQuote('SQ0001').allowed, false);
});

test('من غير موافقة صريحة: مفيش تأكيد', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  const post = await caller(w.link, token, 'POST', { phone: '01000192313', accept: false });
  assert.equal(post.status, 400);
  assert.equal(w.gate.canQuote('SQ0001').allowed, false);
});

test('نفس الرابط تاني: مرفوض 409 ومش بيعيد التسجيل', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  await caller(w.link, token, 'POST', { phone: '01000192313', accept: true });
  const again = await caller(w.link, token, 'POST', { phone: '01000192313', accept: true });
  assert.equal(again.status, 409);
  assert.match(again.body.error, /اتسجل قبل كده/);
});

test('الرابط الملغي: 404', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  assert.equal(w.link.revoke(token), true);
  const out = await caller(w.link, token, 'GET');
  assert.equal(out.status, 404);
});

test('توكن مش موجود أو متلاعب فيه: 404', async () => {
  const w = world();
  const out = await caller(w.link, 'made-up-token', 'GET');
  assert.equal(out.status, 404);
});

test('issueLink بيرجّع نفس التوكن لو لسه مستخدمش، وجديد بعد الاستخدام', async () => {
  const w = world();
  const a = w.link.issueLink('SQ0001', 'sales-user');
  const b = w.link.issueLink('SQ0001', 'sales-user');
  assert.equal(a.token, b.token);
  assert.equal(b.reused, true);
  await caller(w.link, a.token, 'POST', { phone: '01000192313', accept: true });
  const c = w.link.issueLink('SQ0001', 'sales-user');
  assert.notEqual(c.token, a.token);
});

test('السلسلة كاملة: عرض ← رفض الإصدار ← تأكيد من الرابط ← إصدار ← تفعيل', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');

  // ١) الإصدار مرفوض
  assert.equal(w.gate.canQuote('SQ0001').code, 'DATA_NOT_CONFIRMED');
  // ٢) التحويل مرفوض
  assert.equal(w.gate.canActivate('SQ0001', { quoteNumber: 'Q-2026-1217-01' }).code, 'PRICE_NOT_CONFIRMED');
  // ٣) العميل أكّد من الرابط
  const post = await caller(w.link, token, 'POST', { phone: '01000192313', accept: true });
  assert.equal(post.status, 200);
  // ٤) الإصدار عدّى
  assert.equal(w.gate.canQuote('SQ0001').allowed, true);
  // ٥) التفعيل عدّى
  assert.equal(w.gate.canActivate('SQ0001', { quoteNumber: 'Q-2026-1217-01' }).allowed, true);
  // ٦) عرض تاني برقم تاني لسه مرفوض
  assert.equal(w.gate.canQuote('SQ0002').allowed, false);
});

test('نفس الرابط بيفتح صفحة HTML لو المتصفح طالبها، وبيرجع JSON لغيره', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');

  // المتصفح
  const html = { status: null, headers: null, body: '' };
  const resHtml = { writeHead: (s, h) => { html.status = s; html.headers = h; }, end: (b) => { html.body = b; } };
  const handled = await w.link.route({ p: ['public', 'quote-confirm', token], method: 'GET', req: { headers: { accept: 'text/html,application/xhtml+xml' } }, res: resHtml, send: () => true, readBody: async () => ({}) });
  assert.equal(handled, true);
  assert.equal(html.status, 200);
  assert.match(html.headers['Content-Type'], /text\/html/);
  assert.match(html.body, /Q-2026-1217-01/);
  assert.match(html.body, /أوافق على العرض/);
  assert.match(html.body, /12,500/);

  // تطبيق أو API
  const json = await caller(w.link, token, 'GET');
  assert.equal(json.status, 200);
  assert.equal(json.body.number, 'Q-2026-1217-01');
});

test('صفحة HTML للتوكن الغلط بتقول إن الرابط مش صالح', async () => {
  const w = world();
  const html = { status: null, headers: null, body: '' };
  const resHtml = { writeHead: (s, h) => { html.status = s; html.headers = h; }, end: (b) => { html.body = b; } };
  await w.link.route({ p: ['public', 'quote-confirm', 'nope'], method: 'GET', req: { headers: { accept: 'text/html' } }, res: resHtml, send: () => true, readBody: async () => ({}) });
  assert.equal(html.status, 404);
  assert.match(html.body, /مش صالح|مش موجود/);
});

test('التأكيد على عرض واحد مش بيفتح عرض تاني', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  await caller(w.link, token, 'POST', { phone: '01000192313', accept: true });
  assert.equal(w.gate.canActivate('SQ0002').allowed, false);
});

test('تغيير رقم العرض بعد التأكيد: التأكيد بيبقى قديم', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');
  await caller(w.link, token, 'POST', { phone: '01000192313', accept: true });
  const v = w.gate.canActivate('SQ0001', { quoteNumber: 'Q-2026-1217-99' });
  assert.equal(v.allowed, false);
  assert.equal(v.code, 'PRICE_CONFIRMATION_STALE');
});

test('حد المحاولات على المسار العام: 429 لو server.js مرر tooMany', async () => {
  const db = new DatabaseSync(':memory:');
  ensureStore(db);
  const gate = createSalesConfirm({ store: store(db) });
  let hits = 0;
  const link = createQuoteConfirmLink({
    db: db, gate: gate, getQuote: (c) => QUOTES[String(c)] || null,
    tooMany: () => (++hits > 2)
  });
  const { token } = link.issueLink('SQ0001', 'sales-user');
  assert.equal((await caller(link, token, 'GET')).status, 200);
  assert.equal((await caller(link, token, 'GET')).status, 200);
  const third = await caller(link, token, 'GET');
  assert.equal(third.status, 429);
});

test('لينك العميل المختصر /q/<token>: نفس المسار بيشتغل بالشكل ده', async () => {
  const w = world();
  const { token } = w.link.issueLink('SQ0001', 'sales-user');

  // GET على الشكل المختصر
  const out = { status: null, body: null };
  const handled = await w.link.route({ p: ['q', token], method: 'GET', req: { headers: { accept: 'application/json' } }, res: {}, send: (res, st, b) => { out.status = st; out.body = b; return true; }, readBody: async () => ({}) });
  assert.equal(handled, true);
  assert.equal(out.status, 200);
  assert.equal(out.body.number, 'Q-2026-1217-01');

  // POST على الشكل المختصر بيسجّل التأكيد
  const post = { status: null, body: null };
  await w.link.route({ p: ['q', token], method: 'POST', req: { headers: {} }, res: {}, send: (res, st, b) => { post.status = st; post.body = b; return true; }, readBody: async () => ({ phone: '01000192313', accept: true }) });
  assert.equal(post.status, 200);
  assert.equal(w.gate.canQuote('SQ0001').allowed, true);

  // مسار تالت مش بتاعه
  assert.equal(await w.link.route({ p: ['q2', token], method: 'GET', req: { headers: {} }, res: {}, send: () => true, readBody: async () => ({}) }), false);
});
