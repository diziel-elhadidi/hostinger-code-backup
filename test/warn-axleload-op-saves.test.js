'use strict';
// ============================================================================
// WARN-AXLELOAD-OP-SAVES — بوابة الحمولة الافتراضية (warn) مايصحّ تمنع حفظ النقلة
//   ٢٥ ديسمبر ٢٠٢٦: DEF_MODE في warngate اتغيّر من off لـ warn، يعني فحص الحمولة بقى
//   بيتنفذ لأول مرة على كل نقلة عليها tons. العربية هنا ملهاش تكوين محاور، فالحد
//   الافتراضي من الإعدادات (axle_default_limit_ton = 40) والحمولة 45 طن (زيادة 62%).
//   المطلوب: 200 والنقلة اتحفظت بـ30 + صف واحد في dz_axleload_warn.
//   قبل الباتش (c10b8612): الوضع الافتراضي off ⇒ البوابة مش بتتنفذ ⇒ مفيش صف ⇒ التيست بيفشل.
//   node test/warn-axleload-op-saves.test.js
// ============================================================================
const H = require('./_evharness').boot('warnaxle');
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
  H.ins('parties', { code: 'CL-AX', name: 'عميل حمولة', type: 'عميل مباشر', kind: 'client', status: 'نشط', approval: 'معتمد', pay_terms: 'كاش', credit_days: 0, phone: '01000000111' });
  H.ins('trucks', { code: 'TR-AX', plate: 'AX-1', status: 'نشط', approval: 'معتمد' });
  H.ins('operations', { code: 'OP-AX', client: 'CL-AX', truck: 'TR-AX', status: 'مؤكدة', approval: 'معتمد', start_date: today, tons: 10, date: today });
  H.D.setSetting('axle_default_limit_ton', 40);   // الحد الافتراضي من الإعدادات (العربية ملهاش تكوين محاور) — ٤٠ طن
  try { H.D.bump(); } catch (e) { }

  H.ok(W.mode('axleload') === 'warn', '٠) الوضع الافتراضي لبوابة الحمولة warn (مش off)', W.mode('axleload'));

  try { const ds = JSON.parse(JSON.stringify((H.D.getSettings() || {}).docscore || {})); ds.gates = { trucks: { min: 0 }, drivers: { min: 0 } }; ds.project = { min: 0 }; H.D.setSetting('docscore', ds); H.D.bump(); } catch (e) { }   // بوابة المستندات مش موضوع الاختبار
  const u = H.user('qa-ax', 'admin', { email_verified: 1 });
  const ck = H.sess(u);
  const before = rows('axleload');

  const r = await H.call('PUT', '/api/operations/OP-AX', { cookie: ck, body: { tons: 45 } });
  H.ok(r.status === 200, '١) تعديل الحمولة لـ45 طن (٦٢٪ فوق الحد) في وضع warn = ٢٠٠ (النقلة مش بتترفض)', r.status + ' ' + String((r.json && r.json.error) || r.body || '').slice(0, 200));

  const row = H.db.prepare('SELECT tons FROM operations WHERE code=?').get('OP-AX') || {};
  H.ok(Number(row.tons) === 45, '٢) الحمولة الجديدة (45) اتحفظت فعلاً على النقلة', row.tons);

  const after = rows('axleload');
  H.ok(after === before + 1, '٣) صف واحد اتسجل في dz_axleload_warn للحالة اللي كانت هتترفض', 'before=' + before + ' after=' + after);
  H.done();
})().catch((e) => { console.error((e && e.stack) || e); process.exit(1); });
