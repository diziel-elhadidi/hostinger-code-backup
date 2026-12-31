'use strict';
// ============================================================================
// test/DEF-382-watch-link-route.test.cjs — DEF-382 (PUBLIC-LINK-404-W-TOKEN-PORTAL)
//   البند: /w/<token> بيرجع 404 مطابق للمسار العشوائي — الرابط بيتولّد (server.js:1927)
//   ومالوش أي route. الفحص: التوكن الصالح بيفتح صفحة التتبع المقيّدة، والغلط/الملغي 404،
//   ومفيش أي بيانات حساسة (تليفون سواق / أسعار / هامش) في الصفحة.
//   node test/DEF-382-watch-link-route.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-382-watch');
const H = harness();
const s = seed(D);
const TR = require('../track');
const PT = require('../pubtrack');

function fakeRes() {
  return { code: 0, headers: {}, body: '', writeHead(c, h) { this.code = c; this.headers = h || {}; }, end(b) { this.body = String(b || ''); } };
}
const hit = async (parts) => { const res = fakeRes(); const handled = await PT.watchRoute({ req: {}, res, p: parts, method: 'GET', ip: '10.0.0.9' }); return { handled, code: res.code, body: res.body }; };

(async () => {
  const L = TR.ensureWatch(s.op, 'test');
  H.ok('DEF-382: رابط المتابعة بيتولّد بتوكن', !!L && !!L.wtoken, JSON.stringify(L && { token: !!L.token, wtoken: !!L.wtoken }));

  const good = await hit(['w', String(L && L.wtoken)]);
  H.ok('DEF-382: /w/<توكن صالح> بيخدم صفحة (مش 404)', good.handled === true && good.code === 200, 'code=' + good.code + ' handled=' + good.handled);
  H.ok('DEF-382: الصفحة صفحة تتبع فعلية', /<html/i.test(good.body) && good.body.length > 200, 'len=' + good.body.length);
  H.ok('DEF-382: مفيش تليفون سواق في الصفحة العامة', !/01\d{9}/.test(good.body), 'لقيت رقم تليفون');
  H.ok('DEF-382: مفيش أسعار/هامش في الصفحة العامة', !/(هامش|سعر المورد|سعر العربية|عمولة)/.test(good.body));

  const bad = await hit(['w', 'not-a-real-token']);
  H.ok('DEF-382: توكن غلط = 404', bad.handled === true && bad.code === 404, 'code=' + bad.code);

  D.db.prepare('UPDATE track_links SET revoked=1 WHERE operation=?').run(String(s.op));
  const rev = await hit(['w', String(L && L.wtoken)]);
  H.ok('DEF-382: توكن ملغي = 404', rev.handled === true && rev.code === 404, 'code=' + rev.code);

  H.ok('DEF-382: مسار تاني مش بيتأثر', (await hit(['t', 'X'])) .handled === false, 'watchRoute ماسكش /t');
  H.done();
})();
