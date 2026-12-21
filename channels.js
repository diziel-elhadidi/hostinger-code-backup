'use strict';
// قنوات إرسال كود الدخول (OTP). الفعّالة حاليًا: الإيميل فقط. SMS وواتساب مجهزين كواجهة ومقفولين لحد ما المالك يقرر ويوفر مزود (قرار 50081480).
// لتفعيل قناة جديدة: اكتب provider بنفس الشكل {id, enabled(), available(user), send(user, code, ttlMin)} وضيفه في CHANNELS وحط اسمه في الإعداد otp_channel.
const ML = require('./mail'); const D = require('./db');
const email = {
  id: 'email', enabled: () => true,
  available: (u) => ML.EMAIL_RE.test(String(u.email || '').trim()) && !!ML.config(),
  why: (u) => !ML.EMAIL_RE.test(String(u.email || '').trim()) ? 'no_email' : (!ML.config() ? 'mail_not_configured' : (!u.email_verified ? 'email_unverified' : 'unknown')),   // بند 339: سبب واضح في سجل التدقيق لما الإيميل متسجل بس مش متحقق منه
  async send(u, code, ttlMin) {
    const m = ML.render('كود الدخول إلى ديزل', [`كود الدخول: ${code}`, `الكود صالح ${ttlMin} دقايق ويُستخدم مرة واحدة.`, 'لو ما طلبتش الدخول تجاهل الرسالة وغيّر كلمة المرور.']);
    const r = await ML.send([{ to: String(u.email).trim(), subject: 'كود الدخول إلى ديزل', text: m.text, html: m.html }]); return !!r.sent;
  },
};
const EXT = require('./extgates');   // ٢١ ديسمبر ٢٠٢٦: مفتاح whatsapp_enabled — مقفول افتراضيًا
const stub = (id) => ({ id, enabled: () => false, available: () => false, why: () => 'provider_not_configured', async send() { throw new Error(id + ' channel disabled'); } });
// واتساب (بند خارجي ١): القناة مش قناة ميتة — بتسأل المفتاح whatsapp_enabled.
// مقفول = سبب واضح بالعربي والإنجليزي («مش متاحة دلوقتي» + ناقص إيه)، مفتوح = بتتبعت عبر مزود المالك.
const whatsapp = {
  id: 'whatsapp',
  enabled: () => EXT.enabled('WHATSAPP'),
  available: () => EXT.enabled('WHATSAPP'),
  why: () => EXT.enabled('WHATSAPP') ? 'provider_not_connected' : 'feature_not_available:WHATSAPP',
  async send() {
    if (!EXT.enabled('WHATSAPP')) { const e = new Error(EXT.message('WHATSAPP').ar); e.featureNotAvailable = EXT.notAvailable('WHATSAPP'); throw e; }
    throw new Error('قناة واتساب: المفتاح مفتوح بس مزود الإرسال مش موصول — محتاج WhatsApp Business API. / WhatsApp channel: the switch is on but no provider is connected — WhatsApp Business API is required.');
  },
};
const CHANNELS = { email, sms: stub('sms'), whatsapp };
function active() { const want = D.getSettings().otp_channel || 'email'; const c = CHANNELS[want]; return c && c.enabled() ? c : email; }   // أي قناة مقفولة بترجع للإيميل
module.exports = { CHANNELS, active };
