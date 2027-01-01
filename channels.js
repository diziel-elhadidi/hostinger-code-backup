'use strict';
// قنوات إرسال كود الدخول (OTP) — طبقة واحدة، واجهة واحدة، والقناة من الإعداد.
// قرار محمد (٣١ ديسمبر ٢٠٢٦، عبر main): «كود الإيميل حاليًا، ونجهّز SMS وواتساب» —
//   الإيميل يفضل الشغال زي ما هو · SMS/واتساب متجهزين بنفس الواجهة ونفس الكود ونفس مدة الصلاحية ونفس الحماية ·
//   مفيش مزوّد حقيقي متوصّل (مفيش مفتاح ولا حساب) · والمزوّد اللي مش متظبط بيرجّع للإيميل **ويسجّل**، مش يفشل بصمت.
//
// كل قناة بنفس الشكل: { id, label, configured(), enabled(), available(user), why(user), dest(user), send(user, code, ttlMin) }
//   · الكود نفسه (٦ أرقام · ٥ دقايق · استخدام واحد · ٥ محاولات · مربوط بالجهاز) بيتولّد ويتحقق في otp.js —
//     القناة بتنقل الكود بس، فالحماية واحدة مهما كانت القناة.
//   · توصيل مزوّد حقيقي = تمرير transport لـ_setTransport(id, fn) أو حط إعداد {url,key,from} في settings.<id>_provider.
const ML = require('./mail'); const D = require('./db');
const EXT = require('./extgates');   // ٢١ ديسمبر ٢٠٢٦: مفتاح whatsapp_enabled — مقفول افتراضيًا
const TTL_MIN = 5;                   // نفس مدة صلاحية كود الدخول في otp.js (TTL = 5 دقائق)

const settings = () => { try { return D.getSettings() || {}; } catch (e) { return {}; } };
const cfgOf = (id) => { const v = settings()[id + '_provider']; return (v && typeof v === 'object') ? v : null; };
const phoneOf = (u) => String((u && u.phone) || '').replace(/[^\d+]/g, '');
const PHONE_RE = /^\+?\d{7,15}$/;

// توصيل المزوّدين: مفيش مزوّد حقيقي متوصّل في الشجرة — دي نقطة الوصل الوحيدة.
const transports = {};
function _setTransport(id, fn) { if (typeof fn === 'function') transports[id] = fn; else delete transports[id]; }
function _clearTransports() { for (const k of Object.keys(transports)) delete transports[k]; }

const email = {
  id: 'email', label: 'إيميل',
  configured: () => true,
  enabled: () => true,
  available: (u) => ML.EMAIL_RE.test(String((u && u.email) || '').trim()) && !!ML.config(),
  why: (u) => !ML.EMAIL_RE.test(String((u && u.email) || '').trim()) ? 'no_email' : (!ML.config() ? 'mail_not_configured' : (!u.email_verified ? 'email_unverified' : 'unknown')),   // بند 339: سبب واضح في سجل التدقيق لما الإيميل متسجل بس مش متحقق منه
  dest: (u) => String((u && u.email) || '').trim(),
  async send(u, code, ttlMin) {
    const m = ML.render('كود الدخول إلى ديزل', [`كود الدخول: ${code}`, `الكود صالح ${ttlMin || TTL_MIN} دقايق ويُستخدم مرة واحدة.`, 'لو ما طلبتش الدخول تجاهل الرسالة وغيّر كلمة المرور.']);
    const r = await ML.send([{ to: String(u.email).trim(), subject: 'كود الدخول إلى ديزل', text: m.text, html: m.html }]); return !!r.sent;
  },
};

