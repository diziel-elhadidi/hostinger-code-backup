'use strict';

/**
 * maillang.js — لغة إيميلات العميل (بند ٤٤٤)
 *
 * القاعدة: لغة العميل المختارة في حسابه، والعربي هو الافتراضي لو ما اختارش.
 * القوالب مفتاحية بمفتاح لغة، مش نسختين متفرقتين.
 *
 * مستقل: مفيش قاعدة ولا سيرفر.
 */

const DEFAULT_LANG = 'ar';
const SUPPORTED = ['ar', 'en'];

const REASONS = {
  MISSING_INPUT: 'مدخلات ناقصة'
};

class MailLangError extends Error {
  constructor(code, detail) {
    const base = REASONS[code] || code;
    super(detail ? base + ' — ' + detail : base);
    this.name = 'MailLangError';
    this.code = code;
    this.detail = detail || null;
  }
}

/** 'ar-EG' → 'ar' · 'EN' → 'en' */
function normalize(value) {
  if (value === null || value === undefined) return null;
  const s = String(value).trim().toLowerCase();
  if (!s) return null;
  const primary = s.split(/[-_]/)[0];
  return primary || null;
}

/**
 * @param {{customer?:{preferredLang?:string}, supported?:string[], fallback?:string}} input
 * @returns {{lang:string, requested:string|null, fallbackUsed:boolean, reason:string|null}}
 */
function resolveLanguage(input) {
  const opts = input || {};
  const supported = (opts.supported || SUPPORTED).map(normalize);
  const fallback = normalize(opts.fallback || DEFAULT_LANG);
  if (supported.indexOf(fallback) === -1) throw new MailLangError('MISSING_INPUT', 'اللغة الافتراضية مش في المدعوم');

  const requestedRaw = opts.customer && opts.customer.preferredLang != null ? opts.customer.preferredLang : null;
  const requested = normalize(requestedRaw);

  if (!requested) {
    return { lang: fallback, requested: null, fallbackUsed: true, reason: 'العميل ما اختارش لغة' };
  }
  if (supported.indexOf(requested) === -1) {
    return { lang: fallback, requested: requested, fallbackUsed: true, reason: 'لغة العميل مش مدعومة' };
  }
  return { lang: requested, requested: requested, fallbackUsed: false, reason: null };
}

/** مفتاح القالب: base + '.' + lang */
function templateKey(base, lang) {
  if (!base || !String(base).trim()) throw new MailLangError('MISSING_INPUT', 'اسم القالب');
  const l = normalize(lang);
  if (!l) throw new MailLangError('MISSING_INPUT', 'اللغة');
  return String(base).trim() + '.' + l;
}

/**
 * اختيار القالب النهائي مع رجوع للافتراضي لو النسخة غير موجودة.
 * @param {{customer?:object, base:string, templates:object, supported?:string[], fallback?:string}} input
 */
function pickTemplate(input) {
  if (!input || typeof input !== 'object') throw new MailLangError('MISSING_INPUT', 'مفيش مدخلات');
  const templates = input.templates || {};
  const resolved = resolveLanguage({ customer: input.customer, supported: input.supported, fallback: input.fallback });
  const key = templateKey(input.base, resolved.lang);
  if (Object.prototype.hasOwnProperty.call(templates, key)) {
    return { lang: resolved.lang, key: key, template: templates[key], fallbackUsed: resolved.fallbackUsed, reason: resolved.reason };
  }
  const fallback = normalize(input.fallback || DEFAULT_LANG);
  const fallbackKey = templateKey(input.base, fallback);
  if (!Object.prototype.hasOwnProperty.call(templates, fallbackKey)) {
    throw new MailLangError('MISSING_INPUT', 'قالب ' + input.base + ' مش موجود بأي لغة');
  }
  return {
    lang: fallback,
    key: fallbackKey,
    template: templates[fallbackKey],
    fallbackUsed: true,
    reason: 'نسخة اللغة ' + resolved.lang + ' مش موجودة'
  };
}

module.exports = { resolveLanguage, templateKey, pickTemplate, MailLangError, DEFAULT_LANG, SUPPORTED, normalize };
