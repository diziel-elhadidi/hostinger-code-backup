'use strict';
// INSURANCE-PERSISTED-ROUNDTRIP — «ins_type» لازم يتحفظ في offers ويرجع في شاشة العميل (١ يناير ٢٠٢٧، أمر main)
//   العيب اللي اتقرر: POST /api/portal/requests بـ ins_type:'insured' بيرجع ٢٠٠، والشاشة بتقول «التأمين: مش متحدد».
//   الحارس ده بيثبت الطرفين: (١) العمود offers.ins_type بيتكتب فعلاً، (٢) الشاشة اللي بتقرا من الخريطة بترجّعه.
//   الفحص بيفشل بالإدخال: لو أي مسار في الكتابة أو القراءة وقّع الحقل، التأكيد بيقع.
// node test/INSURANCE-PERSISTED-ROUNDTRIP.test.js
const H = require('./_evharness').boot('insrt');
const D = H.D;

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 220) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const msgOf = (r) => { const j = J(r); return (j && (j.error || j.message || j.msg)) || String(r.body || '').slice(0, 200); };

const BASE = { price_accepted: true, truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 3, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', cargo_value: 100000, deliver_by: '2027-01-15', calc: 'بالوزن (طن)', unit: 'طن' };

(async () => {
try {
  H.ins('parties', { code: 'INSRT-CO', name: 'عميل حارس التأمين', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'INSRT-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now(), created_by: 'qa', review: 'معتمد', review_at: D.now(), status: 'معتمد' });
  const ck = H.sess(H.user('insrt_client', 'portal', { party: 'INSRT-CO', perms: JSON.stringify({ owner: true }) }));

  const submit = async (ins) => {
    const r = await H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, { ins_type: ins }) });
    const code = (J(r) || {}).code || '';
    if (code) { try { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(require('node:path').join(process.env.DATA_DIR, 'app.db')); try { d.prepare('UPDATE offers SET is_test=0 WHERE code=?').run(code); } finally { d.close(); } } catch (e) { console.log('is_test reset failed: ' + e.message); } }
    const row = code ? D.db.prepare('SELECT ins_type, cargo_value FROM offers WHERE code=?').get(code) : null;
    return { r, code, row };
  };

  // ---------- ١) الكتابة: insured يتحفظ في العمود ----------
  const a = await submit('insured');
  ok(a.r.status === 200 && !!a.code, '١) POST بطلب فيه ins_type:insured بيرجع ٢٠٠ بكود', a.r.status + ' ' + msgOf(a.r));
  ok(!!a.row && a.row.ins_type === 'insured', '٢) offers.ins_type = insured بعد الحفظ (مش NULL ومش القيمة الافتراضية)', a.row && JSON.stringify(a.row));
  ok(!!a.row && a.row.cargo_value === 100000, '٣) cargo_value اتحفظ معاه (الحقلين مش بيوقعوا بعض)', a.row && a.row.cargo_value);

  // ---------- ٢) القراءة: نفس الخريطة اللي شاشة العميل بتقرا منها (portal.js clientStageRead) ----------
  const comp = require('../compute').computeAll();
  const f = comp.maps.off.get(a.code) || null;
  ok(!!f, '٤) الطلب موجود في خريطة العروض اللي الشاشة بتقرا منها', a.code);
  ok(!!f && f.ins_type === 'insured', '٥) الشاشة بتقرا التأمين = insured (مش null ⇒ «مش متحدد»)', f && JSON.stringify(f.ins_type));

  // ---------- ٣) مش قيمة افتراضية: uninsured بيتحفظ زي ما هو ----------
  const b = await submit('uninsured');
  ok(!!b.row && b.row.ins_type === 'uninsured', '٦) طلب تاني بـ uninsured بيتحفظ uninsured (مفيش تثبيت على قيمة واحدة)', b.row && b.row.ins_type);
  ok(!!a.row && !!b.row && a.row.ins_type !== b.row.ins_type, '٧) الطلبين مختلفين في العمود ⇒ الحقل بيتكتب من البودي فعلاً', (a.row && a.row.ins_type) + ' / ' + (b.row && b.row.ins_type));

  // ---------- ٤) قيمة مرفوضة ما تتخزنش ----------
  const c = await submit('anything-else');
  ok(c.r.status === 400 && !c.code, '٨) قيمة تأمين غير معروفة ⇒ رفض ٤٠٠ ومفيش طلب', c.r.status + ' ' + msgOf(c.r));
} catch (e) { fail++; console.log('✗ استثناء: ' + e.message); }
console.log('\n' + pass + ' PASS / ' + fail + ' FAIL');
H.done();
process.exit(fail ? 1 : 0);
})();
