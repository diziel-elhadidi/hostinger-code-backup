'use strict';
// ============================================================================
// test/DEF-241-pod-alt-signature.test.cjs — DEF-241 (UJ-LOAD-28)
//   البند: «إثبات بديل: توقيع العميل» — لما صورة إثبات التسليم مش ممكنة، توقيع العميل على الشاشة
//   يتسجل كإثبات بديل في نفس مكان الإثباتات ومعلّم كبديل، ومحدش يقدر يسجل توقيع فاضي.
//   node test/DEF-241-pod-alt-signature.test.cjs
// ============================================================================
const { boot, harness, seed } = require('./_ujops');
const { D } = boot('def-241-alt-sig');
const H = harness();
const s = seed(D);
const PP = require('../podpolicy');

(async () => {
  D.update('operations', s.op, { status: 'تم التسليم' }, 'test');
  require('../compute').computeAll();

  // ١) توقيع حقيقي (SVG من الشاشة) بيتسجل كإثبات بديل
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0 L10 10"/></svg>';
  let r = null, err = null;
  try { r = PP.addAlt({ username: 'drv1', name: 'سواق' }, s.op, 'signature', svg); } catch (e) { err = e.message; }
  H.ok('DEF-241: توقيع العميل بيتسجل كإثبات بديل', !!r && r.ok === true && r.alt === true && r.kind === 'signature', err || JSON.stringify(r));

  const row = D.db.prepare("SELECT kind, name, note FROM attachments WHERE entity='operations' AND ref_code=? AND kind=?").get(String(s.op), PP.ALT_SIGN);
  H.ok('DEF-241: التوقيع متسجل في نفس جدول الإثباتات ومعلّم كبديل', !!row && /بديل/.test(String(row.name)), JSON.stringify(row || null));

  const aud = D.db.prepare("SELECT 1 FROM audit WHERE action='pod_alt_signature' AND entity='operations' AND code=?").get(String(s.op));
  H.ok('DEF-241: التسجيل متسجل في التدقيق', !!aud, 'audit pod_alt_signature');

  // ٢) توقيع فاضي مايتقبلش
  let e2 = null; try { PP.addAlt({ username: 'drv1' }, s.op, 'signature', 'x'); } catch (e) { e2 = e.message; }
  H.ok('DEF-241: توقيع فاضي بيترفض', !!e2 && /التوقيع/.test(String(e2)), String(e2));

  // ٣) النوع الغلط بيترفض
  let e3 = null; try { PP.addAlt({ username: 'drv1' }, s.op, 'photo', 'x'); } catch (e) { e3 = e.message; }
  H.ok('DEF-241: نوع إثبات غير معروف بيترفض', !!e3, String(e3));

  H.done();
})();
