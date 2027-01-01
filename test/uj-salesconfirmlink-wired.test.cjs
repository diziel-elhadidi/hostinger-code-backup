'use strict';
// test/uj-salesconfirmlink-wired.test.cjs — بند ٤٠٨ + ١٦٨ (قرار محمد ١٧ ديسمبر): رابط تأكيد العميل على عرض السعر.
// العيب: salesconfirmlink.js كامل (توكن + صفحة + تسجيل تأكيد) ومش متوصل بأي راوت في server.js — يعني
// العميل ماعندهوش طريقة يأكّد عرضه من غير حساب.
const H = require('./_ujops');
const { D } = H.boot('qcf');
const t = H.harness();
const SL = require('../salesconfirmlink');

SL.ensure(D.db);
const nowIso = new Date().toISOString();
D.db.prepare('INSERT INTO sales_quotes(code,no,client_name,brand,status,lines,created_at) VALUES(?,?,?,?,?,?,?)')
  .run('SQ-1', 'Q-1001', 'شركة النيل', 'diziel', 'مسودة', JSON.stringify([{ from: 'القاهرة', to: 'الإسكندرية', price: 5000, currency: 'EGP' }]), nowIso);
D.db.prepare('INSERT INTO sales_confirm_links(token,quote,created_at,created_by,revoked) VALUES(?,?,?,?,0)').run('TOK-1', 'SQ-1', nowIso, 'sales1');

const route = SL.makeRoute(D);
const mk = (method, p, body, accept) => {
  let out = null; const headers = accept ? { accept } : {};
  const ctx = { p, method, ip: '10.1.1.1', req: { headers }, res: { writeHead: () => {}, end: () => {} },
    send: (res, code, b) => { out = { code, body: b }; return true; }, readBody: async () => body || {} };
  return { ctx, get: () => out };
};

(async () => {
  const g = mk('GET', ['public', 'quote-confirm', 'TOK-1']);
  await route(g.ctx);
  t.ok(g.get() && g.get().code === 200, 'الرابط العام بيرجّع ملخّص العرض (200)', g.get() && g.get().code);
  t.ok(g.get() && g.get().body && g.get().body.number === 'Q-1001', 'رقم العرض ظاهر', g.get() && g.get().body && g.get().body.number);
  t.ok(g.get() && g.get().body && g.get().body.total === 5000, 'إجمالي العرض محسوب من بنوده', g.get() && g.get().body && g.get().body.total);
  t.ok(g.get() && g.get().body && g.get().body.confirmed === false, 'قبل التأكيد: confirmed=false', g.get() && g.get().body && g.get().body.confirmed);

  const bad = mk('GET', ['public', 'quote-confirm', 'NOPE']);
  await route(bad.ctx);
  t.ok(bad.get() && bad.get().code === 404, 'توكن غلط = 404', bad.get() && bad.get().code);

  const noPhone = mk('POST', ['public', 'quote-confirm', 'TOK-1'], { accept: true, phone: '123' });
  await route(noPhone.ctx);
  t.ok(noPhone.get() && noPhone.get().code === 400, 'من غير رقم صحيح = 400', noPhone.get() && noPhone.get().code);

  const ok = mk('POST', ['public', 'quote-confirm', 'TOK-1'], { accept: true, phone: '01000000001' });
  await route(ok.ctx);
  t.ok(ok.get() && ok.get().code === 200 && ok.get().body && ok.get().body.ok === true, 'التأكيد اتسجل (200)', ok.get() && ok.get().code);
  const row = D.db.prepare('SELECT used_at, phone FROM sales_confirm_links WHERE token=?').get('TOK-1');
  t.ok(!!row.used_at && row.phone === '01000000001', 'وقت التأكيد والرقم اتسجلوا على الرابط', JSON.stringify(row));

  const again = mk('POST', ['public', 'quote-confirm', 'TOK-1'], { accept: true, phone: '01000000001' });
  await route(again.ctx);
  t.ok(again.get() && again.get().code === 409, 'تأكيد تاني = 409 (مش بيتسجل مرتين)', again.get() && again.get().code);

  const g2 = mk('GET', ['public', 'quote-confirm', 'TOK-1']);
  await route(g2.ctx);
  t.ok(g2.get() && g2.get().body && g2.get().body.used === true, 'بعد التأكيد: used=true', g2.get() && g2.get().body && g2.get().body.used);

  const html = mk('GET', ['public', 'quote-confirm', 'TOK-1'], null, 'text/html');
  await route(html.ctx);
  t.ok(html.get() && html.get().code === 200, 'طلب المتصفح (text/html) بياخد الصفحة', html.get() && html.get().code);

  // حد المحاولات على المسار العام: ٣٠/دقيقة لكل IP (TR.tooMany بيرجّع true لما يتعدى)
  const hits = new Map();
  const tooMany = (k, n) => { const v = (hits.get(k) || 0) + 1; hits.set(k, v); return v > n; };
  const RL = SL.makeRoute(D, { tooMany });
  const ip = '10.9.9.9';
  const call = (i) => { let out = null; const ctx = { p: ['public', 'quote-confirm', 'TOK-1'], method: 'GET', ip, req: { headers: {} }, res: {},
    send: (res, code, b) => { out = { code }; return true; }, readBody: async () => ({}) }; return RL(ctx).then(() => out); };
  let last = null; for (let i = 0; i < 30; i++) last = await call(i);
  t.ok(last && last.code === 200, 'أول ٣٠ محاولة بيعدّوا', last && last.code);
  const over = await call(31);
  t.ok(over && over.code === 429, 'المحاولة ٣١ بترجع 429', over && over.code);

  // الصفحة مافهاش بيانات عميل زيادة عن الملخّص
  const pageCtx = { p: ['public', 'quote-confirm', 'TOK-1'], method: 'GET', ip: '10.1.1.1', req: { headers: { accept: 'text/html' } },
    res: { writeHead: () => {}, end: () => {} }, send: () => true, readBody: async () => ({}) };
  try { require('../salesconfirmlink').makeRoute(D)(pageCtx); } catch (e) {}
  const SRC = H.read('salesconfirmlink.js');
  const pageFn = SRC.slice(SRC.indexOf('function pageHtml'), SRC.indexOf('async function route'));
  t.ok(!/national|قومي|phone_masked|address|العنوان/.test(pageFn), 'الصفحة مافيهاش رقم قومي ولا موبايل مخزّن ولا عنوان', '');
  t.ok(/b\.number/.test(pageFn) && /b\.client_name/.test(pageFn) && /b\.total/.test(pageFn), 'الصفحة بتعرض رقم العرض والعميل والإجمالي بس', '');

  const srv = H.read('server.js');
  t.ok(/require\('\.\/salesconfirmlink'\)\.route\(/.test(srv), 'server.js فعلًا بينادي salesconfirmlink.route', 'مش متوصل');
t.ok(/salesconfirmlink'\)\.route\(\{[^}]*tooMany/.test(srv), 'server.js بيمرّر حد المحاولات (tooMany) للمسار', 'مفيش حد');
  t.done();
})();
