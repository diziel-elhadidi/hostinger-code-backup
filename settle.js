'use strict';
// settle.js — ٢٨ ديسمبر ٢٠٢٦ (قرار محمد عبر main): **دالة واحدة** تحسب التوزيع كله.
//   العربية · الوكيل · التأمين المحجوز · ديزل · الإداري · البوليصة · الضريبة · تحذير الـ٨٪.
//   الفاتورة والحجز وحصص الشركاء وكشوف الحساب بتقرا من هنا — مفيش حد يحسب لوحده.
//   الرياضة **هي نفسها** رياضة pricelayer.splitPrice (مفيش معادلة جديدة)؛ اللي اتوحّد المدخل والمخرج:
//   النسب من rates.resolveFor (نقلة ← عقد ← عميل ← إعدادات) ومصدر كل نسبة بيرجع معاها.
const D = require('./db');
const PL = require('./pricelayer');
const RATES = require('./rates');
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;

function numSetting(k, d) { try { const v = +((D.getSettings() || {})[k]); return Number.isFinite(v) ? v : d; } catch (e) { return d; } }

// هل العميل طلب البوليصة الورقية على النقلة دي؟
function wantsPaperBol(op) {
  const v = op && (op.paper_bol != null ? op.paper_bol : op.paper_bol_requested);
  return v === true || v === 1 || String(v || '').trim() === 'نعم' || String(v || '').trim() === '1';
}

