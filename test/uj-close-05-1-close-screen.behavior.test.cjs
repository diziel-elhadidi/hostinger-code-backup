'use strict';
// needs: empty-db
// ============================================================================
// UJ-CLOSE-05-1 — العميل بيشوف شاشة موافقة الإقفال على النقلة
//   العيب: العميل كان بيشوف «تم التسليم» وبس — الراوت اللي بيوافق على الإقفال
//   (settle-ok) موجود من غير أي واجهة بتناديه، فالعميل مايقدرش يوافق ولا يرفض،
//   والإقفال بيقف مستني.
//   القياس سلوكي: بيانات شاشة النقلة للعميل — بنود الإقفال والفرق بين المتفق
//   والنهائي وحالة الإقفال.
//   الإصلاح: f480fef3 · الأب: 00ec3319
//   node test/uj-close-05-1-close-screen.behavior.test.cjs
// ============================================================================
const H = require('./_evharness').boot('close051');
const P = require('../portal');
(async () => {
  H.ins('parties', { code: 'CL-CL1', name: 'شركة الإقفال', type: 'عميل', phone: '01000009001', status: 'نشط', approval: 'معتمد' });
  H.ins('offers', { code: 'OF-CL1', client: 'CL-CL1', status: 'تم الاتفاق', from_place: 'القاهرة', to_place: 'الإسكندرية' });
  H.ins('operations', { code: 'OP-CL1', offer: 'OF-CL1', client: 'CL-CL1', status: 'تم التسليم', approval: 'معتمد', c_rate: 1000, client_price: 1000, cinv: 1150, c_road: 150, c_cur: 'EGP', start_date: '2026-12-10', delivery_date: '2026-12-12' });
  const uid = H.user('qa-client', 'portal', { party: 'CL-CL1' });
  H.db.prepare('UPDATE users SET perms=? WHERE id=?').run(JSON.stringify({ accounts: true, map: true }), uid);
  const u = H.db.prepare('SELECT * FROM users WHERE id=?').get(uid);
  let s = null, err = null;
  try { s = P.oneShipment(u, 'OP-CL1'); } catch (e) { err = e; }
  H.ok('شاشة النقلة بتتقرا للعميل', !!s && !err, err && err.message);
  const c = (s && s.close) || null;
  H.ok('وفيها بلوك الإقفال', !!c, s && Object.keys(s).slice(0, 8).join(','));
  H.ok('ومحتاج موافقة العميل دلوقتي', !!(c && c.need === true), c && c.need);
  H.ok('وحالته «مستنية موافقة العميل»', !!(c && c.state === 'مستنية موافقة العميل'), c && c.state);
  H.ok('والفرق بين المتفق والنهائي محسوب صح', !!(c && c.diff && typeof c.diff.agreed === 'number' && typeof c.diff.final === 'number' && c.diff.delta === Math.round((c.diff.final - c.diff.agreed) * 100) / 100), c && JSON.stringify(c.diff));
  H.ok('وبنود الإقفال موجودة', !!(c && Array.isArray(c.items) && c.items.length > 0), c && (c.items || []).length);
  H.ok('ومستندات الإقفال مذكورة', !!(c && c.docs && Array.isArray(c.docs.missing)), c && c.docs);
  process.exit(H.done ? H.done() : (H.fails ? 1 : 0));
})();
