'use strict';
// ============================================================================
// srvpayterms.js — ٢٦ ديسمبر ٢٠٢٦ (UJ-PLAN-14 · قرار محمد، رسالة 266359115)
//   «الشرط يتحسب على السيرفر بس: شروط الشركة، وبعدين شروط المشروع، وإلا كاش.
//    واللي العميل بيبعته يتشال.»
//   السبب: قبل كده createguard كان بياخد pay_terms من جسم الطلب، فعميل حده صفر
//   يكتب «كاش» ويعدّي بوابة الائتمان. الجسم مالوش صوت هنا خلاص.
// ============================================================================
const D = require('./db');

// تحويل الوسم العربي/الإنجليزي لكود واحد — نفس مفردات credit-gate.
const MAP = {
  'فوري': 'immediate', 'كاش': 'cash', 'نقدي': 'cash', 'مقدم': 'advance', 'عربون': 'advance',
  'عند التسليم': 'on_delivery', 'دفع عند التسليم': 'on_delivery', 'بعد التفريغ': 'on_delivery',
  'آجل': 'credit', 'آجل بعدد أيام': 'credit',
  immediate: 'immediate', cash: 'cash', advance: 'advance', on_delivery: 'on_delivery',
  credit: 'credit', credit30: 'credit',
};

function norm(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  return MAP[s] || s;
}

// الترتيب المعلن: شروط الشركة ← شروط المشروع ← كاش.
function compute() {
  let st = {};
  try { st = D.getSettings() || {}; } catch (e) { st = {}; }
  const d = st.defaults || {};
  const company = norm(d.pay_terms);
  const project = norm(d.project_terms && d.project_terms.pay_terms);
  return { terms: company || project || 'cash', source: company ? 'company' : (project ? 'project' : 'default_cash') };
}

module.exports = { compute, norm };