function settle(opCode, opts) {
  const o = opts || {};
  const op = o.op || D.getRow('operations', String(opCode || '')) || {};
  const rates = o.rates || RATES.resolveFor(opCode, { contract: o.contract || null, client: o.client || op.client || null });
  const P = r2(o.price != null ? o.price : (op.c_rate != null ? op.c_rate : op.price));
  if (!(P > 0)) throw mk('SETTLE_NO_PRICE', 'النقلة ' + (opCode || '—') + ' من غير سعر — مفيش توزيع');
  const cost = r2(o.supplier != null ? o.supplier : (op.s_rate != null ? op.s_rate : op.supplier_price));
  // ٣١ ديسمبر ٢٠٢٦ (قرار main): **مفيش معادلة تانية هنا** — القسمة بتيجي من pricelayer.splitPrice نفسها.
  //   (كان settle بيعيد كتابة القسمة: وكيل ٢٪ من P وتأمين ١٣٪ من P وديزل = P − عربية − وكيل − تأمين،
  //    فطلع رقمين مختلفين لنفس النقلة. دلوقتي مصدر واحد: الوكيل ٢٪ من سعر المورد، والتأمين على المالك.)
  const sp = PL.splitPrice(P, 'single', cost > 0 ? cost : null, (o.insurance != null ? o.insurance : (op.ins_price || 0)), null, { operation: op.code || String(opCode || ''), by: o.by || null });
  const admin = r2(sp.admin);
  const agent = r2(sp.agent);
  // التأمين المحجوز: نسبة × P لو الإعداد مفعّل، وإلا **قسط النقلة المسجّل** (ins_price) — مش صفر
  // (٢٨ ديسمبر: settle كان بيضيّع القسط المسجّل على النقلة ⇒ الفاتورة أقل من حقها)
  const insuranceReserved = r2(sp.insurance_reserved || 0);
  const truck = r2(sp.cost_budget);              // العربية = سعر المورد − التأمين المحجوز (التأمين على المالك)
  const truckSource = cost > 0 ? 'supplier_price' : 'truck_pct';
  const diesel = r2(sp.dizel_take);              // ديزل = (P + الإداري) − سعر المورد − الوكيل
  // البوليصة الورقية: بند مستقل — بس لو العميل طلبها
  // البوليصة الورقية: المصدر الوحيد bolfee (تجاوز على النقلة أو الإعداد) — وبتتحسب بس لو العميل طلبها.
  // ملاحظة (٢٨ ديسمبر): مفيش عمود «طلب البوليصة» في السكيما؛ التجاوز المسجل على النقلة (op_bol_fee) أو
  // علامة paper_bol على النقلة هما الدليل. غير كده ⇒ ٠ وسطر مش موجود.
  let bolFee = 0;
  try {
    const bf = require('./bolfee').feeFor(op.code || String(opCode || ''));
    const explicit = !!(bf && (bf.override || bf.source === 'override' || bf.set_by));
    if (wantsPaperBol(op) || o.paperBol === true || explicit) bolFee = r2(bf && bf.fee != null ? bf.fee : v(rates.paper_bol_fee));
  } catch (e) { if (wantsPaperBol(op) || o.paperBol === true) bolFee = r2(v(rates.paper_bol_fee)); }
  const subtotal = r2(P + admin + bolFee);   // القسط المحجوز بيتضاف على الفاتورة (بند مستقل) — تحت
  // وعاء الضريبة: «الإجمالي» (سعر العميل + الإداري + البوليصة) أو «عمولة» (نصيب ديزل)
  const vatMode = String(o.vatBaseMode || rates.vat_base_mode && rates.vat_base_mode.value || 'total');
  const vatRate = v(rates.vat_rate);
  const vatApplies = o.vat != null ? !!o.vat : (String(op.c_vat || '').trim() === 'نعم');
  const vatBase = vatMode === 'commission' ? diesel : subtotal;
  const vat = vatApplies ? r2(vatBase * vatRate) : 0;
  const total = r2(subtotal + vat);
  // تحذير الحد الأدنى: (الإداري + الباقي بعد العربية والوكيل والتأمين) ≥ min_diziel_pct × P — تحذير مش منع
  const minPct = v(rates.min_diziel_pct);
  const dieselShare = r2(diesel + admin);
  const minAmount = r2(P * minPct);
  const warnings = [];
  if (dieselShare < minAmount - 0.005) {
    warnings.push({ code: 'DIESEL_BELOW_MIN', price: P, diesel_remainder: diesel, admin, dizel_take: dieselShare,
      min_pct: minPct, min_amount: minAmount, shortfall: r2(minAmount - dieselShare), by: o.by || null,
      message: 'نصيب ديزل ' + dieselShare + ' (الباقي ' + diesel + ' + الإداري ' + admin + ') أقل من الحد الأدنى ' + minAmount,
      message_en: 'Diesel share ' + dieselShare + ' (remainder ' + diesel + ' + admin ' + admin + ') is below the minimum ' + minAmount });
  }
  return {
    ok: true, operation: op.code || String(opCode || ''), price: P, truck, truck_source: truckSource, agent, insurance_reserved: insuranceReserved,
    diesel, admin, paper_bol_fee: bolFee, subtotal: r2(subtotal), vat_mode: vatMode, vat_rate: vatRate, vat_applies: vatApplies, vat_base: vatBase, vat, total,
    diesel_share: dieselShare, rates, sources: Object.fromEntries(Object.entries(rates).filter(([k]) => k !== '__contract_source').map(([k, x]) => [k, x && x.source])),
    contract_source: rates.__contract_source || null, warnings,
    // ٢٠٢٦-١٢-٣١ (DEF-048 على نموذج ٣١ ديسمبر): القفل كان بينسى التأمين المحجوز. على نموذج المالك−٢٠٪
    // العربية (cost_budget) = ٨٠٪ من سعر المورد والتأمين ١٣٪ سطر تاني، فمجموع الأنصبة =
    // عربية + تأمين + وكيل + ديزل = سعر العميل + الإداري. القفل القديم كان بيرجّع false على كل نقلة.
    check: r2(r2(truck) + r2(insuranceReserved) + r2(agent) + r2(diesel)) === r2(P + admin) && r2(subtotal + vat) === r2(total)
  };
}
function v(x) { return x && x.value != null ? x.value : null; }
function mk(code, message) { const e = new Error(message); e.code = code; e.status = 400; return e; }
module.exports = { settle, wantsPaperBol };
