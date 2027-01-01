'use strict';
// ============================================================================
// test/barrier-ORDER-SUBMIT-SILENT-NOOP.test.js — حاجز إطلاق (٣١ ديسمبر ٢٠٢٦)
//   العيب: «ابدأ الطلب بيرجع لطلباتي من غير أي رسالة نجاح أو خطأ، والطلب بيفضل مسودة».
//   الفحص نداءات HTTP حقيقية: مسودة ← إرسال ← الصف بقى «جديد» ومش مسودة، ومفيش صف مكرر،
//   وإعادة الإرسال بترجع سبب مقروء (مش سكوت).
//   node test/barrier-ORDER-SUBMIT-SILENT-NOOP.test.js
// ============================================================================
const H = require('./_barrier');
const B = H.boot('order-submit');
const T = H.harness('ORDER-SUBMIT-SILENT-NOOP');

B.ins('parties', { code: 'CL-OS', name: 'عميل إرسال', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة' });
// أوراق العميل (CLIENT-DOCS-GATE): شركة ⇒ السجل التجاري + البطاقة الضريبية، معتمدين
// fd8d11a0: بوابة المستندات بقت تطلب بطاقة الرقم القومي كمان للشركة — الفيكستشر بيغطيها
for (const k of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) B.ins('attachments', { entity: 'parties', ref_code: 'CL-OS', kind: k, name: k + '.pdf', mime: 'application/pdf', size: 1, stored: 'fixture', review: 'معتمد' });
const uid = B.user('clos', 'portal', { party: 'CL-OS' });
const CK = 'csid=' + B.sess(uid);

const body = {
  price_accepted: true,   // PRICE-NOT-MANDATORY-61
  from_place: 'القاهرة', to_place: 'أسيوط', tons: 20, truck_type: 'تريلا', calc: 'بالوزن (طن)', unit: 'طن',
  from_lat: 30.0444, from_lng: 31.2357, from_desc: 'القاهرة', to_lat: 27.1809, to_lng: 31.1837, to_desc: 'أسيوط',
  ins_type: 'uninsured', cargo_value: 500000, cargo: 'أسمنت', trucks_needed: 1,
  pay_method: 'كاش', deliver_by: '2027-01-05', unload_papers: 'واتساب',
};

(async () => {
  // (١) المسودة
  const d = await B.call('POST', '/api/portal/requests/draft', { cookie: CK, body: {} });
  T.ok(d.status === 200 && d.json && d.json.code, 'مسودة اتعملت بكود', d.status + ' ' + String(d.body).slice(0, 160));
  const code = d.json && d.json.code;

  // (٢) الإرسال
  const r = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({ code }, body) });
  T.ok(r.status === 200, 'الإرسال نجح: 200', r.status + ' ' + String(r.body).slice(0, 200));
  const row = code ? B.D.db.prepare('SELECT * FROM offers WHERE code=?').get(code) : null;
  T.ok(!!row, 'صف الطلب موجود', code);
  T.ok(row && row.status !== 'مسودة', 'الصف مش فاضل مسودة بعد الإرسال', row && row.status);
  T.ok(row && String(row.status || '').trim() === 'جديد', 'حالة الصف بقت «جديد»', row && row.status);
  const cnt = B.D.db.prepare('SELECT COUNT(*) c FROM offers WHERE client=?').get('CL-OS').c;
  T.ok(cnt === 1, 'مفيش صف مكرر للطلب (واحد بس)', cnt);

  // (٣) إعادة الإرسال: سبب مقروء مش سكوت
  const again = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({ code }, body) });
  T.ok(again.status === 400 || again.status === 409, 'إعادة إرسال نفس المسودة مرفوضة', again.status);
  T.ok(again.json && String(again.json.error || '').trim().length > 5, 'والرفض فيه سبب مقروء (مش سكوت)', again.json && again.json.error);
  // (٤) طلب من غير مسودة: صف جديد بحالة «جديد» — مش سكوت ومش مسودة
  const r2 = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({}, body, { to_place: 'المنيا', to_lat: 28.1099, to_lng: 30.7503, to_desc: 'المنيا' }) });
  T.ok(r2.status === 200, 'طلب جديد من غير مسودة اتحفظ: 200', r2.status + ' ' + String(r2.body).slice(0, 200));
  const cnt2 = B.D.db.prepare('SELECT COUNT(*) c FROM offers WHERE client=?').get('CL-OS').c;
  T.ok(cnt2 === 2, 'بقى فيه طلبين (الأول + الجديد)', cnt2);
  const fresh = B.D.db.prepare("SELECT * FROM offers WHERE client=? ORDER BY id DESC LIMIT 1").get('CL-OS');
  T.ok(fresh && fresh.status === 'جديد', 'الطلب الجديد حالته «جديد» مش مسودة', fresh && fresh.status);

  // (٥) نفس الطلب تاني: رفض برسالة مقروءة (مش سكوت)
  const dup = await B.call('POST', '/api/portal/requests', { cookie: CK, body: Object.assign({}, body, { to_place: 'المنيا', to_lat: 28.1099, to_lng: 30.7503, to_desc: 'المنيا' }) });
  T.ok(dup.status === 400 || dup.status === 409, 'الطلب المكرر مرفوض', dup.status);
  T.ok(dup.json && String(dup.json.error || '').length > 5, 'ورفض المكرر فيه سبب مقروء', dup.json && dup.json.error);
  T.done();
})();
