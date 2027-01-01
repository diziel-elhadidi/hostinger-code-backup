'use strict';
// CLOSEDOCS-WIRED — حارس مستندات الإقفال لازم يتنادى فعلًا عند قفل النقلة (١ يناير ٢٠٢٧، أمر main)
//   العيب: closedocs.assertClose كان مبني ومصدّر وليه صفر نداءات في الإنتاج ⇒ نقلة بناقص مستند إجباري
//   كانت بتتقفل من غير ما حد يسأل. الإصلاح: اتوصّل في مسار القفل (server.js، انتقال الحالة لمقفلة مالياً).
//   البوابة warn افتراضيًا (قرار محمد ٢٥ ديسمبر — warngate.js:19)، فالفحص بيشغّلها على block عشان يقيس المنع.
//   الفحص بيفشل بالإدخال: شيل النداء من server.js ⇒ ٢ و٣ بيقعوا.
// node test/CLOSEDOCS-WIRED.test.js
const H = require('./_evharness').boot('cdwired');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };

(async () => {
try {
  H.ins('parties', { code: 'SP-CD', name: 'مالك', type: 'مالك فرد', status: 'نشط', approval: 'معتمد' });
  H.ins('parties', { code: 'CL-CD', name: 'عميل', type: 'عميل', client_class: 'شركة', status: 'نشط', approval: 'معتمد' });
  H.ins('trucks', { code: 'TR-CD', head_plate: 'ط س 900', type: 'نقل ثقيل', head_exp: '2027-06-30', insurance_exp: '2027-06-30', approval: 'معتمد', supplier: 'SP-CD', status: 'متاحة' });
  H.ins('offers', { code: 'OF-CD', client: 'CL-CD', date: '2027-01-01', client_price: 5000, currency: 'EGP', c_cur: 'EGP', status: 'مقبول', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 3, calc: 'بالوزن (طن)', unit: 'طن', cargo: 'بضائع عامة' });
  H.ins('operations', { code: 'OP-CD', offer: 'OF-CD', truck: 'TR-CD', client: 'CL-CD', status: 'تم التسليم', start_date: '2027-01-01', delivery_date: '2027-01-01', c_cur: 'EGP', client_price: 5000, c_rate: 5000, qty_plan: 1, tons: 3 });
  const ck = H.sess(H.user('cd_admin', 'admin'));
  D.setSetting('closedocs_gate_mode', 'block');
  D.bump();

  // ---------- ١) الحارس متوصّل فعلًا في مسار القفل ----------
  const fs = require('node:fs'), path = require('node:path');
  const SRV = fs.readFileSync(path.join(__dirname, '..', 'server.js'), 'utf8');
  ok(/require\('\.\/closedocs'\)\.assertClose\(/.test(SRV), '١) assertClose بيتنادى من مسار الإنتاج (مش حارس ميت)', 'مفيش نداء في server.js');

  // ---------- ٢) نقلة ناقصة مستند إجباري: القفل بيترفض ----------
  const r1 = await H.call('PUT', '/api/operations/OP-CD', { cookie: ck, body: { status: 'مقفلة مالياً' } });
  const j1 = J(r1) || {};
  ok(r1.status === 400, '٢) قفل نقلة بناقص «رخصة عربية» ⇒ ٤٠٠ (وضع block)', r1.status + ' · ' + String(r1.body).slice(0, 160));
  ok(/مستند|رخصة/.test(String(j1.error || j1.message || r1.body)), '٣) الرسالة بتقول المستند الناقص', String(j1.error || r1.body).slice(0, 140));
  const row1 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-CD');
  ok(row1 && row1.status !== 'مقفلة مالياً', '٤) النقلة مااتقفلتش فعلاً في القاعدة', row1 && row1.status);

  // ---------- ٣) بعد رفع المستند الإجباري: القفل بيعدّي ----------
  H.ins('attachments', { entity: 'trucks', ref_code: 'TR-CD', kind: 'رخصة عربية', name: 'lic.jpg', mime: 'image/jpeg', size: 10, stored: 'x', status: 'معتمد', review: 'معتمد' });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TR-CD', kind: 'توكيل', name: 'wak.jpg', mime: 'image/jpeg', size: 10, stored: 'x', status: 'معتمد', review: 'معتمد' });
  H.ins('attachments', { entity: 'trucks', ref_code: 'TR-CD', kind: 'صورة العربية — أمامي', name: 'fr.jpg', mime: 'image/jpeg', size: 10, stored: 'x', status: 'معتمد', review: 'معتمد' });
  // إثبات تسليم + توقيع المستلم (بوابة POD)
  H.ins('attachments', { entity: 'operations', ref_code: 'OP-CD', kind: 'إثبات تسليم (POD)', name: 'pod.jpg', mime: 'image/jpeg', size: 10, stored: 'x', status: 'معتمد', review: 'معتمد' });

  try { const _b = D.db.prepare("SELECT id FROM bols WHERE op_code=? ORDER BY id DESC LIMIT 1").get('OP-CD'); if (_b) D.db.prepare("INSERT INTO bol_signatures(bol_id,role,signer_name,signed_at) VALUES(?,?,?,?)").run(_b.id, 'receiver', 'مستلم', D.now()); } catch (e) { console.log('DEBUG sig ' + e.message); }
  D.bump();
  // بوابات مش موضوع الفحص (تسوية المورد + فاتورة) — بنعديها بسبب مكتوب على النقلة زي ما مسار الإنتاج بيسمح
  try { H.ins('invoices', { op_code: 'OP-CD', invoice_no: 'INV-CD-1', status: 'صادرة', total: 5000, subtotal: 5000, currency: 'EGP', issue_date: '2027-01-01', created_at: D.now() }); } catch (e) { console.log('DEBUG inv ' + e.message); }
  const r2 = await H.call('PUT', '/api/operations/OP-CD', { cookie: ck, body: { status: 'مقفلة مالياً', fin_close_override: 'فحص حارس مستندات الإقفال' } });
  ok(r2.status === 200, '٥) بعد المستند ⇒ القفل عدّى ٢٠٠', r2.status + ' · ' + String(r2.body).slice(0, 160));
  const row2 = D.db.prepare('SELECT status FROM operations WHERE code=?').get('OP-CD');
  ok(row2 && row2.status === 'مقفلة مالياً', '٦) الحالة اتغيرت في القاعدة', row2 && row2.status);
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
