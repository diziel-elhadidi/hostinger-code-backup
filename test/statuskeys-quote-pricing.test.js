'use strict';
// =====================================================================================
// مصدر القرار: رسالة Main — ٢٨ ديسمبر ٢٠٢٦ (بعد ٧:٠٠ م EET):
//   «الترتيب: `قيد التسعير` في `statuskeys` (ده بيمنع العميل يلغي طلب)»
// ومعها قرار محمد إن الطلب قبل الإسناد بيتلغي من العميل في كل مراحل التسعير.
// الحالة قبل الإصلاح: `resolveStatusKey('قيد التسعير')` ⇒ known:false ⇒ مسار إلغاء
// الطلب بيرمي ٤٠٩ reason:'unknown' «حالة الطلب غير معروفة» (uj-vendor-web-cancel: 30✓/4✗).
// القياس بعد الإصلاح: uj-vendor-web-cancel 34✓/0✗ + الملف ده.
// =====================================================================================
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const SK = require(path.join(ROOT, 'statuskeys'));
const G = require(path.join(ROOT, 'gates'));
const META = require(path.join(ROOT, 'meta'));
let pass = 0, fail = 0;
const ok = (c, name, d) => { if (c) { pass++; console.log('# ✓ ' + name); } else { fail++; console.log('# ✗ ' + name + (d ? ' — ' + d : '')); } };

// ١) كل حالة عرض في meta.offer_status لازم تتحول لمفتاح معروف — وإلا بوابات العميل بتفشل مغلق
for (const st of (META.offer_status || [])) {
  const r = SK.resolveStatusKey(st);
  ok(r && r.known === true, 'statuskeys · «' + st + '» معروفة', JSON.stringify(r));
}

// ٢) المراحل التلاتة اللي كانت ناقصة بمفاتيحها اللاتينية
ok(SK.resolveStatusKey('قيد التسعير').key === 'pricing', 'statuskeys · قيد التسعير ⇒ pricing');
ok(SK.resolveStatusKey('مرسل للعميل').key === 'sent_to_client', 'statuskeys · مرسل للعميل ⇒ sent_to_client');
ok(SK.resolveStatusKey('تفاوض').key === 'negotiating', 'statuskeys · تفاوض ⇒ negotiating');
ok(SK.resolveStatusKey('pricing').key === 'pricing', 'statuskeys · pricing ⇒ pricing (لاتيني)');

// ٣) البوابة: طلب قيد التسعير بيتلغي (مش ٤٠٩ unknown)
const fresh = G.clientCanCancel({ status: 'قيد التسعير' }, []);
ok(fresh.ok === true, 'gates · طلب قيد التسعير بيتلغي', JSON.stringify(fresh));
ok(G.clientCanCancel({ status: 'مرسل للعميل' }, []).ok === true, 'gates · مرسل للعميل بيتلغي');
ok(G.clientCanCancel({ status: 'تفاوض' }, []).ok === true, 'gates · تفاوض بيتلغي');

// ٤) بعد الاتفاق: طلب إلغاء يتحول للتشغيل — مش إلغاء ذاتي ولا ٤٠٩
const agreed = G.clientCanCancel({ status: 'تم الاتفاق' }, []);
ok(agreed.ok === false && agreed.code === 'AGREEMENT_REVIEW' && agreed.cancel_requested === true,
  'gates · تم الاتفاق ⇒ AGREEMENT_REVIEW + cancel_requested', JSON.stringify(agreed));

// ٥) الفشل المغلق لسه شغال: حالة مجهولة ترفض
const junk = G.clientCanCancel({ status: 'حالة مخترعة' }, []);
ok(junk.ok === false && junk.code === 'UNKNOWN_STATUS', 'gates · حالة مجهولة ⇒ UNKNOWN_STATUS (فشل مغلق)');

console.log('\n' + (fail ? 'FAILED — ' : 'OK — ') + '✓' + pass + ' ✗' + fail);
process.exit(fail ? 1 : 0);
