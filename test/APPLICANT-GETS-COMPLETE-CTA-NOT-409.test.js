'use strict';
// ============================================================================
// APPLICANT-GETS-COMPLETE-CTA-NOT-409 (١ يناير ٢٠٢٧، قرار main)
//
// الحساب اللي لسه في نص التسجيل (`role='applicant'`) مش مربوط بطرف — وده تصميم مقصود: العميل
// الجديد محتاج موافقة قبل ما يبقى طرف. بس البوابة كانت بترمي له ٤٠٩ «حسابك مش مربوط بطرف
// في النظام» في ٦٠ مكان — رسالة بتقول له حسابه بايظ وهو لسه مكمّلش، ومش بتقول له يعمل إيه.
//
// الإصلاح: مكان واحد (مُترجم الأخطاء في server.js) — applicant ⇒ ٤٢٨ + complete_signup + مسار
// الاستكمال · أي دور تاني بطرفه مش موجود ⇒ ٤٠٩ زي ما هو (ده عيب حقيقي يستاهل تحقيق).
// ============================================================================
process.env.DIZIEL_CACHE_MIN_MS = '0';
const H = require('./_evharness').boot('applicantcta');
const D = H.D;
const ins = (t, o) => { try { H.ins(t, o); return true; } catch (e) { console.log('ERR ' + t + ': ' + e.message); return false; } };

// حساب متقدّم: role=applicant وبلا طرف (زي emailauth.js:76 بالحرف)
const uApp = H.user('ap.new', 'applicant', { party: null, perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ckApp = H.sess(uApp);
// حساب بوابة طرفه غير موجود (عيب حقيقي — لازم يفضل ٤٠٩)
const uPortal = H.user('ap.broken', 'portal', { party: 'P-NOWHERE', perms: JSON.stringify({ request: true, accounts: true, owner: true }) });
const ckPortal = H.sess(uPortal);

(async () => {
  const r1 = await H.call('GET', '/api/portal/home', { cookie: ckApp });
  let j1 = {}; try { j1 = JSON.parse(String(r1.body)); } catch (e) { }
  H.ok('١) البوابة لسه مقفولة على المتقدّم (منع فعلي، مش تخفيف)', r1.status === 403, r1.status + ' ' + String(r1.body).slice(0, 100));
  H.ok('٢) APPLICANT-GETS-COMPLETE-CTA-NOT-409: الرد بيقول له يعمل إيه (كمّل بياناتك)', /كمّل بياناتك|كمّل تسجيلك/.test(String(j1.error || '')), j1.error);
  H.ok('٣) وفيه complete_signup: true + مسار الاستكمال', j1.complete_signup === true && String(j1.next || '').length > 0, { complete_signup: j1.complete_signup, next: j1.next });
  H.ok('٤) وكود الخطأ SIGNUP_INCOMPLETE', j1.code === 'SIGNUP_INCOMPLETE', j1.code);

  // الضابط: حساب بوابة طرفه مش موجود (مش متقدّم) — الرسالة القديمة زي ما هي
  const r2 = await H.call('GET', '/api/portal/home', { cookie: ckPortal });
  let j2 = {}; try { j2 = JSON.parse(String(r2.body)); } catch (e) { }
  H.ok('٥) الضابط: دور تاني بطرف مش موجود ⇒ ٤٠٩ (مش ٤٠٣ ولا ٤٢٨)', r2.status === 409, r2.status + ' ' + (j2.code || j2.error));
  H.ok('٥ب) ومفيش complete_signup على الحالة دي', j2.complete_signup !== true, j2.complete_signup);

  // والمسار التاني اللي بيرمي نفس الخطأ (طلب نقل) بيتصرف بنفس الشكل
  const r3 = await H.call('GET', '/api/portal/requests/ORD-NONE', { cookie: ckApp });
  let j3 = {}; try { j3 = JSON.parse(String(r3.body)); } catch (e) { }
  H.ok('٦) نفس الحساب على مسار تاني (قراءة طلب) ⇒ نفس الرد بالـCTA', r3.status === 403 && j3.complete_signup === true, r3.status + ' ' + j3.code);

  H.done(null, { pass: H.T.pass, fail: H.T.fail.length });
})();
