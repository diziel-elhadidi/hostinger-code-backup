// orderterms.js — ORDER-TERMS-MODAL-OUTSIDE-WIZARD (٣١ ديسمبر ٢٠٢٦)
//   العيب: نافذة «شروط الدفع» كانت بتفتح **بعد** الخطوة ٦ (المراجعة) وضغط «إرسال» —
//   يعني الموافقة على شرط فلوس بتحصل بره المعالج وبره المراجعة، والطلب بيقف مستني المستخدم يفهم إنه لازم يوافق.
//   الحل: الشروط بقت قسم جوه خطوة المراجعة (٦): النص والإقرار والموافقة في نفس الشاشة اللي بيبعت منها.
//   الملف ده هو المنطق الوحيد: الحالة، والقرار اللي الإرسال بياخده، وشكل القسم. app.js بينادي عليه.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.dzOrderTerms = api;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  // حالة موحّدة من رد السيرفر (GET /api/pay-terms)
  const norm = (info) => {
    const i = info || {};
    return {
      accepted: i.accepted === true,
      version: String(i.required_version || i.version || ''),
      at: String(i.accepted_at || ''),
      text: String(i.text || ''),
    };
  };

  // قرار الإرسال: مفيش إرسال قبل قبول مسجل، والقبول بيتم جوه المراجعة.
  //   send            = فيه قبول مسجل ⇒ كمّل إرسال
  //   accept-then-send= المستخدم علّم الإقرار ⇒ سجّل الموافقة وبعدها أرسل
  //   block           = مفيش إقرار ⇒ اقف ورجّع المستخدم للمراجعة برسالة واضحة
  const decide = (info, opts) => {
    const s = norm(info);
    if (s.accepted) return { action: 'send', message: '', version: s.version };
    if (!(opts && opts.checked)) {
      return { action: 'block', version: s.version, message: 'لازم توافق على شروط الدفع قبل الإرسال — الإقرار موجود في خطوة المراجعة.' };
    }
    return { action: 'accept-then-send', message: '', version: s.version };
  };

  // قسم المراجعة: العنوان + النص (قابل للفتح) + الإقرار، أو سطر «موافق على الإصدار …»
  const section = (h, info, opts) => {
    const s = norm(info);
    const o = opts || {};
    const kids = [h('div', { class: 'dz-rv-h' }, h('b', {}, 'شروط الدفع'), s.accepted ? h('span', { class: 'muted' }, 'موافق') : h('span', { class: 'muted' }, 'مطلوب قبل الإرسال'))];
    if (s.accepted) {
      kids.push(h('div', { class: 'dz-rv-r' }, h('span', {}, 'الحالة'), h('b', {}, 'موافق على الإصدار ' + (s.version || '—'))));
    } else {
      if (s.text) {
        kids.push(h('details', { class: 'dz-terms-txt' },
          h('summary', {}, 'اقرأ نص شروط الدفع (إصدار ' + (s.version || '—') + ')'),
          h('div', { class: 'muted', style: 'white-space:pre-wrap;max-height:180px;overflow:auto;margin-top:6px' }, s.text.slice(0, 4000))));
      }
      kids.push(h('label', { class: 'dz-terms-ok', style: 'display:flex;gap:8px;align-items:flex-start;margin-top:6px' },
        h('input', { type: 'checkbox', checked: !!o.checked, onchange: (ev) => { try { if (o.onChange) o.onChange(!!(ev && ev.target && ev.target.checked)); } catch (e) { } } }),
        h('span', {}, 'قرأت شروط الدفع (إصدار ' + (s.version || '—') + ') وموافق عليها.')));
    }
    if (o.error) kids.push(h('div', { class: 'dz-terms-err', role: 'alert', style: 'color:#c0392b;font-size:13px;margin-top:6px' }, String(o.error)));
    return h('div', { class: 'dz-rv-sec', id: 'dz-order-terms' }, kids.filter(Boolean));
  };

  return { norm, decide, section };
});
