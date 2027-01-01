'use strict';
// ============================================================================
// poldeliv.js — بند UJ-ORDER-13 «البوليصة»: إزاي بوليصة الشحن تتسلم للعميل.
//   حلّ مكان «أوراق التفريغ». تلات اختيارات (قرار محمد):
//     ١) ورقية من العميل — ديزل تستلمها منه وتوصّلها، والعمولة على العميل من الإعدادات.
//     ٢) تسليم واتساب — مفيش ورق ومفيش عمولة.
//     ٣) توقيع إلكتروني — مجاني.
//   القيم القديمة ('أوراق ورقية' · 'واتساب + توقيع إلكتروني') بتتقري زي ما هي وتتحوّل
//   للقيمة الجديدة (canon) عشان الطلبات القديمة ما تتكسرش.
//   العمولة مالهاش رقم ثابت في الكود: بتتقرا من الإعدادات (unload_papers_courier_cost).
// ============================================================================
const PAPER = 'ورقية من العميل — توصيلها بعمولة';
const WHATSAPP = 'تسليم واتساب';
const ESIGN = 'توقيع إلكتروني مجاني';
const VALUES = [PAPER, WHATSAPP, ESIGN];
const OPTIONS = [
  { key: 'paper_client', value: PAPER, label: PAPER, fee: true, needs_addr: true },
  { key: 'whatsapp', value: WHATSAPP, label: WHATSAPP, fee: false, needs_addr: false },
  { key: 'esign', value: ESIGN, label: ESIGN, fee: false, needs_addr: false },
];
// القيم القديمة اللي ممكن تكون محفوظة على عروض/طلبات سابقة
const LEGACY = {
  'أوراق ورقية': PAPER,
  'واتساب + توقيع إلكتروني': WHATSAPP,
  'ورق': PAPER,
  'واتساب': WHATSAPP,
};

function canon(v) {
  const s = String(v == null ? '' : v).trim();
  if (!s) return null;
  if (VALUES.includes(s)) return s;
  return LEGACY[s] || null;
}
function needsPaper(v) { return canon(v) === PAPER; }
function needsAddr(v) { return needsPaper(v); }

// العمولة: من الإعدادات، وصفر لو مش مضبوطة أو لو الاختيار مش ورقية
function fee(v, settings) {
  if (!needsPaper(v)) return 0;
  let s = settings;
  if (!s) { try { s = require('./db').getSettings() || {}; } catch (e) { s = {}; } }
  const raw = s.unload_papers_courier_cost;
  const n = Number(String(raw == null ? 0 : raw).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}

// الباتش اللي بيتكتب على العرض/الطلب
function apply(v, settings) {
  const c = canon(v);
  if (!c) return null;
  return { unload_papers: c, unload_papers_cost: fee(c, settings) };
}

module.exports = { PAPER, WHATSAPP, ESIGN, VALUES, OPTIONS, LEGACY, canon, needsPaper, needsAddr, fee, apply };
