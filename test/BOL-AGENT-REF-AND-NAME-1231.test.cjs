// BOL-AGENT-REF-AND-NAME — عيبان من مراجع الفحص أ (بند 4370، ٣١ ديسمبر ٢٠٢٦):
//   (١) خانة «المرجع» على البوليصة كانت بتتعرض بكود الوكيل (AG-P9) بدل مرجع العملية (OF-P9).
//   (٢) الاسم العربي للوكيل مكانش بيوصل للورقة — اللقطة كانت بتختار الإنجليزي دايمًا.
// الفحص بيبني اللقطة من القاعدة الحقيقية ويطبع الورقة، وبيقرا اللي اطبع فعلًا.
const H = require('./_evharness').boot('bol-agent-ref-name');
const D = H.D, assert = require('assert');
const BOL = require('../bol');
(async () => {
  H.ins('parties', { code: 'CL-B1', name: 'عميل بوليصة', name_ar: 'عميل بوليصة', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', is_test: 0 });
  H.ins('parties', { code: 'AG-P9', name: 'Fast Line Logistics', name_ar: 'فاست لاين للخدمات اللوجستية', type: 'وكيل', status: 'نشط', approval: 'معتمد', phone: '01000000009', is_test: 0 });
  H.ins('offers', { code: 'OF-P9', client: 'CL-B1', client_name: 'عميل بوليصة', status: 'تم الاتفاق', approval: 'معتمد', agent_code: 'AG-P9',
    date: '2026-12-29', from_place: 'القاهرة', to_place: 'أسيوط', cargo: 'حديد', tons: 20, price: 50000, trucks_needed: 1, is_test: 0 });
  H.ins('operations', { code: 'OP-P9', client: 'CL-B1', client_name: 'عميل بوليصة', offer: 'OF-P9', agent: 'AG-P9', status: 'جاري التنفيذ', approval: 'معتمد',
    from_place: 'القاهرة', to_place: 'أسيوط', start_date: '2026-12-29', delivery_date: '2027-01-10', is_test: 0 });
  D.bump();
  const trip = D.db.prepare('SELECT * FROM operations WHERE code=?').get('OP-P9');
  const snap = BOL.buildSnapshot(trip, {});
  const P = (snap && (snap.parties || (snap.parties === undefined && snap.agent ? snap : null))) || {};
  assert.ok(P && P.agent, 'اللقطة فيها الوكيل — المفاتيح: ' + Object.keys(snap || {}).join(','));
  const snapA = P;
  assert.strictEqual(snapA.agent.code, 'AG-P9', 'كود الوكيل محفوظ — الفعلي ' + snapA.agent.code);
  assert.strictEqual(String(snapA.agent.ref), 'OF-P9', 'خانة المرجع = مرجع العملية OF-P9 — الفعلي ' + snapA.agent.ref);
  assert.strictEqual(snapA.agent.name_ar, 'فاست لاين للخدمات اللوجستية', 'الاسم العربي محفوظ في اللقطة — الفعلي ' + snapA.agent.name_ar);
  assert.strictEqual(snapA.agent.name, 'Fast Line Logistics', 'والاسم الإنجليزي محفوظ كمان');
  const html = BOL.printHtml({ snapshot: snap }, Object.keys(BOL.BOL_COPIES)[0], {});
  const _txt = html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  assert.ok(/فاست لاين للخدمات اللوجستية/.test(html), 'الاسم العربي مطبوع على الورقة');
  assert.ok(/كود الوكيل:\s*AG-P9/.test(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')), 'كود الوكيل في سطر مستقل');
  assert.ok(/مرجع العملية:\s*OF-P9/.test(html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')), 'مرجع العملية في خانة المرجع');
  assert.ok(!/مرجع الوكيل:\s*AG-P9/.test(html.replace(/<[^>]+>/g, ' ')), 'مفيش «مرجع الوكيل: AG-P9» تاني');
  console.log('BOL-AGENT-REF-AND-NAME PASS ' + JSON.stringify({ ref: snapA.agent.ref, code: snapA.agent.code, name_ar: snapA.agent.name_ar }));
  H.done();
})().catch((e) => { console.error('FAILED: ' + (e && e.stack || e)); process.exit(1); });
