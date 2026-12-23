'use strict';
// ============================================================================
// legalpct.js — نسبة عمولة الوكيل على صفحات القانون وقت التقديم (٢٣ ديسمبر ٢٠٢٦).
//
// السبب: /terms/ صفحة ستاتيك بتتخدم من Node. لو كتبنا «٢٪» في القالب تبقى رقم مكتوب
// بيغلط أول ما الإعداد يتغيّر. فالقالب فيه علامة، والاستبدال بيحصل وقت التقديم من
// pricelayer.agentCommission — نفس فكرة legaladdr.fill بالحرف.
//
//   fill(html, commission)
//     commission = { percent, source } من pricelayer.agentCommission('single')
//     - فيه نسبة: العلامة بتتحوّل لنص («٢٪» عربي · «2%» إنجليزي)
//     - مفيش نسبة (أو رقم مش مفهوم): البلوك بيتشال بالكامل والنص الأساسي بيفضل سليم
//       (مفيش شرطة ولا فاصلة معلّقة، ومفيش علامة بتظهر على صفحة حية)
// ============================================================================
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const arNum = (x) => String(x).replace(/\d/g, (d) => AR_DIGITS[+d]).replace('.', '٫');

function pctValue(c) {
  const p = c && typeof c === 'object' ? c.percent : c;
  const n = Number(p);
  if (!Number.isFinite(n) || n <= 0 || n >= 50) return null;
  return Math.round(n * 100) / 100;
}

// نص النسبة بلغة الصفحة. مش متاح = null (يعني البلوك بيتشال).
function textFor(c, lang) {
  const n = pctValue(c);
  if (n == null) return null;
  const s = String(n);
  return String(lang || 'ar').toLowerCase().startsWith('en') ? (s + '%') : (arNum(s) + '٪');
}

function fill(htm, c, lang) {
  const s = String(htm == null ? '' : htm);
  const t = textFor(c, lang);
  const strip = () => s.replace(/__AGENT_PCT_BLOCK_OPEN__[\s\S]*?__AGENT_PCT_BLOCK_CLOSE__/g, '').replace(/__AGENT_PCT__/g, '');
  if (!t) return strip();
  return s.replace(/__AGENT_PCT_BLOCK_OPEN__/g, '').replace(/__AGENT_PCT_BLOCK_CLOSE__/g, '').replace(/__AGENT_PCT__/g, t);
}

module.exports = { fill, textFor, arNum };
