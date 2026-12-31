'use strict';
// DEF-OTP-CHANNELS — «كود الإيميل حاليًا، ونجهّز SMS وواتساب» (قرار محمد ٣١ ديسمبر ٢٠٢٦، عبر main)
//   المطلوب: الإيميل يفضل الشغال زي ما هو · SMS/واتساب مزوّدين في نفس طبقة التحقق بنفس الواجهة ونفس الكود
//   ونفس مدة الصلاحية ونفس الحماية · مفيش مزوّد حقيقي متوصّل · والمزوّد اللي مش متظبط بيرجّع للإيميل **ويسجّل**.
// node test/DEF-OTP-CHANNELS.test.js
const H = require('./_evharness').boot('otp-channels');
const D = H.D;
const CH = require('../channels');
const OTP = require('../otp');

let pass = 0, fail = 0;
const ok = (c, l, x) => { if (c) { pass++; console.log('✓ ' + l); } else { fail++; console.log('✗ ' + l + (x !== undefined ? ' — ' + String(x).slice(0, 240) : '')); } };
const set = (k, v) => D.setSetting(k, v);
const auditHas = (action, want) => { try { return D.db.prepare("SELECT detail FROM audit WHERE action=? ORDER BY id DESC LIMIT 20").all(action).some((r) => { try { const d = JSON.parse(r.detail || '{}'); return want ? d.want === want : true; } catch (e) { return false; } }); } catch (e) { return false; } };
const mkUser = (name, extra) => { const id = H.ins('users', Object.assign({ username: name, name, role: 'portal', salt: 's1', hash: 'h1', active: 1, must_change: 0, email: name + '@example.test', email_verified: 1, phone: '01001234567', party: null }, extra || {})); return D.db.prepare('SELECT * FROM users WHERE id=?').get(id); };

