// test/ka-route-reachable.test.js — عيب-٣ (2026-12-25): هاندلرز كبار العملاء بعد `throw nf()` كانوا كود ميت.
// اللي بيتثبت هنا: كل مسار بيوصل لهاندلره (مش 404 فاضي)، والحاجز الدوريّ شغال، والبادئة التانية (ka) ما اتكسرتش.
const mkErr = (m, st) => Object.assign(new Error(m), { status: st, code: st });
const ka = require('../keyaccounts');
let n = 0;
const ok = (c, m, x) => { n++; if (!c) { console.error('✗ ' + m, x === undefined ? '' : JSON.stringify(x)); process.exitCode = 1; } else console.log('✓ ' + m); };
const admin = { role: 'admin', username: 'qa.route.test' };
async function call(user, seg, method, body, query) {
  const out = { code: 0, body: null, thrown: null };
  const ctx = {
    req: { headers: {}, method }, res: { setHeader() {}, end() {} },
    url: new URL('http://l/api/' + seg.join('/') + (query ? '?' + query : '')),
    p: seg, method, u: user, send: (r, c, b) => { out.code = c; out.body = b; return true; },
    readBody: async () => body || {},
    forbid: (m) => mkErr(m, 403), nf: (m) => mkErr(m, 404), bad: (m) => mkErr(m, 400),
  };
  try { await ka.route(ctx); } catch (e) { out.thrown = { status: e.status || null, message: e.message }; }
  return out;
}
(async () => {
  const report = await call(admin, ['key-accounts', 'report'], 'GET');
  ok(report.code === 200, 'تقرير كبار العملاء بيرد ٢٠٠', report.thrown);
  const tiers = await call(admin, ['key-accounts', 'tiers'], 'GET');
  ok(tiers.code === 200 && Array.isArray(tiers.body.tiers), 'قراءة التصنيفات ٢٠٠', tiers.thrown);
  const prio = await call(admin, ['key-accounts', 'priority'], 'GET', null, 'client=QA-X');
  ok(prio.code === 200, 'أولوية الإسناد ٢٠٠', prio.thrown);
  const board = await call(admin, ['key-accounts'], 'GET');
  ok(board.code === 200 && !!board.body, 'لوحة كبار العملاء بتوصل (كانت ٤٠٤)', board.thrown);
  const reviews = await call(admin, ['key-accounts', 'reviews'], 'GET');
  ok(reviews.code === 200, 'مراجعات السقف بتوصل (كانت ٤٠٤)', reviews.thrown);
  const sla = await call(admin, ['key-accounts', 'sla-doc'], 'GET');
  ok(sla.thrown && sla.thrown.status === 400, 'sla-doc بيوصل لهاندلره (٤٠٠ «حدد العميل» مش ٤٠٤ فاضي)', sla.thrown);
  const tier = await call(admin, ['key-accounts', 'tier'], 'POST', { party: 'NO-SUCH', tier: 'B', reason: 'x' });
  ok(tier.thrown && tier.thrown.status === 404 && /العميل غير موجود/.test(tier.thrown.message),
    'حفظ تصنيف العميل بيوصل لهاندلره (٤٠٤ برسالة، مش ٤٠٤ فاضي)', tier.thrown);
  const classify = await call(admin, ['key-accounts', 'classify'], 'POST', {});
  ok(classify.code === 200 && classify.body && classify.body.ok === true, 'التصنيف الآلي بيرد ٢٠٠', classify.thrown);
  const acc = await call({ role: 'accountant', username: 'qa.acc' }, ['key-accounts', 'tier'], 'POST', { party: 'X', tier: 'B', reason: 'y' });
  ok(acc.thrown && acc.thrown.status === 403, 'المحاسب لسه ممنوع من التصنيف اليدوي (٤٠٣)', acc.thrown);
  const other = await call(admin, ['parts', 'warehouses'], 'GET');
  ok(!other.code && !other.thrown, 'بادئة تانية (parts) بترجع false من غير ما تتناول', { code: other.code, thrown: other.thrown });
  const kaPrefix = await call(admin, ['ka', 'report'], 'GET');
  ok(kaPrefix.code === 200, 'البادئة القديمة (ka) لسه شغالة', kaPrefix.thrown);
  console.log('ka-route-reachable: ' + n + ' فحص');
})();
