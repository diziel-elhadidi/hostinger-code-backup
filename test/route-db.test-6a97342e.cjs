'use strict';

/**
 * test/route-db.test.cjs — المسار اللي server.js بينادي عليه فعلًا
 * (هو اللي وقع: الموديول كان بيصدّر createQuoteConfirmLink بس، من غير route)
 * node --test test/route-db.test.cjs
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const R = require('../salesconfirmlink.js');
const { ensure: ensureStore, gate } = require('../salesconfirmstore.js');

function dbWithQuotes() {
  const db = new DatabaseSync(':memory:');
  ensureStore(db);
  R.ensure(db);
  db.exec("CREATE TABLE IF NOT EXISTS sales_quotes (code TEXT PRIMARY KEY, no TEXT, client_name TEXT, lines TEXT)");
  db.prepare('INSERT INTO sales_quotes (code,no,client_name,lines) VALUES(?,?,?,?)').run(
    'SQ9', 'Q-2026-1217-77', 'شركة النور',
    JSON.stringify([{ from: 'العاشر من رمضان', to: 'الإسكندرية', price: 9000 }, { from: 'العاشر من رمضان', to: 'المنيا', price: 18000 }])
  );
  return db;
}

function call(handler, token, method, body, accept) {
  const out = { status: null, body: null, handled: null };
  return Promise.resolve(handler({
    p: ['q', token], method: method,
    req: { headers: { accept: accept || 'application/json' } }, res: {},
    ip: '1.2.3.4',
    send: (res, st, b) => { out.status = st; out.body = b; return true; },
    readBody: async () => body || {}
  })).then((h) => { out.handled = h; return out; });
}

test('الموديول بيصدّر route() وmakeRoute() — اللي server.js بينادي عليه', () => {
  assert.equal(typeof R.route, 'function', 'route مش موجودة على الموديول');
  assert.equal(typeof R.makeRoute, 'function');
  assert.equal(typeof R.quoteFromDb, 'function');
});

test('route على قاعدة فيها sales_quotes: GET بيرجّع العرض من الجدول', async () => {
  const db = dbWithQuotes();
  const handler = R.makeRoute({ db });
  const link = R.createQuoteConfirmLink({ db: db, gate: gate(db), getQuote: R.quoteFromDb({ db: db }) });
  const { token } = link.issueLink('SQ9', 'sales-user');

  const out = await call(handler, token, 'GET');
  assert.equal(out.handled, true);
  assert.equal(out.status, 200);
  assert.equal(out.body.number, 'Q-2026-1217-77');
  assert.equal(out.body.client_name, 'شركة النور');
  assert.equal(out.body.total, 27000);
  assert.equal(out.body.lines.length, 2);
  assert.equal(out.body.confirmed, false);
});

test('route: POST بيسجّل التأكيد وبعدها البوابة بتفتح', async () => {
  const db = dbWithQuotes();
  const handler = R.makeRoute({ db });
  const link = R.createQuoteConfirmLink({ db: db, gate: gate(db), getQuote: R.quoteFromDb({ db: db }) });
  const { token } = link.issueLink('SQ9', 'sales-user');

  assert.equal(gate(db).canQuote('SQ9').allowed, false);
  const post = await call(handler, token, 'POST', { phone: '01000192313', accept: true });
  assert.equal(post.status, 200);
  assert.equal(post.body.ok, true);
  assert.ok(post.body.confirmed_at);
  assert.equal(gate(db).canQuote('SQ9').allowed, true);
  assert.equal(gate(db).canActivate('SQ9', { quoteNumber: 'Q-2026-1217-77' }).allowed, true);
});

test('route: توكن لعرض مش موجود في القاعدة = 404', async () => {
  const db = dbWithQuotes();
  const handler = R.makeRoute({ db });
  const link = R.createQuoteConfirmLink({ db: db, gate: gate(db), getQuote: R.quoteFromDb({ db: db }) });
  const { token } = link.issueLink('SQ404', 'sales-user');
  const out = await call(handler, token, 'GET');
  assert.equal(out.status, 404);
});

test('route: مسار تاني بيرجّع false مش throw', async () => {
  const db = dbWithQuotes();
  const handler = R.makeRoute({ db });
  const res = await handler({ p: ['sales-quotes', 'SQ9'], method: 'GET', req: {}, res: {}, send: () => true, readBody: async () => ({}) });
  assert.equal(res, false);
});

test('route: نفس القاعدة بترجع نفس المسار (مش بيتبني كل طلب)', () => {
  const db = dbWithQuotes();
  const D = { db: db };
  assert.equal(R.makeRoute(D), R.makeRoute(D));
});

test('route: من غير قاعدة بترمي خطأ واضح', () => {
  assert.throws(() => R.makeRoute({}), /محتاج D\.db/);
});

test('quoteFromDb: صف بخطوط مش JSON مايكسرش', () => {
  const db = dbWithQuotes();
  db.prepare('INSERT INTO sales_quotes (code,no,client_name,lines) VALUES(?,?,?,?)').run('SQBAD', 'Q-1', 'عميل', 'not-json');
  const q = R.quoteFromDb({ db: db })('SQBAD');
  assert.equal(q.total, 0);
  assert.deepEqual(q.lines, []);
  assert.equal(q.number, 'Q-1');
});