(async () => {
try {
  // ---------- ١) الافتراضي إيميل: مفيش تغيير سلوك ----------
  set('otp_channel', 'email');
  let a = CH.active();
  ok(a.id === 'email', '١) القناة الافتراضية إيميل', a.id);
  ok(CH.CHANNELS.sms && CH.CHANNELS.whatsapp, '٢) SMS وواتساب موجودين في نفس الطبقة بنفس الواجهة', Object.keys(CH.CHANNELS).join(' · '));
  const shape = (c) => typeof c.id === 'string' && ['enabled', 'available', 'why', 'send'].every((k) => typeof c[k] === 'function');
  ok(shape(CH.CHANNELS.email) && shape(CH.CHANNELS.sms) && shape(CH.CHANNELS.whatsapp), '٣) كل قناة بنفس الواجهة (id/enabled/available/why/send)');

  // ---------- ٢) SMS من غير مزوّد: رجوع للإيميل + تسجيل، مش فشل صامت ----------
  set('otp_channel', 'sms');
  CH._resetFallbackLog();
  a = CH.active();
  ok(a.id === 'email', '٤) SMS من غير مزوّد ⇒ الكود بيرجع للإيميل', a.id);
  ok(auditHas('otp_channel_fallback', 'sms'), '٥) الرجوع متسجل في التدقيق بقناة «sms»', 'audit');
  ok(CH.CHANNELS.sms.why({ phone: '01001234567' }) === 'provider_not_configured', '٦) سبب القناة واضح: provider_not_configured', CH.CHANNELS.sms.why({}));

  // ---------- ٣) SMS بمزوّد متظبط: بيتبعت على المزوّد الصح بنفس الكود ----------
  set('sms_provider', { url: 'https://sms.example.test/send', key: 'k-test', from: 'DIZIEL' });
  const sent = [];
  CH._setTransport('sms', async (m) => { sent.push(m); return { sent: true }; });
  a = CH.active();
  ok(a.id === 'sms', '٧) SMS متظبط ⇒ القناة بقت SMS', a.id);
  const u1 = mkUser('otp1');
  const oc = OTP.issue(u1, 'dev-1');
  ok(!!oc && /^\d{6}$/.test(oc.code), '٨) الكود ٦ أرقام زي الأول', oc && oc.code);
  const okSend = await a.send(u1, oc.code, 5);
  ok(okSend === true && sent.length === 1, '٩) الإرسال راح للمزوّد الصح مرة واحدة', JSON.stringify(sent));
  ok(sent[0] && sent[0].to === '01001234567', '١٠) الرقم اللي اتبعت عليه هو موبايل الحساب', sent[0] && sent[0].to);
  ok(sent[0] && sent[0].code === oc.code && sent[0].ttlMin === 5, '١١) نفس الكود ونفس مدة الصلاحية ٥ دقايق', JSON.stringify(sent[0] && { code: sent[0].code === oc.code, ttl: sent[0].ttlMin }));
  const row = D.db.prepare('SELECT expires FROM login_otp WHERE user_id=?').get(u1.id);
  const mins = Math.round((row.expires - Date.now()) / 60000);
  ok(mins >= 4 && mins <= 5, '١٢) الصلاحية المخزّنة ٥ دقايق على القناة الجديدة', mins + ' دقيقة');

  // ---------- ٤) الحماية واحدة: استخدام واحد ----------
  ok(OTP.verify(u1, oc.code, { did: 'dev-1' }) === true, '١٣) الكود صح ⇒ تحقق ناجح على قناة SMS');
  ok(OTP.verify(u1, oc.code, { did: 'dev-1' }) === false, '١٤) نفس الكود تاني ⇒ مرفوض (استخدام واحد)');
  const u2 = mkUser('otp2');
  const oc2 = OTP.issue(u2, 'dev-2');
  ok(OTP.verify(u2, oc2.code, { did: 'dev-2' }) === true, '١٥) كود تاني بيتحقق عادي');
  ok(OTP.verify(u2, '000000', { did: 'dev-2' }) === false, '١٦) كود غلط مرفوض');

  // ---------- ٥) واتساب: مفتاح مقفول ⇒ رجوع بسببه ----------
  set('otp_channel', 'whatsapp');
  CH._resetFallbackLog();
  a = CH.active();
  ok(a.id === 'email', '١٧) واتساب والمفتاح مقفول ⇒ رجوع للإيميل', a.id);
  ok(/feature_not_available/.test(CH.CHANNELS.whatsapp.why({ phone: '01001234567' })), '١٨) السبب: المفتاح مقفول', CH.CHANNELS.whatsapp.why({}));
  ok(auditHas('otp_channel_fallback', 'whatsapp'), '١٩) الرجوع متسجل لقناة واتساب');

  // ---------- ٦) مزوّد متظبط بس مش موصول: يقولها صريحة، مايقولش «اتبعت» ----------
  set('otp_channel', 'sms');
  CH._clearTransports();
  a = CH.active();
  ok(a.id === 'sms', '٢٠) مزوّد متظبط في الإعدادات ⇒ القناة مختارة', a.id);
  let threw = null;
  try { await CH.CHANNELS.sms.send(mkUser('otp3'), '123456', 5); } catch (e) { threw = e.message; }
  ok(!!threw && /مش موصول|not connected/.test(String(threw)), '٢١) مزوّد مش موصول ⇒ خطأ صريح مش «نجح»', threw);

  // ---------- ٧) قناة مجهولة في الإعداد ⇒ رجوع + تسجيل ----------
  set('otp_channel', 'telepathy');
  CH._resetFallbackLog();
  a = CH.active();
  ok(a.id === 'email', '٢٢) قناة مجهولة ⇒ إيميل', a.id);
  ok(auditHas('otp_channel_fallback', 'telepathy'), '٢٣) القناة المجهولة متسجلة كرجوع');

  // ---------- ٨) القناع بيتحسب حسب القناة ----------
  set('otp_channel', 'email');
  const u3 = mkUser('otp4', { email: 'mohamed@example.test' });
  ok(/@/.test(CH.maskOf(u3)), '٢٤) قناع الإيميل زي الأول', CH.maskOf(u3));
  set('sms_provider', { url: 'https://sms.example.test/send' });
  CH._setTransport('sms', async () => ({ sent: true }));
  set('otp_channel', 'sms');
  const m = CH.maskOf(u3);
  ok(!/@/.test(m) && /\*/.test(m) && /^010/.test(m), '٢٥) قناع الموبايل بيكشف أول ٣ أرقام بس', m);
} catch (e) { fail++; console.log('✗ استثناء: ' + (e && e.stack || e).toString().slice(0, 400)); }
console.log('\nDEF-OTP-CHANNELS: ' + pass + ' ✓ / ' + fail + ' ✗');
H.done({ pass, fail }, { pass, fail });
process.exitCode = fail ? 1 : 0;
})();
