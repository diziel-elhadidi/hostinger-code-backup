'use strict';
// brandpage.js — علامة الشركة في الصفحات الثابتة، وقت التقديم.
//
// القرار المعماري (٣١ ديسمبر ٢٠٢٦): صفحات public/ **مابتتحوّلش في الملفات**.
// الملفات تفضل زي ما هي بالحرف (وفيها اسم ديزل)، والاستبدال بيحصل وقت التقديم
// من tenant.js. السبب:
//   ١) الصفحات مولّدة من scripts/build-site-pages.js — أي تعديل بالإيد بيكسر
//      تطابق المولّد (test/103 بيمسك ده فعلاً).
//   ٢) التيستات بتقرا نص الصفحة زي ما هو في الملف؛ تحويل الملفات كان بيوقّعها.
//   ٣) لشركة ديزل (الافتراضية) الطبقة بترجّع الصفحة **نفس البايتات** — صفر أثر.
//
// القواعد:
//   • الشركة الافتراضية (diziel) ⇒ الصفحة ترجع زي ما هي (مفيش أي استبدال).
//   • شركة تانية ⇒ استبدال «ديزل»/«Diziel» باسمها، مع تخطي أي سطر فيه إشارة
//     كيان قانوني (سجل تجاري · رقم ضريبي · ش.ذ.م.م …).
//   • الصفحات القانونية (terms · privacy · العقود) تفضل باسم ديزل كمالك للمنصة،
//     وبيتضاف ليها بند المشغّل المرخّص باسم المستأجر (قرار محمد ٣:٤٥).
//   • مفيش أي قيمة مالية هنا ومفيش أي قراءة قاعدة بيانات.

const T = require('./tenant');

const LEGAL_PATH = /(^|\/)(terms|privacy|contracts?|policies?|legal)(\/|\.html?$)/i;
const LEGAL_LINE = /(شركة\s+الشبكة|ش\.?\s*ذ\.?\s*م\.?\s*م|ش\.?\s*م\.?\s*م|سجل\s+تجاري|رقم\s+ضريبي|البطاقة\s+الضريبية|tax\s*(id|card)|commercial\s*register)/i;
const TOKEN_RE = /\{\{brand\.([a-z_]+)\}\}/g;

const TOKENS = {
  ar: (b) => b.name_ar,
  en: (b) => b.name_en,
  domain: (b) => (b.domains || [])[0] || '',
  support_email: (b) => b.support_email || '',
  notify_email: (b) => b.notify_email || '',
  color_navy: (b) => (b.colors || {}).navy || '',
  color_gold: (b) => (b.colors || {}).gold || '',
  color_bg: (b) => (b.colors || {}).bg || '',
  color_line: (b) => (b.colors || {}).line || '',
};

function hasTokens(s) { return typeof s === 'string' && s.indexOf('{{brand.') !== -1; }
function isLegalPath(p) { return LEGAL_PATH.test(String(p || '')); }

function operatorClause(nameAr) {
  return 'الخدمة تُقدَّم عبر شركة مشغّلة مرخّصة ' + nameAr + '، وهي المسؤولة عن بيانات عملائها.';
}

// استبدال اسم الشركة في نص صفحة، سطر بسطر، مع تخطي سطور الكيان القانوني.
function substituteLiterals(html, brand) {
  const ar = brand && brand.name_ar, en = brand && brand.name_en;
  if (!ar && !en) return html;
  return String(html).split('\n').map((line) => {
    if (LEGAL_LINE.test(line)) return line;
    let out = line;
    if (ar) out = out.split('ديزل').join(ar);
    if (en) out = out.split('Diziel').join(en);
    return out;
  }).join('\n');
}

function render(html, opts) {
  if (typeof html !== 'string' || !html) return html;
  const o = opts || {};
  const t = o.tenant || T.current(o);
  if (!t || !t.brand) return html;
  let out = html;
  if (hasTokens(out)) out = out.replace(TOKEN_RE, (m, k) => { const f = TOKENS[k]; if (!f) return m; const v = f(t.brand); return v == null ? m : String(v); });
  if (t.id === T.DEFAULT_ID) return out;          // ديزل: صفر تغيير بالبايت
  if (isLegalPath(o.path)) {                       // صفحة قانونية: الاسم يفضل ديزل + بند المشغّل
    const clause = '<p class="dz-operator">' + operatorClause(t.brand.name_ar) + '</p>';
    return out.indexOf('</body>') > -1 ? out.replace('</body>', clause + '\n</body>') : out + '\n' + clause;
  }
  return substituteLiterals(out, t.brand);
}

// هل الصفحة محتاجة تقديم أصلاً؟ لديزل: بس لو فيها رموز (يعني صفر شغل في الحالة العادية).
// لشركة تانية: كل صفحة HTML محتاجة تقديم عشان اسمها يحل محل اسم ديزل.
function needsRender(html, opts) {
  if (hasTokens(html)) return true;
  const o = opts || {};
  const t = o.tenant || T.current(o);
  return !!(t && t.brand && t.id !== T.DEFAULT_ID);
}

// شركة غير ديزل؟ الطبقة بتشتغل بس في الحالة دي — أي شركة تانية = استبدال، ديزل = مفيش لمسة.
function nonDefaultTenant(opts) {
  const o = opts || {};
  const t = o.tenant || T.current(o);
  return !!(t && t.brand && t.id !== T.DEFAULT_ID);
}

module.exports = { render, hasTokens, needsRender, nonDefaultTenant, isLegalPath, operatorClause, substituteLiterals, TOKENS };
