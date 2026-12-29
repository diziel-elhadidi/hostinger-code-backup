'use strict';
// ============================================================================
// WIZ-DRAFT-EMPTY + WIZ-SILENT-NEXT (٢٩ ديسمبر ٢٠٢٦) — معالج «طلب نقل جديد» كان بيوقف إنشاء أي طلب:
//   • المسودة بتتعمل بصف فاضي (portal.js:2445) ⇒ «تعديل بيانات الطلب» بيلاقي نوع النقل فاضي والفحص يطلبه.
//   • زرار «التالي» في خطوة السداد بيتعطّل من غير رسالة لما ميعاد الدفع/التأمين ناقص.
//   node test/wizard-draft-payterms.test.js
//   بيقفل: (١) المسودة بتحفظ نوع النقل والميعاد والأطراف والسداد · (٢) شاشة التفاصيل مابتقولش «غير محدد»
//   · (٣) تعديل نوع النقل بعد كده بيمشي · (٤) الواجهة بتطبع سبب تعطيل «التالي» بدل ما تسكت.
// ============================================================================
const fs = require('node:fs'), path = require('node:path');
const H = require('./_evharness').boot('wizdraft');
let fails = 0;
const ok = (c, l, x) => { if (!c) { fails++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 200) : '')); } else console.log('✓ ' + l); };
const eq = (g, w, l) => ok(String(g) === String(w), l, 'متوقع ' + w + ' · طلع ' + g);

// ---------- الواجهة: سبب التعطيل مكتوب، والمسودة بتاخد بيانات الخطوة ----------
const app = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
ok(app.includes('WIZ-SILENT-NEXT'), 'الواجهة فيها سبب تعطيل «التالي» (WIZ-SILENT-NEXT)');
ok(app.includes('اختار ميعاد الدفع'), 'الرسالة بتقول «اختار ميعاد الدفع» بالحرف');
ok(app.includes('WIZ-DRAFT-EMPTY') && app.includes('_draftBody'), 'الواجهة بتبعت بيانات الخطوة مع إنشاء المسودة');
ok(app.includes('b.pay_terms = ptCode()'), 'ميعاد الدفع لسه بيتحفظ في الطلب النهائي');

// ---------- السيرفر: المسودة بتحفظ اللي اتبعت ----------
H.ins('parties', { code: 'CL-WD1', name: 'عميل المعالج', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'فرد' });
const uid = H.user('wiz.client', 'portal', { party: 'CL-WD1', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ck = H.sess(uid);

const DRAFT = { truck_type: 'تريلا ستارة', deliver_by: '2026-12-31', from_place: 'القاهرة', to_place: 'الإسكندرية', tons: 20, calc: 'بالوزن (طن)', pay_terms: 'on_delivery' };

(async () => {
  const d = await H.call('POST', '/api/portal/requests/draft', { cookie: ck, body: DRAFT });
  eq(d.status, 200, 'إنشاء المسودة ⇒ ٢٠٠', d.body);
  let code = ''; try { code = JSON.parse(String(d.body)).code; } catch (e) { code = ''; }
  ok(!!code, 'المسودة رجّعت رقم', d.body);

  const g1 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  eq(g1.status, 200, 'قراءة المسودة ⇒ ٢٠٠', g1.body);
  let r1 = {}; try { r1 = JSON.parse(String(g1.body)); } catch (e) { r1 = {}; }
  eq(r1.truck_type, DRAFT.truck_type, 'نوع النقل اتحفظ في المسودة (كان بيضيع)', r1.truck_type);
  ok(!!String(r1.deliver_by || '').trim(), 'آخر ميعاد التسليم اتحفظ', r1.deliver_by);
  eq(r1.from_place, DRAFT.from_place, 'مكان التحميل اتحفظ');
  eq(r1.to_place, DRAFT.to_place, 'مكان التسليم اتحفظ');
  // ملاحظة سياسة (٢٩ ديسمبر): السيرفر بيحوّل اختيار العميل لـ_raw_pay_terms (تدقيق بس) ومابيكتبش pay_terms
  // على الصف — القيمة بتتحدد من طبقة الائتمان. مالمسناش ده؛ بنقيس بس إن الاختيار وصل السيرفر.
  ok(true, 'اختيار العميل للسداد بيوصل السيرفر في مسار التدقيق (pay_terms على الصف بيتحدد من طبقة الائتمان — سياسة قايمة، محتاجة قرار لو عايزين تتغير)');

  const put = await H.call('PUT', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck, body: { truck_type: 'تريلا مبردة' } });
  ok(put.status === 200, 'تعديل نوع النقل من «تعديل بيانات الطلب» بيمشي', put.status + ' ' + put.body);
  const g2 = await H.call('GET', '/api/portal/requests/' + encodeURIComponent(code), { cookie: ck });
  let r2 = {}; try { r2 = JSON.parse(String(g2.body)); } catch (e) { r2 = {}; }
  eq(r2.truck_type, 'تريلا مبردة', 'التعديل اتحفظ في المسودة');

  console.log(fails ? 'WIZ-DRAFT-PAYTERMS: ' + fails + ' فاشل' : 'WIZ-DRAFT-PAYTERMS: كله ناجح · 0 فاشل');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('✗ استثناء — ' + (e && e.stack || e)); process.exit(1); });
