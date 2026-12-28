'use strict';
// clientdues.js — بند CLIENT-APP-DUES-SCREEN (2681): ملخّص المستحقات لشاشة العميل
// ---------------------------------------------------------------------------
// الطبقة دي **بتحسب ملخّص من نفس رد `/api/portal/dues`** (clientDuesFor في portal.js) —
// مفيش مصدر فلوس تاني، ومفيش أي قراءة مباشرة من جداول الفلوس.
//   مستحق الآن (إجمالي + تفصيل لكل بوليصة) · المدفوع · المستحق قريبًا (المرحلة الجاية)
//   · المتأخر (بس لو البوليصة معاها تاريخ استحقاق — من غيره مفيش ادّعاء تأخير)
// المخرج مافيهوش أي حقل داخلي: مفيش تكلفة ولا هامش ولا عمولة ولا ملاحظات محاسب.
const r2 = (x) => Math.round((Number(x || 0) + Number.EPSILON) * 100) / 100;
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '').slice(0, 10));
const dayOf = (s) => String(s || '').slice(0, 10);
const daysBetween = (a, b) => Math.round((Date.parse(dayOf(b) + 'T00:00:00Z') - Date.parse(dayOf(a) + 'T00:00:00Z')) / 86400000);

// كل عنصر في dues جاي من clientDuesFor: {bol_no, op_code, total, paid, remaining, next, milestones, link}
function summary(dues, opts) {
  const o = opts || {};
  const today = isDay(o.today) ? dayOf(o.today) : new Date().toISOString().slice(0, 10);
  const list = Array.isArray(dues) ? dues : [];
  const items = [];
  const upcoming = [];
  let nowTotal = 0, paidTotal = 0, overdueTotal = 0, upcomingTotal = 0, totalAll = 0;

  for (const d of list) {
    const total = r2(d && d.total);
    const paid = r2(d && d.paid);
    const remaining = r2(d && d.remaining != null ? d.remaining : Math.max(0, total - paid));
    if (!(total > 0) && !(remaining > 0)) continue;
    const next = d && d.next ? { k: d.next.k || null, label: d.next.label || null, amount: r2(d.next.due != null ? d.next.due : d.next.amount) } : null;
    const dueDate = isDay(d && d.due_date) ? dayOf(d.due_date) : null;
    const overdue = !!(dueDate && remaining > 0 && dayOf(dueDate) < today);
    const daysLeft = dueDate ? daysBetween(today, dueDate) : null;

    totalAll = r2(totalAll + total);
    paidTotal = r2(paidTotal + paid);
    nowTotal = r2(nowTotal + remaining);
    if (overdue) overdueTotal = r2(overdueTotal + remaining);
    if (next && next.amount > 0 && !overdue) {
      upcomingTotal = r2(upcomingTotal + next.amount);
      upcoming.push({ bol_no: (d && d.bol_no) || null, op_code: (d && d.op_code) || null, k: next.k, label: next.label, amount: next.amount, due_date: dueDate, days_left: daysLeft });
    }

    items.push({
      bol_no: (d && d.bol_no) || null, op_code: (d && d.op_code) || null,
      total, paid, remaining, next,
      due_date: dueDate, days_left: daysLeft, overdue,
      pay_link: !!(d && d.link && d.link.state && d.link.state !== 'used'),
      milestones: Array.isArray(d && d.milestones) ? d.milestones.map((m) => ({ k: m.k, label: m.label, due: r2(m.due) })) : [],
    });
  }

  // الأقرب استحقاقًا الأول؛ اللي من غير تاريخ في الآخر
  items.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    const ad = a.due_date || '9999-12-31', bd = b.due_date || '9999-12-31';
    return ad < bd ? -1 : ad > bd ? 1 : 0;
  });
  upcoming.sort((a, b) => (a.days_left == null ? 1 : 0) - (b.days_left == null ? 1 : 0) || (a.days_left || 0) - (b.days_left || 0));

  return {
    today,
    totals: { total: totalAll, paid: paidTotal, due_now: nowTotal, overdue: overdueTotal, upcoming: upcomingTotal },
    counts: { bols: items.length, overdue: items.filter((i) => i.overdue).length, upcoming: upcoming.length },
    items,
    upcoming,
    empty: items.length === 0,
  };
}

module.exports = { summary };
