'use strict';
// moneyatomic.js — 2026-12-17 (ملاحظات #٧ و#٨ من المراجعة المستقلة)
// القاعدة: أي عدّاد مالي بيتقرا ويتكتب لازم يتقرا ويتكتب في جملة واحدة، أو جوّه معاملة IMMEDIATE.
// الدالتين دول بيخلّوا القاعدة في مكان واحد قابل للاختبار بدل ما تتكرر في كل ملف.

// ترقيم مستند (فواتير): زيادة ذرية وإرجاع الرقم الجديد في نفس الجملة.
function nextCounter(db, scope) {
  const row = db.prepare('INSERT INTO invoice_counters(scope,last_no) VALUES(?,1) ON CONFLICT(scope) DO UPDATE SET last_no=COALESCE(invoice_counters.last_no,0)+1 RETURNING last_no').get(scope);
  return Number(row && row.last_no);
}

// استهلاك سقف (تحويلات): زيادة تراكمية على القيمة المخزّنة، مع تصفير تلقائي لو اليوم/الشهر اتغيّر.
// مش بيحسب في JS قيمة مطلقة — عشان اتنين متزامنين ما يضيّعوش زيادة بعض.
function addUsage(db, id, amount, day, month) {
  db.prepare('UPDATE pay_transfer_accounts SET used_today=CASE WHEN used_today_date=? THEN COALESCE(used_today,0)+? ELSE ? END, used_today_date=?, used_month=CASE WHEN used_month_key=? THEN COALESCE(used_month,0)+? ELSE ? END, used_month_key=? WHERE id=?')
    .run(day, amount, amount, day, month, amount, amount, month, id);
}

module.exports = { nextCounter, addUsage };
