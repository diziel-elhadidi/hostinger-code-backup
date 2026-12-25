'use strict';
// easykashfee.js — EASYCASH-FEE-NOT-A-LINE (مسار المحاسب والمراجع)
// قرار محمد ٢٥ ديسمبر ٢٠٢٦: الرسم بيتحمّله العميل (هو اللي دفعه أصلًا جوه التحصيل)،
// فبيظهر **سطر في كشفه** بالمبلغ وتاريخ الدفع ومرجع EasyKash، **بأثر صفر على الرصيد** —
// مش دين جديد عليه (كده يدفعه مرتين)، ومش مدسوس في الإجمالي.
//   • الإجمالي المعروض = المستحق + الرسم.
//   • الرصيد المتبقي زي ما هو.
//   • سطر بديل ظاهر: «تحويل بنكي — بدون رسوم».
//   • AMOUNT_MISMATCH زي ما هو (easykash.js) والـshortfall يفضل مستحق ظاهر — مش بيتبلع.
// المصدر الوحيد للرسم: عمود fee على صف الدفع (bol_payments.fee) — مفيش حساب تاني للمبلغ.
const N = (v) => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
const r2 = (v) => Math.round(N(v) * 100) / 100;
const FREE_ALT = 'تحويل بنكي — بدون رسوم';

// سطر الرسم من صف دفع: بيرجّع [] لو مفيش رسم (صفر أو فاضي)
function feeLines(payments) {
  const out = [];
  for (const p of (payments || [])) {
    const fee = r2(p && p.fee);
    if (!(fee > 0)) continue;
    out.push({
      kind: 'provider_fee',
      label: 'رسم مزود EasyKash',
      amount: fee,
      cur: (p && p.cur) || 'EGP',
      date: String((p && p.paid_at) || '').slice(0, 10) || null,
      ref: (p && p.ref) || null,
      bol_id: p && p.bol_id != null ? p.bol_id : null,
      source: 'bol_payments.fee',
      balance_effect: 0,          // مدفوع ضمن نفس التحصيل — مش دين جديد
      note: 'المزود خده من التحصيل — العميل دفعه خلاص',
    });
  }
  return out;
}

// كشف العميل: المستحق + سطور الرسم + الإجمالي المعروض + الرصيد المتبقي
function statementView(opts) {
  const o = opts || {};
  const due = r2(o.due);
  const paid = r2(o.paid);
  const fees = feeLines(o.payments);
  const feeTotal = r2(fees.reduce((s, f) => s + f.amount, 0));
  const lines = (o.lines || []).slice();
  for (const f of fees) lines.push(f);
  // الرصيد المتبقي = المستحق − المدفوع (من غير الرسم: الرسم مش دين)
  const remaining = r2(Math.max(0, due - paid));
  lines.push({ kind: 'note', label: FREE_ALT, amount: 0, balance_effect: 0, note: 'بديل بدون رسوم متاح للعميل' });
  return {
    due, paid, fee_total: feeTotal, total_displayed: r2(due + feeTotal), remaining,
    lines, free_alternative: FREE_ALT,
    balanced: Math.abs((paid + remaining) - due) <= 0.01,
  };
}

// الفرق الصغير (shortfall): يفضل مستحق ظاهر — مش بيتصفّر ولا بيتعفى
function shortfallOf(payment, due) {
  const amount = r2(payment && payment.amount);
  const d = r2(due);
  const short = r2(Math.max(0, d - amount));
  return {
    shortfall: short,
    remains_due: short,
    note: short > 0 ? 'دفعة أقل من المستحق بـ ' + short.toFixed(2) + ' — الفرق لسه مستحق على العميل' : null,
  };
}

module.exports = { feeLines, statementView, shortfallOf, FREE_ALT };