// مولّد قنوات الموبايل (SMS / واتساب): نفس الواجهة، والفرق في نص الرسالة وطريقة الوصول للمزوّد.
function phoneChannel(id, label, opts) {
  const o = opts || {};
  const cfg = () => cfgOf(id);
  const connected = () => !!transports[id] || !!(cfg() && (cfg().url || cfg().sid));
  return {
    id, label,
    configured: connected,
    // القناة مفعّلة = المزوّد متظبط **و** مفتاح القناة مفتوح (لو ليها مفتاح). غير كده مش هنتحايل على الإرسال.
    enabled: () => connected() && (!o.switch || o.switch()),
    available: (u) => connected() && PHONE_RE.test(phoneOf(u)),
    why: (u) => {
      if (o.switch && !o.switch()) return 'feature_not_available:' + id.toUpperCase();
      if (!cfg() && !transports[id]) return 'provider_not_configured';
      if (!connected()) return 'provider_not_connected';
      if (!PHONE_RE.test(phoneOf(u))) return 'no_phone';
      return 'unknown';
    },
    dest: phoneOf,
    async send(u, code, ttlMin) {
      const to = phoneOf(u);
      if (!PHONE_RE.test(to)) throw new Error(id + ': مفيش رقم موبايل صالح على الحساب / no valid phone on the account');
      if (o.switch && !o.switch()) { const e = new Error(EXT.message(id.toUpperCase()).ar); e.featureNotAvailable = EXT.notAvailable(id.toUpperCase()); throw e; }
      const text = o.text(code, ttlMin || TTL_MIN);
      const t = transports[id];
      if (t) { const r = await t({ to, code, ttlMin: ttlMin || TTL_MIN, text, channel: id }); return !!(r && (r.sent === undefined ? true : r.sent)); }
      // مزوّد متظبط في الإعدادات بس مش موصول في الكود — بنقولها صريحة بدل ما نبعت ونقول نجح.
      throw new Error('قناة ' + label + ': المزوّد متظبط في الإعدادات بس مش موصول في الكود — لازم transport (settings.' + id + '_provider.url). / provider configured but not connected');
    },
  };
}

const sms = phoneChannel('sms', 'SMS', {
  text: (code, ttlMin) => `ديزل: كود الدخول ${code} — صالح ${ttlMin} دقايق واستخدام واحد.`,
});
const whatsapp = phoneChannel('whatsapp', 'واتساب', {
  switch: () => EXT.enabled('WHATSAPP'),
  text: (code, ttlMin) => `ديزل: كود الدخول ${code} — صالح ${ttlMin} دقايق واستخدام واحد.`,
});

const CHANNELS = { email, sms, whatsapp };
const DEFAULT_CHANNEL = 'email';

// رجوع القناة المطلوبة للإيميل — بيتسجل مرة لكل (قناة، سبب) في عمر العملية، مش فشل صامت.
const _fallbackLogged = new Set();
function _noteFallback(want, why) {
  const key = want + '|' + why;
  if (_fallbackLogged.has(key)) return;
  _fallbackLogged.add(key);
  try { D.audit('النظام', 'otp_channel_fallback', 'settings', 'otp_channel', { want, used: DEFAULT_CHANNEL, why, note: 'القناة المطلوبة مش متاحة — الكود بيتبعت بالإيميل' }); } catch (e) {}
}
function _resetFallbackLog() { _fallbackLogged.clear(); }

function active() {
  const want = String(settings().otp_channel || DEFAULT_CHANNEL).trim().toLowerCase();
  const c = CHANNELS[want];
  if (c && c.enabled()) return c;
  if (want !== DEFAULT_CHANNEL) {
    const why = c && c.why ? c.why({}) : 'unknown_channel';
    _noteFallback(want, why);
  }
  return email;
}
// القناة المطلوبة من الإعداد زي ما هي (من غير رجوع) — للعرض والتشخيص.
const wanted = () => String(settings().otp_channel || DEFAULT_CHANNEL).trim().toLowerCase();
// مين هيوصل له الكود فعلًا + شكل القناع — عشان الشاشة تقول «على إيميلك» أو «على موبايلك» صح.
const destOf = (u, ch) => (ch || active()).dest(u);
const maskOf = (u, ch) => {
  const c = ch || active(); const v = c.dest(u);
  if (!v) return '';
  if (c.id === 'email') { const [a, b] = v.split('@'); return (a.length <= 2 ? a.slice(0, 1) : a.slice(0, 2)) + '***@' + b; }
  return v.length <= 4 ? '*'.repeat(v.length) : v.slice(0, 3) + '*'.repeat(Math.max(0, v.length - 5)) + v.slice(-2);
};

module.exports = { CHANNELS, active, wanted, destOf, maskOf, DEFAULT_CHANNEL, _setTransport, _clearTransports, _resetFallbackLog, TTL_MIN };
