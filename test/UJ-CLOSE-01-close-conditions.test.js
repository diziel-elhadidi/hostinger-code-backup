'use strict';
// UJ-CLOSE-01 — شروط الإقفال المالي على السيرفر، ومنع الإقفال الناقص (٣١ ديسمبر ٢٠٢٦)
//   الترتيب اللي السيرفر بيفرضه فعلًا على PUT /api/operations/<code> {status:'مقفلة مالياً'}:
//     (١) ورق العربية كامل (نسبة التوثيق ≥ الحد) · (٢) إثبات تسليم بعد تاريخ القطع — «لا استثناء»
//     (٣) تسوية المورد معتمدة أو أجل مسجل (سبب + تاريخ) · (٤) فاتورة أو سبب مكتوب (fin_close_reason ≥ ٥ حروف)
//   والقفل التاني على نقلة مقفولة مرفوض.
// node test/UJ-CLOSE-01-close-conditions.test.js
const H = require('./_evharness').boot('uj-close-01');
const D = H.D;
const CD = require('../closedocs');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const msgOf = (r) => { const j = J(r); return (j && (j.error || j.message || j.code)) || String(r.body || '').slice(0, 220); };
const raw = (sql, ...v) => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare(sql).run(...v); } finally { d.close(); } };
const att = (entity, code, kind) => H.ins('attachments', { entity, ref_code: code, kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa', review: 'معتمد', review_at: D.now(), is_test: 0 });

(async () => {
try {
  const acct = H.sess(H.user('ujc_acct', 'accountant'));
  H.ins('parties', { code: 'UJC-P', name: 'عميل', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
  H.ins('trucks', { code: 'UJC-T', head_plate: 'ط ص 77', type: 'جامبو', status: 'في عملية', approval: 'معتمد', tons: 25, head_exp: '2027-12-31', insurance_exp: '2027-12-31', is_test: 0 });
  H.ins('offers', { code: 'UJC-O', client: 'UJC-P', from_place: 'القاهرة', to_place: 'أسيوط', status: 'تم الاتفاق', approval: 'معتمد', date: '2026-12-28', tons: 20, calc: 'بالوزن (طن)', unit: 'طن' });
  H.ins('operations', { code: 'UJC-OP', offer: 'UJC-O', truck: 'UJC-T', status: 'تم التسليم', start_date: '2026-12-28', delivery_date: '2026-12-29', is_test: 0, c_amt: 20000, c_rate: 1000 });
  D.bump();
  const close = (extra) => H.call('PUT', '/api/operations/UJC-OP', { cookie: acct, body: Object.assign({ status: 'مقفلة مالياً' }, extra || {}) });
  const status = () => (D.withTest(() => D.db.prepare('SELECT status FROM operations WHERE code=?').get('UJC-OP')) || {}).status;

  // ---------- ١) ورق العربية ناقص ⇒ مرفوض بالاسم ----------
  let r = await close();
  ok(r.status === 400 && /توثيق العربية/.test(msgOf(r)), '١) إقفال بلا ورق العربية ⇒ مرفوض برسالة التوثيق', r.status + ' ' + msgOf(r));
  ok(/إثبات الملكية|صور العربية/.test(msgOf(r)), '٢) الرسالة بتسمّي الناقص', msgOf(r));
  ok(status() === 'تم التسليم', '٣) النقلة مااتقفلتش', status());
  const rev = CD.review('UJC-OP');
  ok(rev.can_close === false && rev.blocking.length > 0, '٤) closedocs.review بيقول ماينفعش وبيسمّي الناقص', JSON.stringify(rev.blocking));

  // ---------- ٢) ورق كامل، بلا إثبات تسليم ⇒ مرفوض، «لا استثناء» ----------
  for (const k of ['إثبات ملكية', 'صورة العربية — أمامي']) att('trucks', 'UJC-T', k);
  D.bump();
  r = await close();
  ok(r.status === 400 && /إثبات تسليم/.test(msgOf(r)), '٥) بلا POD بعد تاريخ القطع ⇒ مرفوض', r.status + ' ' + msgOf(r));
  ok(/لا استثناء/.test(msgOf(r)), '٦) الرسالة بتقول إن مفيش استثناء من قاعدة POD', msgOf(r));

  // ---------- ٣) مع POD، تسوية المورد ناقصة ⇒ مرفوض ----------
  att('operations', 'UJC-OP', 'إثبات تسليم (POD)');
  D.bump();
  r = await close();
  ok(r.status === 400 && /تسوية المورد/.test(msgOf(r)), '٧) بلا تسوية مورد أو أجل ⇒ مرفوض', r.status + ' ' + msgOf(r));

  // ---------- ٤) مع أجل مورد، فاتورة ناقصة ⇒ مرفوض بسبب مكتوب ----------
  raw("UPDATE operations SET spay_defer_reason='أجل متفق عليه مع المورد', spay_defer_at='2026-12-30' WHERE code='UJC-OP'"); D.bump();
  r = await close();
  ok(r.status === 400 && /فاتورة/.test(msgOf(r)), '٨) بلا فاتورة وبلا سبب ⇒ مرفوض', r.status + ' ' + msgOf(r));
  ok(status() === 'تم التسليم', '٩) النقلة لسه مااتقفلتش بعد كل الرفض', status());

  // ---------- ٥) فاتورة موجودة ⇒ الإقفال بيعدي ----------
  H.ins('invoices', { invoice_no: 'INV-UJC-1', op_code: 'UJC-OP', status: 'صادرة', total: 20000, issue_date: '2026-12-30', date: '2026-12-30', created_at: D.now(), created_by: 'qa' });
  D.bump();
  r = await close();
  ok(r.status === 200, '١٠) بفاتورة ⇒ الإقفال نجح', r.status + ' ' + msgOf(r));
  ok(status() === 'مقفلة مالياً', '١١) الحالة بقت «مقفلة مالياً»', status());

  // ---------- ٦) القفل التاني مرفوض ----------
  const before2 = JSON.stringify(D.withTest(() => D.db.prepare('SELECT status, settled, settled_at FROM operations WHERE code=?').get('UJC-OP')));
  r = await close();
  const after2 = JSON.stringify(D.withTest(() => D.db.prepare('SELECT status, settled, settled_at FROM operations WHERE code=?').get('UJC-OP')));
  ok((r.status >= 400) || (J(r) && Array.isArray(J(r).changed) && J(r).changed.length === 0), '١٢) قفل تاني: مرفوض أو مفيش تغيير فعلي (مش نجاح كاذب)', r.status + ' ' + String(r.body).slice(0, 120));
  ok(before2 === after2 && status() === 'مقفلة مالياً', '١٣) النقلة فضلت مقفولة ومااتغيّرش فيها حاجة', before2);

  // ---------- ٧) النزاع المفتوح مايمنعش (قرار UJ-DISP-10-1) ----------
  const rev2 = CD.review('UJC-OP');
  ok(rev2.dispute && typeof rev2.dispute.open === 'boolean', '١٤) closedocs.review بيرجّع حالة النزاع', JSON.stringify(rev2.dispute));
  ok(rev2.dispute_ar === '' || /مفيش نزاع|مابيمنعش الإقفال/.test(rev2.dispute_ar), '١٥) النزاع المفتوح مش سبب منع في الرسالة', rev2.dispute_ar);
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }
console.log('\nUJ-CLOSE-01: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
