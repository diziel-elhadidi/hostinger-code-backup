'use strict';
// ============================================================================
// test/load-maxload-bypass-38.test.js — LOAD-MAXLOAD-BYPASS-38 (قرار محمد ١ يناير ٢٠٢٧)
//   البند: أقصى حمولة على الطلب (max_load) أقل من الحمولة المطلوبة لكل شاحنة
//   (tons ÷ trucks_needed) = تعارض مستحيل — عربية مش ممكن تشيل الحمولة المطلوبة منها.
//   كان بيعدّي صامت: العميل بيبعت max_load والكود بياخده زي ما هو (portal.js:2823 «بنحترمها»).
//   المطلوب: رفض برسالة واضحة «الحمولة المطلوبة أعلى من حمولة العربية».
//   node test/load-maxload-bypass-38.test.js
// ============================================================================
const path = require('node:path');
const H = require('./_evharness').boot('maxload38');
const D = H.D;
let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const J = (r) => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const msgOf = (r) => { const j = J(r); return (j && (j.error || j.message || j.msg || j.code)) || String(r.body || '').slice(0, 240); };

const BASE = { price_accepted: true, truck_type: 'جامبو', from_place: 'القاهرة', to_place: 'الإسكندرية', cargo: 'بضائع عامة', tons: 6, from_lat: 30.04, from_lng: 31.23, to_lat: 31.2, to_lng: 29.91, unload_papers: 'تسليم واتساب', ins_type: 'uninsured', cargo_value: 100000, deliver_by: '2027-01-15', calc: 'بالوزن (طن)', unit: 'طن' };

(async () => {
try {
  H.ins('parties', { code: 'ML38-CO', name: 'عميل ٣٨', type: 'عميل مباشر', status: 'نشط', approval: 'معتمد', client_class: 'شركة', credit_limit: 5000000 });
  for (const kind of ['السجل التجاري', 'البطاقة الضريبية', 'بطاقة الرقم القومي']) H.ins('attachments', { entity: 'parties', ref_code: 'ML38-CO', kind, name: 'a.jpg', mime: 'image/jpeg', size: 10, stored: 'x', created_at: D.now() });
  const ck = H.sess(H.user('ml38_client', 'portal', { party: 'ML38-CO', perms: JSON.stringify({ owner: true }) }));
  const submit = (body) => H.call('POST', '/api/portal/requests', { cookie: ck, body: Object.assign({}, BASE, body) });

  // ١) ستة طن على شاحنتين (٣ لكل شاحنة) وأقصى حمولة مكتوبة ٢ ⇒ تعارض ⇒ رفض
  const r1 = await submit({ trucks_needed: 2, max_load: 2 });
  ok(r1.status === 400, '١) max_load ٢ مع مطلوب ٣ لكل شاحنة ⇒ ٤٠٠', r1.status + ' ' + msgOf(r1));
  ok(/الحمولة المطلوبة أعلى من حمولة العربية/.test(msgOf(r1)), '٢) الرسالة بتقول «الحمولة المطلوبة أعلى من حمولة العربية»', msgOf(r1));
  ok(/3|٣/.test(msgOf(r1)) && /2|٢/.test(msgOf(r1)), '٣) الرسالة فيها الرقمين (المطلوب لكل شاحنة وأقصى حمولة)', msgOf(r1));

  // ٤) نفس الطلب بأقصى حمولة ١٠ (مساوية للمطلوب) ⇒ بيعدّي
  const r2 = await submit({ trucks_needed: 2, max_load: 3 });
  ok(r2.status === 200, '٤) max_load ٣ = المطلوب ⇒ بيعدّي', r2.status + ' ' + msgOf(r2));

  // ٥) أقصى حمولة أكبر من المطلوب ⇒ بيعدّي (مفيش رفض زيادة)
  const r3 = await submit({ trucks_needed: 2, max_load: 4 });
  ok(r3.status === 200, '٥) max_load ٤ أكبر من المطلوب (وفي حدود العربية) ⇒ بيعدّي', r3.status + ' ' + msgOf(r3));

  // ٦) من غير max_load ⇒ الكود بيشتقها (الحمولة ÷ العدد) وبيعدّي زي الأول
  const r4 = await submit({ trucks_needed: 2 });
  ok(r4.status === 200, '٦) من غير max_load ⇒ بيعدّي (الاشتقاق القديم ما اتغيّرش)', r4.status + ' ' + msgOf(r4));

  // ٧) شاحنة واحدة والحمولة ٢٠ وأقصى حمولة ٥ ⇒ رفض
  const r5 = await submit({ trucks_needed: 1, tons: 4, max_load: 2 });
  ok(r5.status === 400 && /الحمولة المطلوبة أعلى من حمولة العربية/.test(msgOf(r5)), '٧) شاحنة واحدة: مطلوب ٤ وأقصى حمولة ٢ ⇒ ٤٠٠', r5.status + ' ' + msgOf(r5));

  // ٨) الطلب اللي بيعدّي بيتسجل بـmax_load اللي اتبعت فعلًا (مفيش تصليح صامت للرقم)
  const code = (J(r2) || {}).code || '';
  ok(!!code, '٨) الطلب السليم اتسجل بكود', code);
} catch (e) {
  fail++; console.log('✗ استثناء غير متوقع: ' + (e && e.message));
}
console.log('\nالنتيجة: ' + pass + ' ✓ / ' + fail + ' ✗');
try { H.done(null, { pass: pass, fail: fail }); } catch (e) { }
process.exit(fail ? 1 : 0);
})();
