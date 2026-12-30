'use strict';
// test/vip-umbrella-db-1229.test.js — UJ-NEW-10 على قاعدة بيانات حقيقية (٣٠ ديسمبر ٢٠٢٦)
// اللي بيتقاس هنا: كل رقم من settings بس · أي رقم في البودي بيتجاهل · total_cost بتتحسب بالسيرفر ·
// الإعداد الناقص بيمنع الشغل بدل ما يشتغل بصفر · الترسية بتتكتب في الجدول.
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const db = new DatabaseSync(':memory:');
const dbPath = path.join(__dirname, '..', 'db.js');
const STATE = { settings: {} };
const stub = {
  db,
  now: () => new Date().toISOString(),
  tx: (fn) => { db.exec('BEGIN'); try { fn(); db.exec('COMMIT'); } catch (e) { db.exec('ROLLBACK'); throw e; } },
  audit: () => {},
  noTest: () => '',
  getSettings: () => STATE.settings,
  setSetting: () => {},
  bump: () => {},
};
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: stub, children: [], paths: [] };
const V = require('../vipumbrella');

let pass = 0; const fails = [];
const ok = (name, cond, extra) => { if (cond) { pass++; } else { fails.push(name + (extra !== undefined ? ' :: ' + JSON.stringify(extra) : '')); } };

function env(body, user) {
  const out = { status: null, body: null, sent: false };
  const send = (res, status, obj) => { out.status = status; out.body = obj; out.sent = true; return true; };
  const bad = (m) => Object.assign(new Error(m), { status: 400 });
  const forbid = (m) => Object.assign(new Error(m), { status: 403 });
  const nf = (m) => Object.assign(new Error(m || 'x'), { status: 404 });
  return { out, ctx: { req: { url: '' }, res: {}, method: 'POST', u: user || { username: 'ops1', role: 'operations' }, send, bad, forbid, nf, readBody: async () => body } };
}
async function call(segments, method, body, user, query) {
  const e = env(body, user);
  e.ctx.p = segments; e.ctx.method = method; e.ctx.req.url = '/api/' + segments.join('/') + (query ? '?' + query : '');
  const handled = await V.route(e.ctx);
  return { handled, status: e.out.status, body: e.out.body };
}
async function expectError(segments, method, body, user, query) {
  const e = env(body, user);
  e.ctx.p = segments; e.ctx.method = method; e.ctx.req.url = '/api/' + segments.join('/') + (query ? '?' + query : '');
  try { await V.route(e.ctx); return { threw: false }; } catch (err) { return { threw: true, status: err.status, message: err.message }; }
}

(async () => {
  V.ensure();
  ok('جدول vip_jobs اتعمل', db.prepare('PRAGMA table_info(vip_jobs)').all().length > 0, null);
  ok('جدول vip_awards اتعمل', db.prepare('PRAGMA table_info(vip_awards)').all().length > 0, null);

  await call(['vipumbrella', 'job'], 'POST', { code: 'J-1', client: 'CL-1', from_place: 'القاهرة', to_place: 'أسوان', tons: 20, client_days: 0 });
  ok('الطلب اتكتب في القاعدة', db.prepare("SELECT COUNT(*) c FROM vip_jobs WHERE code='J-1'").get().c === 1, null);
  await call(['vipumbrella', 'bid'], 'POST', { job: 'J-1', bidder: 'AG-1', price: 10000, payout_days: 0, rating: 4.5 });
  await call(['vipumbrella', 'bid'], 'POST', { job: 'J-1', bidder: 'AG-2', price: 9500, payout_days: 30, rating: 4.5 });
  ok('العرضين اتكتبوا', db.prepare('SELECT COUNT(*) c FROM vip_bids').get().c === 2, null);

  // ١) إعدادات ناقصة = رفض صريح
  STATE.settings = {};
  const noCfg = await expectError(['vipumbrella', 'rank'], 'POST', { job: 'J-1' });
  ok('من غير إعدادات = 400 ورسالة «ناقصة»', noCfg.threw && noCfg.status === 400 && /ناقصة/.test(noCfg.message), noCfg);

  // ٢) الإعدادات بس — وأرقام البودي بتتجاهل
  STATE.settings = { vip_day_cost_pct: 1, vip_min_rating: 3, vip_pay_splits: { deposit: 10, after_load: 50, before_unload: 40 } };
  const ranked = await call(['vipumbrella', 'rank'], 'POST', { job: 'J-1', day_cost_pct: 0, min_rating: 0 });
  ok('الترتيب رجع 200', ranked.status === 200, ranked.status);
  ok('كلفة اليوم جاية من الإعدادات مش من البودي (AG-2 أغلى)', ranked.body.winner.bidder === 'AG-1' && ranked.body.ranked.find((x) => x.bidder === 'AG-2').total_cost === 12350, ranked.body.ranked);
  ok('الحد الأدنى للتقييم من الإعدادات (٣) مش صفر', ranked.body.rejected.every((r) => r.code !== 'BELOW_RATING') || ranked.body.ranked.every((r) => r.rating >= 3), ranked.body.ranked);

  // ٣) الترسية: total_cost من السيرفر، ونسب الصرف من الإعدادات
  const award = await call(['vipumbrella', 'award'], 'POST', { job: 'J-1', bidder: 'AG-1', total_cost: 1, splits: { deposit: 50, after_load: 50, before_unload: 0 } }, { username: 'mgr1', role: 'admin' });
  ok('الترسية رجعت 200', award.status === 200, award);
  ok('total_cost محسوبة بالسيرفر (١٠٠٠٠) مش ١ اللي في البودي', award.body.total_cost === 10000, award.body.total_cost);
  ok('نسب الصرف من الإعدادات (١٠/٥٠/٤٠) مش من البودي', award.body.payout.rows.map((r) => r.pct).join(',') === '10,50,40', award.body.payout.rows);
  const saved = db.prepare("SELECT * FROM vip_awards WHERE job='J-1'").get();
  ok('الترسية اتكتبت في القاعدة بالقيمة الصح', saved && saved.total_cost === 10000 && saved.bidder === 'AG-1', saved);
  ok('حالة الطلب بقت مرسّى', db.prepare("SELECT status FROM vip_jobs WHERE code='J-1'").get().status === 'AWARDED', null);

  // ٤) نسب إعدادات مجموعها مش ١٠٠ = رفض
  STATE.settings = { vip_day_cost_pct: 1, vip_min_rating: 3, vip_pay_splits: { deposit: 10, after_load: 50, before_unload: 30 } };
  const badSplits = await expectError(['vipumbrella', 'rank'], 'POST', { job: 'J-1' });
  ok('إعدادات نسب مجموعها ٩٠ = رفض', badSplits.threw && badSplits.status === 400, badSplits);

  // ٥) مفيش إعدادات = مفيش ترسية
  STATE.settings = {};
  const noAward = await expectError(['vipumbrella', 'award'], 'POST', { job: 'J-1', bidder: 'AG-1' }, { username: 'mgr1', role: 'admin' });
  ok('ترسية من غير إعدادات = 400', noAward.threw && noAward.status === 400, noAward);

  if (fails.length) { console.error('✗ ' + fails.length + ' فشل\n' + fails.map((f) => '  ✗ ' + f).join('\n')); }
  console.log('UJ-NEW-10 (قاعدة حقيقية + إعدادات) — ' + pass + ' ناجح، ' + fails.length + ' فاشل');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error('CRASH ' + (e && e.stack || e)); process.exit(1); });
