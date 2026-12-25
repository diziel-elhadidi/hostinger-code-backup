'use strict';
// ============================================================================
// WARN-ONE-ROW-PER-EVENT — البوابة في وضع warn بتكتب صف واحد لكل حدث، مش اتنين
//   ٢٥ ديسمبر ٢٠٢٦: مع تحويل الافتراضي لـ warn، مسار axleload.gateOp بينادي
//   warngate.gate (اللي بيسجل لوحده) وبعدين warngate.log تاني في فرع opts.warn —
//   يعني الحدث الواحد بيتسجل مرتين. التقرير بيقول «كل حالة كانت هتترفض» — الرقم
//   لازم يساوي عدد الحالات، والا العدّاد بيضاعف.
//   قبل الباتش (c10b8612): الوضع off ⇒ صفر صفوف ⇒ التيست بيفشل.
//   node test/warn-one-row-per-event.test.js
// ============================================================================
const H = require('./_evharness').boot('warnone');
const W = require('../warngate');
const rows = (n) => {
  const t = W.tbl(n);
  try {
    const ex = H.db.prepare("SELECT COUNT(*) c FROM sqlite_master WHERE type='table' AND name=?").get(t).c;
    if (!ex) return 0;
    return H.db.prepare('SELECT COUNT(*) c FROM "' + t + '"').get().c;
  } catch (e) { console.log('  [rows err] ' + String((e && e.message) || e).slice(0, 140)); return -1; }
};

(async () => {
  const today = new Date().toISOString().slice(0, 10);
  // تكوين محاور حقيقي: ٧ + ١٣ + ٢٠ = ٤٠ طن حد قانوني مكتوب (الوزن الفارغ المقدر ٣٠ طن لقلاب)
  H.ins('axle_configs', { code: 'A90', seq: 90, title: '٣ محاور قلاب (اختبار)', vehicle: 'قلاب', axles_json: '[7,13,20]', axle_count: 3, printed_tons: 40, axle_sum: 40, verified: 1, active: 1, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
  H.ins('parties', { code: 'CL-ONE', name: 'عميل صف واحد', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'كاش', credit_days: 0, phone: '01000000551' });
  H.ins('trucks', { code: 'TR-ONE', plate: 'ONE-1', status: 'نشط', approval: 'معتمد', axle_config: 'A90' });
  H.ins('operations', { code: 'OP-ONE', client: 'CL-ONE', truck: 'TR-ONE', status: 'مؤكدة', approval: 'معتمد', start_date: today, date: today, tons: 5 });
  try { H.D.bump(); } catch (e) { }

  H.ok(W.mode('axleload') === 'warn', '٠) وضع الحمولة الافتراضي warn', W.mode('axleload'));

  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }   // بوابة المستندات مش موضوع الاختبار
  const u = H.user('qa-one', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const before = rows('axleload');

  // ٤٠ طن حمولة + ٣٠ طن فارغ = ٧٠ إجمالي على حد ٤٠ = زيادة ٧٥٪ ⇒ شريحة block (كانت هتترفض)
  const r = await H.call('PUT', '/api/operations/OP-ONE', { cookie: ck, body: { tons: 40 } });
  H.ok(r.status === 200, '١) تعديل لـ٤٠ طن حمولة (٧٥٪ فوق الحد) في وضع warn = ٢٠٠', r.status + ' ' + String((r.json && r.json.error) || r.body || '').slice(0, 200));

  const after = rows('axleload');
  H.ok(after - before === 1, '٢) حدث واحد ⇒ صف واحد بالظبط في dz_axleload_warn', 'before=' + before + ' after=' + after + ' (الفرق ' + (after - before) + ')');

  const detail = (() => { try { return H.db.prepare('SELECT ref, detail FROM "' + W.tbl('axleload') + '" ORDER BY id DESC LIMIT 1').get() || {}; } catch (e) { return {}; } })();
  H.ok(String(detail.ref || '') === 'OP-ONE', '٣) الصف مربوط بالنقلة (ref)', detail.ref);
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
