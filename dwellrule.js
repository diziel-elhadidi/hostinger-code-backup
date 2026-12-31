'use strict';
// ============================================================================
// dwellrule.js — قاعدة العطلة الواحدة (محلي).
// قرار محمد ٣١ ديسمبر ٢٠٢٦ ٣:٠٥م («كل ٦ ب ٥٠٠»): ٦ ساعات مجاني، وبعدها ٥٠٠ لكل ٦ ساعات.
//   • مفيش سعر ساعة. • مفيش سقف. • مفيش بيات. • أي جزء من البلوك = بلوك كامل.
//   • فرش ٥٠٠ · براد ٧٥٠ لكل ٦ ساعات.
// كل مكان في الكود بيحسب عطلة محلية بيمر من هنا: dwell.js (شاشة العطلة) و meta.detHoursAmount
// (العطلة بالساعات القديمة) و compute.detHoursCalc. مفيش رقم مكتوب في مكان تاني.
// ============================================================================
const FREE_HOURS = 6;
const BLOCK_HOURS = 6;
const FEE_FLAT = 500;    // فرش / سطحة / ستائر / جوانب
const FEE_REEFER = 750;  // براد / مبردة

const REEFER_RE = /براد|مبرّد|مبردة|مبرد|ثلاج/;

// نوع الجسم من أي نص متاح: نوع الشاحنة، وصف الشاحنة، نوع المقطورة، نوع العربية على النقلة
function isReefer(...vals) {
  for (const v of vals) { if (v != null && REEFER_RE.test(String(v))) return true; }
  return false;
}
function feeFor(bodyValues, fallback) {
  if (isReefer.apply(null, [].concat(bodyValues || []))) return FEE_REEFER;
  return fallback == null ? FEE_FLAT : Number(fallback);
}
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// عدد البلوكات لساعات زيادة (بعد السماح). أي جزء من البلوك = بلوك كامل.
function blocksFor(excessHours, blockHours) {
  const bh = Number(blockHours) > 0 ? Number(blockHours) : BLOCK_HOURS;
  const x = round2(Math.max(0, Number(excessHours) || 0));
  if (!(x > 0)) return 0;
  // 2026-12-31: من غير تدوير للناتج — ٦:٠١ لازم تفتح بلوك. (القديم كان بيدوّر 0.0017 لصفر فيبلع أول دقايق من البلوك.)
  return Math.ceil(x / bh - 1e-9);
}

// الحسبة الكاملة لساعات انتظار واحدة (جهة واحدة: تحميل أو تفريغ)
function charge(hours, opts) {
  const o = opts || {};
  const free = o.freeHours == null ? FREE_HOURS : Math.max(0, Number(o.freeHours) || 0);
  const bh = Number(o.blockHours) > 0 ? Number(o.blockHours) : BLOCK_HOURS;
  const fee = Number(o.fee) >= 0 && o.fee != null ? Number(o.fee) : FEE_FLAT;
  const h = round2(Math.max(0, Number(hours) || 0));
  const excess = round2(Math.max(0, h - free));
  const blocks = blocksFor(excess, bh);
  return { hours: h, free_hours: free, excess_hours: excess, block_hours: bh, blocks: blocks, block_fee_egp: fee, amount: round2(blocks * fee), basis: 'per_block' };
}

// الجدول ٠→٢٤ ساعة: ساعات · السعر · الفرق عن الساعة اللي قبلها
function table(maxHours, fee, opts) {
  const rows = [];
  let prev = 0;
  for (let h = 0; h <= (maxHours == null ? 24 : maxHours); h++) {
    const r = charge(h, Object.assign({}, opts || {}, { fee: fee }));
    rows.push({ hours: h, amount: r.amount, delta: round2(r.amount - prev), blocks: r.blocks });
    prev = r.amount;
  }
  return rows;
}

module.exports = { FREE_HOURS, BLOCK_HOURS, FEE_FLAT, FEE_REEFER, isReefer, feeFor, blocksFor, charge, table, round2 };
